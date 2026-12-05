import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  clearSessionCookies,
  login,
  requireSession,
  revoke,
  rotate,
  setSessionCookies,
  takeRateLimit,
} from "@/lib/auth";
import { assertSameOrigin, HttpError, json, ok, route } from "@/lib/http";
import { Admin } from "@/lib/models";
import {
  attachPhoto,
  cloudReady,
  deleteEnquiry,
  getPhoto,
  removePhoto,
  requestUpload,
  signUpload,
} from "@/lib/photos";
import {
  calendarVisits,
  createCustomer,
  dashboard,
  deleteCustomer,
  getCustomer,
  getEnquiry,
  listCustomers,
  listEnquiries,
  listLocations,
  saveEnquiry,
  updateCustomer,
  updateRoomPricing,
  updateStatus,
} from "@/lib/repository";
import {
  calendarMonthInput,
  customerInput,
  enquiryInput,
  id,
  listInput,
  loginInput,
  photoId,
  roomPricingInput,
  statusInput,
} from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = RouteContext<"/api/[...resource]">;
function handle(req: NextRequest, context: Context) {
  return route(async () => {
    const { resource } = await context.params;
    const path = resource.join("/");
    const [collection, recordId, sub] = resource;
    const method = req.method;
    if (method !== "GET") assertSameOrigin(req);
    if (method === "POST") {
      if (path === "auth/login") {
        const input = await json(req, loginInput, 1024);
        const session = await login(req, input.identifier, input.password);
        const res = ok({ signedIn: true });
        await setSessionCookies(
          res,
          req,
          session.admin,
          session.sid,
          session.token,
          session.expiry,
        );
        return res;
      }
      if (path === "auth/refresh") {
        const current = await requireSession(req).catch((error) => {
          if (error instanceof HttpError && error.status === 401) return null;
          throw error;
        });
        if (current) return ok({ refreshed: false });
        const session = await rotate(req);
        const res = ok({ refreshed: true });
        await setSessionCookies(
          res,
          req,
          session.admin,
          session.sid,
          session.token,
          session.expiry,
        );
        return res;
      }
      if (path === "auth/logout") {
        await revoke(req);
        const res = ok({ signedOut: true });
        clearSessionCookies(res, req);
        return res;
      }
    }
    const session = await requireSession(req);
    if (method === "GET") {
      if (path === "auth/session") return ok({ signedIn: true });
      if (path === "dashboard") return ok(await dashboard());
      if (path === "calendar") {
        const currentMonth = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
        }).format(new Date());
        const month = calendarMonthInput.parse(
          req.nextUrl.searchParams.get("month") ?? currentMonth,
        );
        return ok(await calendarVisits(month));
      }
      if (path === "locations") return ok(await listLocations());
      if (path === "settings") {
        const admin = await Admin.findById(session.admin).select("name email phone -_id").lean();
        if (!admin) throw new HttpError(401, "Sign in to continue.");
        return ok({ admin, photosEnabled: cloudReady() });
      }
      if (path === "customers")
        return ok(
          await listCustomers(listInput.parse(Object.fromEntries(req.nextUrl.searchParams))),
        );
      if (path === "enquiries")
        return ok(
          await listEnquiries(listInput.parse(Object.fromEntries(req.nextUrl.searchParams))),
        );
      if (collection === "customers" && resource.length === 2)
        return ok(await getCustomer(id.parse(recordId)));
      if (collection === "enquiries" && resource.length === 2)
        return ok(await getEnquiry(id.parse(recordId)));
      if (collection === "enquiries" && sub === "photo" && resource.length === 3)
        return getPhoto(id.parse(recordId), photoId.parse(req.nextUrl.searchParams.get("id")));
    }
    if (method === "POST" && path === "customers")
      return ok(await createCustomer(await json(req, customerInput)), 201);
    if (method === "POST" && path === "enquiries")
      return ok(await saveEnquiry(await json(req, enquiryInput)), 201);
    if (recordId && (collection === "customers" || collection === "enquiries")) {
      const key = id.parse(recordId);
      if (resource.length === 2 && collection === "customers") {
        if (method === "PATCH")
          return ok(await updateCustomer(key, await json(req, customerInput)));
        if (method === "DELETE") {
          await deleteCustomer(key);
          return ok({ deleted: true });
        }
      }
      if (resource.length === 2 && collection === "enquiries") {
        if (method === "PATCH") return ok(await saveEnquiry(await json(req, enquiryInput), key));
        if (method === "DELETE") {
          await deleteEnquiry(key);
          return ok({ deleted: true });
        }
      }
      if (collection === "enquiries" && resource.length === 3) {
        if (method === "PATCH" && sub === "room-prices")
          return ok(await updateRoomPricing(key, (await json(req, roomPricingInput)).prices));
        if (method === "PATCH" && sub === "status")
          return ok(await updateStatus(key, (await json(req, statusInput)).status));
        if (method === "POST" && sub === "sign-photo") {
          await json(req, requestUpload, 1024);
          await takeRateLimit("photo-upload", session.admin, 60);
          return ok(await signUpload(key, session.sid));
        }
        if (method === "POST" && sub === "photo")
          return ok(
            await attachPhoto(
              key,
              session.sid,
              (await json(req, z.object({ publicId: photoId }).strict(), 1024)).publicId,
            ),
          );
        if (method === "DELETE" && sub === "photo")
          return ok(await removePhoto(key, photoId.parse(req.nextUrl.searchParams.get("id"))));
      }
    }
    throw new HttpError(404, "This resource does not exist.");
  });
}
export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
