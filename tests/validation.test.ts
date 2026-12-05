import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";
import { ContactActions } from "../components/contact-actions";
import { createInvoicePdf } from "../lib/invoice";
import {
  calendarMonthInput,
  customerInput,
  enquiryInput,
  listInput,
  normalizePhone,
  photoId,
  roomPricingInput,
} from "../lib/validation";

const valid = {
  customerId: "ca0000000000000000000000",
  title: "Site visit",
  rooms: [],
  status: "Pending",
};
test("normalizes Indian and international phone numbers without accepting extensions or junk", () => {
  assert.equal(normalizePhone("098765 43210"), "+919876543210");
  assert.equal(normalizePhone("+91 98765-43210"), "+919876543210");
  assert.equal(normalizePhone("call 9876543210"), null);
  assert.equal(normalizePhone("+91 9876543210 ext 1"), null);
  assert.equal(
    customerInput.safeParse({ name: "A", phone: "123", district: "B", area: "C" }).success,
    false,
  );
});
test("validates customer choice, dimensions, dates, and map URLs", () => {
  assert.equal(
    enquiryInput.safeParse({ ...valid, mapUrl: "https://maps.app.goo.gl/abc" }).success,
    true,
  );
  assert.equal(
    enquiryInput.safeParse({ ...valid, mapUrl: "https://maps.app.goo.gl.attacker.example/a" })
      .success,
    false,
  );
  assert.equal(
    enquiryInput.safeParse({ ...valid, mapUrl: "http://maps.google.com/a" }).success,
    false,
  );
  assert.equal(
    enquiryInput.safeParse({ ...valid, rooms: [{ name: "Kitchen", length: -2, width: 5 }] })
      .success,
    false,
  );
  assert.equal(
    enquiryInput.parse({ ...valid, rooms: [{ name: "Kitchen", length: 12, width: 10 }] }).rooms[0]
      .price,
    0,
  );
  assert.equal(
    enquiryInput.safeParse({
      ...valid,
      rooms: [{ name: "Kitchen", length: 12, width: 10, price: 2500.5 }],
    }).success,
    true,
  );
  assert.equal(roomPricingInput.safeParse({ prices: [2500.5, 0] }).success, true);
  assert.equal(roomPricingInput.safeParse({ prices: [2500.555] }).success, false);
  assert.equal(calendarMonthInput.safeParse("2026-12").success, true);
  assert.equal(calendarMonthInput.safeParse("2026-13").success, false);
  assert.equal(enquiryInput.safeParse({ ...valid, customerId: undefined }).success, false);
  assert.equal(listInput.safeParse({ from: "2026-12-01", to: "2026-11-01" }).success, false);
  assert.equal(photoId.safeParse("../photo.png").success, false);
});
test("generates a valid room-pricing invoice PDF", async () => {
  const now = new Date().toISOString();
  const customer = {
    _id: "ca0000000000000000000000",
    name: "Test Customer",
    phone: "+919876543210",
    email: "test@example.com",
    district: "Howrah",
    area: "Shibpur",
    address: "",
    createdAt: now,
    updatedAt: now,
  };
  const bytes = await createInvoicePdf({
    _id: "ea0000000000000000000000",
    title: "Living room work",
    customerId: customer._id,
    customer,
    rooms: [{ name: "Living room", length: 12, width: 10, price: 2500.5 }],
    amount: 2500.5,
    conclusion: "",
    notes: "",
    dueDate: null,
    visitDate: now,
    mapUrl: "",
    status: "Pending",
    isCompleted: false,
    photos: [],
    createdAt: now,
    updatedAt: now,
  });
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString(), "%PDF-");
});
test("contact actions normalize saved numbers and open call and WhatsApp links separately", () => {
  const html = renderToStaticMarkup(
    createElement(ContactActions, {
      person: { name: "Test Customer", phone: "+91 98765 43210" },
      showLabels: true,
    }),
  );
  assert.match(html, /href="tel:\+919876543210"/);
  assert.match(html, /href="https:\/\/wa\.me\/919876543210"/);
  assert.equal((html.match(/target="_blank"/g) ?? []).length, 2);
  assert.equal((html.match(/rel="noopener noreferrer"/g) ?? []).length, 2);
});
