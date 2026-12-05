import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { compare } from "bcryptjs";
import type { NextRequest, NextResponse } from "next/server";
import { connect } from "./db";
import { Admin, RateLimit, Session } from "./models";
import { HttpError } from "./http";
import { normalizePhone } from "./validation";

const accessCookie = "fieldwork_access";
const refreshCookie = "fieldwork_refresh";
const accessSeconds = 15 * 60;
const refreshSeconds = 7 * 24 * 60 * 60;
const replayGraceMs = 12_000;
const dummyPasswordHash = "$2b$12$9iiv91H3AFquSx9qrIqn8.zGOybv5aq/REhXTeEAiskWxI0aZY9sO";
export const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const random = (size: number) => randomBytes(size).toString("base64url");
export const configured = () =>
  Boolean(process.env.MONGODB_URI && (process.env.AUTH_JWT_SECRET?.length ?? 0) >= 32);
function key() {
  if (!configured()) throw new HttpError(503, "The workspace has not been configured.");
  return new TextEncoder().encode(process.env.AUTH_JWT_SECRET!);
}
const live = () => ({ expiresAt: { $gt: new Date() }, revokedAt: null });
const tokenParts = (token?: string) => token?.match(/^([\w-]{32})\.([\w-]{43})$/);
function cookieOptions(req: NextRequest) {
  const origin = req.headers.get("origin");
  const preview =
    process.env.NODE_ENV !== "production" &&
    origin !== null &&
    /^https:\/\/[a-z0-9-]+\.v0\.build$/i.test(origin);
  const secure =
    process.env.NODE_ENV === "production" ||
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto") === "https" ||
    origin?.startsWith("https://") === true;
  return {
    secure,
    httpOnly: true,
    sameSite: preview ? ("none" as const) : ("lax" as const),
    partitioned: preview,
    path: "/",
  };
}
async function accessToken(admin: string, sid: string) {
  return new SignJWT({ sid })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer("fieldwork")
    .setAudience("fieldwork-admin")
    .setSubject(admin)
    .setIssuedAt()
    .setExpirationTime(`${accessSeconds}s`)
    .sign(key());
}
export async function setSessionCookies(
  res: NextResponse,
  req: NextRequest,
  admin: string,
  sid: string,
  token: string,
  expiry: Date,
) {
  const options = cookieOptions(req);
  res.cookies.set(accessCookie, await accessToken(admin, sid), {
    ...options,
    maxAge: accessSeconds,
  });
  res.cookies.set(refreshCookie, token, {
    ...options,
    maxAge: Math.max(0, Math.floor((expiry.getTime() - Date.now()) / 1000)),
  });
}
export function clearSessionCookies(res: NextResponse, req: NextRequest) {
  for (const name of [accessCookie, refreshCookie])
    res.cookies.set(name, "", { ...cookieOptions(req), maxAge: 0 });
}
export async function takeRateLimit(scope: string, value: string, max: number, windowMs = 900_000) {
  const bucket = Math.floor(Date.now() / windowMs);
  const _id = hash(`${scope}:${value}:${bucket}`);
  const expiresAt = new Date((bucket + 2) * windowMs);
  const filter = { _id };
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt } };
  const entry = await RateLimit.findOneAndUpdate(filter, update, {
    upsert: true,
    returnDocument: "after",
    setDefaultsOnInsert: false,
  })
    .lean()
    .catch((error) => {
      if (error?.code !== 11000) throw error;
      return RateLimit.findOneAndUpdate(filter, update, { returnDocument: "after" }).lean();
    });
  if (!entry || entry.count > max)
    throw new HttpError(429, "Too many attempts. Please try again later.");
  return _id;
}
export async function login(req: NextRequest, identifier: string, password: string) {
  key();
  await connect();
  const email = identifier.includes("@") ? identifier.toLowerCase() : null;
  const phone = email ? null : normalizePhone(identifier);
  const ip = process.env.VERCEL
    ? (req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ?? "unknown")
    : "local";
  await takeRateLimit("login-ip", ip, 45);
  const accountBucket = await takeRateLimit("login-account", email || phone || "invalid", 8);
  const admin =
    email || phone
      ? await Admin.findOne(email ? { email } : { phone })
          .select("+passwordHash")
          .lean()
      : null;
  const match = await compare(password, admin?.passwordHash ?? dummyPasswordHash);
  if (!admin || !match) throw new HttpError(401, "Email, phone number, or password is incorrect.");
  await RateLimit.deleteOne({ _id: accountBucket });
  const sid = random(24);
  const token = `${sid}.${random(32)}`;
  const expiry = new Date(Date.now() + refreshSeconds * 1000);
  await Session.create({
    _id: sid,
    adminId: admin._id,
    refreshHash: hash(token),
    expiresAt: expiry,
  });
  return { admin: admin._id.toString(), sid, token, expiry };
}
export async function sessionFromAccess(token?: string) {
  if (!token || !configured()) return null;
  let payload;
  try {
    ({ payload } = await jwtVerify(token, key(), {
      algorithms: ["HS256"],
      issuer: "fieldwork",
      audience: "fieldwork-admin",
      requiredClaims: ["exp", "sub", "iat"],
    }));
  } catch {
    return null;
  }
  if (!payload.sub || !/^[\da-f]{24}$/i.test(payload.sub) || typeof payload.sid !== "string")
    return null;
  await connect();
  return (await Session.exists({ ...live(), _id: payload.sid, adminId: payload.sub }))
    ? { admin: payload.sub, sid: payload.sid }
    : null;
}
export async function requireSession(req: NextRequest) {
  const session = await sessionFromAccess(req.cookies.get(accessCookie)?.value);
  if (!session) throw new HttpError(401, "Sign in to continue.");
  return session;
}
export async function gate(cookies: { get(name: string): { value: string } | undefined }) {
  if (!configured()) return false;
  const access = cookies.get(accessCookie)?.value;
  const refresh = cookies.get(refreshCookie)?.value;
  if (await sessionFromAccess(access)) return true;
  const parts = tokenParts(refresh);
  if (!parts || !refresh) return false;
  await connect();
  return Boolean(await Session.exists({ ...live(), _id: parts[1], refreshHash: hash(refresh) }));
}
export async function rotate(req: NextRequest) {
  key();
  const raw = req.cookies.get(refreshCookie)?.value;
  const parts = tokenParts(raw);
  if (!raw || !parts) throw new HttpError(401, "Session expired. Sign in again.");
  await connect();
  const sid = parts[1],
    oldHash = hash(raw),
    token = `${sid}.${random(32)}`;
  if (
    !(await Session.exists({
      ...live(),
      _id: sid,
      $or: [{ refreshHash: oldHash }, { usedHashes: oldHash }],
    }))
  )
    throw new HttpError(401, "Session expired. Sign in again.");
  await takeRateLimit("refresh-session", sid, 30);
  const updated = await Session.findOneAndUpdate(
    { ...live(), _id: sid, refreshHash: oldHash },
    { $set: { refreshHash: hash(token), rotatedAt: new Date() }, $push: { usedHashes: oldHash } },
    { returnDocument: "after", projection: { adminId: 1, expiresAt: 1 } },
  ).lean();
  if (updated) return { admin: updated.adminId.toString(), sid, token, expiry: updated.expiresAt };
  const replay = await Session.findOne({ ...live(), _id: sid, usedHashes: oldHash })
    .select({ rotatedAt: 1, usedHashes: { $slice: -1 } })
    .lean();
  if (
    replay?.usedHashes.at(-1) === oldHash &&
    replay.rotatedAt &&
    Date.now() - replay.rotatedAt.getTime() < replayGraceMs
  )
    throw new HttpError(409, "Session was just refreshed. Retry the request.");
  if (replay)
    await Session.updateOne({ _id: sid, revokedAt: null }, { $set: { revokedAt: new Date() } });
  throw new HttpError(401, "Session expired. Sign in again.");
}
export async function revoke(req: NextRequest) {
  const raw = req.cookies.get(refreshCookie)?.value;
  const parts = tokenParts(raw);
  if (parts && raw && configured()) {
    await connect();
    await Session.updateOne(
      { ...live(), _id: parts[1], $or: [{ refreshHash: hash(raw) }, { usedHashes: hash(raw) }] },
      { $set: { revokedAt: new Date() } },
    );
  }
  const access = await sessionFromAccess(req.cookies.get(accessCookie)?.value);
  if (access)
    await Session.updateOne(
      { ...live(), _id: access.sid, adminId: access.admin },
      { $set: { revokedAt: new Date() } },
    );
}
