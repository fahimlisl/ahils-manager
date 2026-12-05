import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import mongoose from "mongoose";
import { hash } from "bcryptjs";
import { NextRequest, type NextResponse } from "next/server";
import { decodeJwt } from "jose";
import { DELETE, GET, PATCH, POST } from "../app/api/[...resource]/route";
import { connect } from "../lib/db";
import { Admin, models, Session } from "../lib/models";

type CallResult = { response: NextResponse; json: { data?: any; error?: { message: string } } };
const origin = "http://localhost:3000";
const password = randomBytes(24).toString("hex");
const user = "owner@example.com";
const access = "fieldwork_access",
  refresh = "fieldwork_refresh";
const testUri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI;
async function call(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  options: { cookies?: string; body?: unknown; requestOrigin?: string } = {},
): Promise<CallResult> {
  const request = new NextRequest(`${origin}/api/${path}`, {
    method,
    headers: {
      ...(method !== "GET" ? { origin: options.requestOrigin ?? origin } : {}),
      ...(options.cookies ? { cookie: options.cookies } : {}),
      ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const response = (await { GET, POST, PATCH, DELETE }[method](request, {
    params: Promise.resolve({ resource: path.split("?")[0].split("/") }),
  })) as NextResponse;
  return { response, json: await response.json() };
}
function cookies(res: NextResponse) {
  return res.cookies
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
}
function expectCode(result: CallResult, status: number) {
  assert.equal(result.response.status, status, JSON.stringify(result.json));
  return result;
}
const customer = {
  name: "Imaginary Customer",
  phone: "098765 43210",
  district: "Howrah",
  area: "Shibpur",
};
const enquiry = {
  title: "Mock living room visit",
  status: "Pending",
  rooms: [{ name: "Main", length: 11, width: 12 }],
  dueDate: new Date(Date.now() + 86_400_000).toISOString(),
  visitDate: new Date(Date.now() + 3_600_000).toISOString(),
};

test(
  "Atlas-backed private API: auth, rotation/revocation, customer and enquiry CRUD",
  { skip: !testUri, timeout: 90_000 },
  async () => {
    const testDb = `fieldwork_test_${randomBytes(8).toString("hex")}`;
    process.env.MONGODB_URI = testUri;
    process.env.MONGODB_DB = testDb;
    process.env.AUTH_JWT_SECRET = randomBytes(48).toString("hex");
    process.env.APP_ORIGIN = origin;
    try {
      await connect();
      for (const model of models) await model.createIndexes();
      await Admin.create({
        singleton: "owner",
        name: "Test Administrator",
        email: user,
        phone: "+919812345678",
        passwordHash: await hash(password, 12),
      });
      expectCode(await call("GET", "dashboard"), 401);
      expectCode(
        await call("POST", "auth/login", {
          body: { identifier: user, password },
          requestOrigin: "https://other.example",
        }),
        403,
      );
      expectCode(
        await call("POST", "auth/login", {
          body: { identifier: user, password: "wrong-password" },
        }),
        401,
      );
      const login = expectCode(
        await call("POST", "auth/login", { body: { identifier: user, password } }),
        200,
      ).response;
      const initial = cookies(login);
      const accessCookie = login.cookies.get(access)!;
      const refreshCookie = login.cookies.get(refresh)!;
      assert.ok(accessCookie.httpOnly && refreshCookie.httpOnly);
      const claims = decodeJwt(accessCookie.value);
      assert.equal(claims.exp! - claims.iat!, 900);
      assert.ok(refreshCookie.maxAge! >= 604790 && refreshCookie.maxAge! <= 604800);
      const sid = refreshCookie.value.split(".")[0];
      const beforeRotation = await Session.findById(sid).lean();
      assert.match(beforeRotation!.refreshHash, /^[a-f0-9]{64}$/);
      assert.notEqual(beforeRotation!.refreshHash, refreshCookie.value);
      assert.equal(
        expectCode(await call("GET", "settings", { cookies: initial }), 200).json.data.admin.email,
        user,
      );
      expectCode(
        await call("POST", "customers", {
          cookies: initial,
          body: customer,
          requestOrigin: "https://other.example",
        }),
        403,
      );
      const c = expectCode(
        await call("POST", "customers", { cookies: initial, body: customer }),
        201,
      ).json.data;
      expectCode(
        await call("POST", "customers", {
          cookies: initial,
          body: { ...customer, phone: "+91 98765-43210" },
        }),
        409,
      );
      assert.equal(c.phone, "+919876543210");
      assert.equal(
        expectCode(await call("GET", `customers/${c._id}`, { cookies: initial }), 200).json.data
          .name,
        c.name,
      );
      assert.equal(
        expectCode(
          await call("PATCH", `customers/${c._id}`, {
            cookies: initial,
            body: { ...customer, area: "Santragachi" },
          }),
          200,
        ).json.data.area,
        "Santragachi",
      );
      const list = expectCode(
        await call("GET", "customers?district=howrah&area=santragachi&limit=1", {
          cookies: initial,
        }),
        200,
      ).json.data;
      assert.equal(list.total, 1);
      assert.equal(list.items[0]._id, c._id);
      const e = expectCode(
        await call("POST", "enquiries", {
          cookies: initial,
          body: { ...enquiry, customerId: c._id },
        }),
        201,
      ).json.data;
      assert.equal(e.customer.area, "Santragachi");
      assert.equal(e.rooms[0].price, 0);
      const inline = expectCode(
        await call("POST", "enquiries", {
          cookies: initial,
          body: {
            ...enquiry,
            title: "Inline customer",
            newCustomer: { ...customer, name: "New Person", phone: "+1 202 555 0135" },
          },
        }),
        201,
      ).json.data;
      assert.equal(inline.customer.name, "New Person");
      assert.equal(
        expectCode(
          await call(
            "GET",
            `enquiries?customerId=${c._id}&district=HOWRAH&area=Santragachi&status=Pending&limit=1`,
            { cookies: initial },
          ),
          200,
        ).json.data.total,
        1,
      );
      expectCode(await call("DELETE", `customers/${c._id}`, { cookies: initial }), 409);
      assert.equal(
        expectCode(
          await call("PATCH", `enquiries/${e._id}`, {
            cookies: initial,
            body: { ...enquiry, title: "Mock updated title", customerId: c._id },
          }),
          200,
        ).json.data.title,
        "Mock updated title",
      );
      const priced = expectCode(
        await call("PATCH", `enquiries/${e._id}/room-prices`, {
          cookies: initial,
          body: { prices: [1250.5] },
        }),
        200,
      ).json.data;
      assert.equal(priced.rooms[0].price, 1250.5);
      assert.equal(priced.amount, 1250.5);
      assert.equal(
        expectCode(
          await call("PATCH", `enquiries/${e._id}/status`, {
            cookies: initial,
            body: { status: "Completed" },
          }),
          200,
        ).json.data.isCompleted,
        true,
      );
      const monthParts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
      }).formatToParts(new Date(enquiry.visitDate));
      const month = `${monthParts.find((part) => part.type === "year")?.value}-${monthParts.find((part) => part.type === "month")?.value}`;
      const visits = expectCode(
        await call("GET", `calendar?month=${month}`, { cookies: initial }),
        200,
      ).json.data;
      assert.ok(visits.some((visit: { _id: string }) => visit._id === e._id));
      const linked = expectCode(
        await call("GET", "customers?status=Completed", { cookies: initial }),
        200,
      ).json.data;
      assert.equal(linked.total, 1);
      assert.equal(linked.items[0]._id, c._id);
      const dash = expectCode(await call("GET", "dashboard", { cookies: initial }), 200).json.data;
      assert.equal(dash.customers, 2);
      assert.equal(dash.enquiries, 2);
      assert.equal(dash.counts.Completed, 1);
      assert.ok(
        dash.upcoming.some((task: { enquiry: { _id: string } }) => task.enquiry._id === inline._id),
      );
      expectCode(await call("DELETE", `enquiries/${e._id}`, { cookies: initial }), 200);
      expectCode(await call("GET", `enquiries/${e._id}`, { cookies: initial }), 404);
      expectCode(await call("DELETE", `customers/${c._id}`, { cookies: initial }), 200);
      const oldRefreshOnly = `${refresh}=${refreshCookie.value}`;
      const rotated = expectCode(
        await call("POST", "auth/refresh", { cookies: oldRefreshOnly }),
        200,
      ).response;
      assert.notEqual(rotated.cookies.get(refresh)!.value, refreshCookie.value);
      assert.ok(rotated.cookies.get(access)!.value);
      expectCode(await call("POST", "auth/refresh", { cookies: oldRefreshOnly }), 409);
      const rotatedCookies = cookies(rotated);
      expectCode(await call("POST", "auth/logout", { cookies: rotatedCookies }), 200);
      expectCode(await call("GET", "dashboard", { cookies: rotatedCookies }), 401);
      const phoneLogin = expectCode(
        await call("POST", "auth/login", { body: { identifier: "09812345678", password } }),
        200,
      ).response;
      const phoneRefresh = phoneLogin.cookies.get(refresh)!.value;
      const newer = expectCode(
        await call("POST", "auth/refresh", { cookies: `${refresh}=${phoneRefresh}` }),
        200,
      ).response;
      await Session.updateOne(
        { _id: phoneRefresh.split(".")[0] },
        { $set: { rotatedAt: new Date(Date.now() - 30_000) } },
      );
      expectCode(
        await call("POST", "auth/refresh", { cookies: `${refresh}=${phoneRefresh}` }),
        401,
      );
      expectCode(await call("GET", "dashboard", { cookies: cookies(newer) }), 401);
      for (let i = 0; i < 8; i++)
        expectCode(
          await call("POST", "auth/login", {
            body: { identifier: "limited@example.com", password: "wrong-password" },
          }),
          401,
        );
      expectCode(
        await call("POST", "auth/login", {
          body: { identifier: "limited@example.com", password: "wrong-password" },
        }),
        429,
      );
    } finally {
      try {
        if (mongoose.connection.readyState === 1 && mongoose.connection.name === testDb) {
          for (const model of [...models].reverse()) {
            try {
              await model.collection.drop();
            } catch (error) {
              if (error && typeof error === "object" && "code" in error && error.code === 26)
                continue;
              throw error;
            }
          }
        }
      } finally {
        await mongoose.disconnect();
      }
    }
  },
);
