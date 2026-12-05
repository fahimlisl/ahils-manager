import { z } from "zod";
import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { statuses } from "./records";

export const normalizePhone = (value: string) => {
  const phone = parsePhoneNumberFromString(value.trim(), { defaultCountry: "IN", extract: false });
  return phone?.isValid() && !phone.ext ? phone.number : null;
};
const phone = z
  .string()
  .trim()
  .max(32)
  .transform((s, ctx) => {
    const number = normalizePhone(s);
    if (number) return number;
    ctx.addIssue({
      code: "custom",
      message: "Enter a valid phone number (include the country code outside India).",
    });
    return z.NEVER;
  });
const required = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required.`).max(max);
const optional = (max: number) => z.string().trim().max(max).optional().default("");
export const id = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid record ID.");
export const customerInput = z
  .object({
    name: required("Customer name", 100),
    phone,
    email: z
      .union([z.email().max(254), z.literal("")])
      .optional()
      .default(""),
    district: required("District", 80),
    area: required("Area or locality", 80),
    address: optional(600),
  })
  .strict();
export const statusInput = z.object({ status: z.enum(statuses) }).strict();
const mapUrl = z
  .union([
    z.literal(""),
    z
      .url({ protocol: /^https$/ })
      .max(1600)
      .refine((value) => {
        try {
          const u = new URL(value);
          const host = u.hostname;
          return (
            !u.username &&
            !u.password &&
            !u.port &&
            ((["google.com", "www.google.com"].includes(host) &&
              /^\/maps(?:\/|$)/.test(u.pathname)) ||
              host === "maps.google.com" ||
              host === "maps.app.goo.gl" ||
              (host === "goo.gl" && u.pathname.startsWith("/maps/")))
          );
        } catch {
          return false;
        }
      }, "Use an HTTPS Google Maps link."),
  ])
  .optional()
  .default("");
const dateTime = z.iso.datetime({ offset: true }).nullable().optional().default(null);
export const enquiryInput = z
  .object({
    title: required("Enquiry title", 140),
    customerId: id.optional(),
    newCustomer: customerInput.optional(),
    rooms: z
      .array(
        z
          .object({
            name: required("Room name", 80),
            length: z.number().positive().max(10000),
            width: z.number().positive().max(10000),
            price: z.number().min(0).max(1_000_000_000).multipleOf(0.01).default(0),
          })
          .strict(),
      )
      .max(30),
    amount: z
      .number()
      .min(0)
      .max(1_000_000_000)
      .multipleOf(0.01)
      .nullable()
      .optional()
      .default(null),
    conclusion: optional(4000),
    notes: optional(6000),
    dueDate: dateTime,
    visitDate: dateTime,
    mapUrl,
    status: z.enum(statuses),
  })
  .strict()
  .refine((data) => Boolean(data.customerId) !== Boolean(data.newCustomer), {
    message: "Select an existing customer or enter a new one.",
  });
export const roomPricingInput = z
  .object({ prices: z.array(z.number().min(0).max(1_000_000_000).multipleOf(0.01)).max(30) })
  .strict();
export const calendarMonthInput = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a valid calendar month.");
export const loginInput = z
  .object({
    identifier: required("Email or phone number", 254),
    password: z
      .string()
      .min(1)
      .max(72)
      .refine((value) => new TextEncoder().encode(value).length <= 72, "Password is too long."),
  })
  .strict();
export const adminInput = z
  .object({
    name: required("Name", 100),
    email: z
      .email()
      .max(254)
      .transform((value) => value.toLowerCase()),
    phone,
    password: z
      .string()
      .min(14)
      .max(72)
      .refine((value) => new TextEncoder().encode(value).length <= 72, "Password is too long."),
  })
  .strict();
const queryDate = z.union([z.literal(""), z.iso.date()]).default("");
export const listInput = z
  .object({
    q: optional(100),
    district: optional(80),
    area: optional(80),
    status: z.union([z.literal(""), z.enum(statuses)]).default(""),
    from: queryDate,
    to: queryDate,
    sort: z.enum(["newest", "oldest", "name"]).default("newest"),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
    upcoming: z.enum(["true", "false"]).optional(),
    customerId: id.optional(),
  })
  .refine(
    (v) => !v.from || !v.to || v.to >= v.from,
    "The end date must be on or after the start date.",
  );
export const photoId = z.string().regex(/^fieldwork\/[a-f0-9]{24}\/[a-f0-9]{32}$/);
export const photoFormat = z.enum(["jpg", "jpeg", "png", "webp", "avif", "heic", "heif"]);
