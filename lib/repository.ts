import mongoose, { type PipelineStage } from "mongoose";
import type { z } from "zod";
import { Customer, Enquiry } from "./models";
import { HttpError } from "./http";
import {
  statuses,
  type Customer as CustomerDTO,
  type DashboardData,
  type Enquiry as EnquiryDTO,
  type PageResult,
  type ScheduleItem,
  type Status,
} from "./records";
import type { customerInput, enquiryInput, listInput } from "./validation";

type Query = z.output<typeof listInput>;
type CustomerWrite = z.output<typeof customerInput>;
type EnquiryWrite = z.output<typeof enquiryInput>;
const active = { deletedAt: null };
const working = { $in: ["Pending", "In Progress"] };
const objectId = (v: string) => new mongoose.Types.ObjectId(v);
const textKey = (s: string) => s.normalize("NFKC").toLowerCase();
const locationFilter = (f: Query, prefix = "") => ({
  ...(f.district ? { [`${prefix}districtKey`]: textKey(f.district) } : {}),
  ...(f.area ? { [`${prefix}areaKey`]: textKey(f.area) } : {}),
});
const substring = (q: string) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
function dateRange({ from, to }: Query) {
  if (!from && !to) return {};
  return {
    createdAt: {
      ...(from ? { $gte: new Date(`${from}T00:00:00+05:30`) } : {}),
      ...(to ? { $lt: new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86_400_000) } : {}),
    },
  };
}
const customerFields = {
  _id: 1,
  name: 1,
  phone: 1,
  email: 1,
  district: 1,
  area: 1,
  address: 1,
  createdAt: 1,
  updatedAt: 1,
} as const;
const customerWithKeys = { ...customerFields, districtKey: 1, areaKey: 1 };
const joinCustomer: PipelineStage[] = [
  {
    $lookup: {
      from: Customer.collection.name,
      localField: "customerId",
      foreignField: "_id",
      as: "customer",
      pipeline: [{ $project: customerWithKeys }],
    },
  },
  { $unwind: "$customer" },
];
const excludeInternal: PipelineStage = {
  $project: {
    "customer.districtKey": 0,
    "customer.areaKey": 0,
    "photos.url": 0,
    deletedAt: 0,
    __v: 0,
  },
};
const order = (f: Query, field: string): Record<string, 1 | -1> =>
  f.sort === "name"
    ? { [field]: 1, _id: 1 }
    : f.sort === "oldest"
      ? { createdAt: 1, _id: 1 }
      : { createdAt: -1, _id: -1 };
const activeStatus = (status: string) => status === "Completed";
const locationKeys = (data: CustomerWrite) => ({
  ...data,
  districtKey: textKey(data.district),
  areaKey: textKey(data.area),
});
const paginate = <T>(items: T[], total: number, f: Query): PageResult<T> => ({
  items,
  total,
  page: f.page,
  pages: Math.max(1, Math.ceil(total / f.limit)),
});
const customerSearch = ["name", "phone", "email", "district", "area"];

export async function listCustomers(f: Query) {
  const filter = {
    ...locationFilter(f),
    ...dateRange(f),
    ...(f.q ? { $or: customerSearch.map((key) => ({ [key]: substring(f.q) })) } : {}),
  };
  if (f.status) {
    const [page] = await Customer.aggregate<{ items: CustomerDTO[]; total: { count: number }[] }>([
      { $match: filter },
      { $sort: order(f, "name") },
      {
        $lookup: {
          from: Enquiry.collection.name,
          localField: "_id",
          foreignField: "customerId",
          as: "matchingEnquiry",
          pipeline: [
            { $match: { ...active, status: f.status } },
            { $limit: 1 },
            { $project: { _id: 1 } },
          ],
        },
      },
      { $match: { "matchingEnquiry.0": { $exists: true } } },
      {
        $facet: {
          items: [
            { $skip: (f.page - 1) * f.limit },
            { $limit: f.limit },
            { $project: customerFields },
          ],
          total: [{ $count: "count" }],
        },
      },
    ]).allowDiskUse(true);
    return paginate(page?.items ?? [], page?.total[0]?.count ?? 0, f);
  }
  const [items, total] = await Promise.all([
    Customer.find(filter)
      .select(customerFields)
      .sort(order(f, "name"))
      .skip((f.page - 1) * f.limit)
      .limit(f.limit)
      .lean(),
    Customer.countDocuments(filter),
  ]);
  return paginate(items, total, f);
}
export async function getCustomer(id: string) {
  const customer = await Customer.findById(id).select(customerFields).lean();
  if (!customer) throw new HttpError(404, "Customer not found.");
  return customer;
}
export async function createCustomer(data: CustomerWrite) {
  return getCustomer((await Customer.create(locationKeys(data)))._id.toString());
}
export async function updateCustomer(id: string, data: CustomerWrite) {
  const record = await Customer.findByIdAndUpdate(
    id,
    { $set: locationKeys(data) },
    { returnDocument: "after", runValidators: true },
  )
    .select(customerFields)
    .lean();
  if (!record) throw new HttpError(404, "Customer not found.");
  return record;
}
export async function deleteCustomer(id: string) {
  await mongoose.connection.transaction(async (session) => {
    const removed = await Customer.findByIdAndDelete(id, { session });
    if (!removed) throw new HttpError(404, "Customer not found.");
    if (await Enquiry.exists({ ...active, customerId: id }).session(session))
      throw new HttpError(
        409,
        "Remove or reassign this customer’s enquiries before deleting their profile.",
      );
  });
}
export async function listLocations() {
  return Customer.aggregate<{ district: string; area: string }>([
    {
      $group: {
        _id: { district: "$districtKey", area: "$areaKey" },
        district: { $first: "$district" },
        area: { $first: "$area" },
      },
    },
    { $sort: { district: 1, area: 1 } },
    { $limit: 500 },
    { $project: { _id: 0, district: 1, area: 1 } },
  ]);
}
export async function getEnquiry(id: string) {
  const [entry] = await Enquiry.aggregate<EnquiryDTO>([
    { $match: { ...active, _id: objectId(id) } },
    ...joinCustomer,
    excludeInternal,
  ]);
  if (!entry) throw new HttpError(404, "Enquiry not found.");
  return entry;
}
export async function calendarVisits(month: string): Promise<EnquiryDTO[]> {
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1) - 330 * 60_000);
  const end = new Date(Date.UTC(year, monthNumber, 1) - 330 * 60_000);
  return Enquiry.aggregate<EnquiryDTO>([
    { $match: { ...active, visitDate: { $gte: start, $lt: end } } },
    { $sort: { visitDate: 1, _id: 1 } },
    ...joinCustomer,
    excludeInternal,
  ]).allowDiskUse(true);
}
export async function updateRoomPricing(id: string, prices: number[]) {
  const key = objectId(id);
  const current = await Enquiry.findOne({ ...active, _id: key })
    .select("rooms")
    .lean();
  if (!current) throw new HttpError(404, "Enquiry not found.");
  if (current.rooms.length !== prices.length)
    throw new HttpError(409, "The room list changed. Reopen the enquiry and try again.");
  const roomPrices = Object.fromEntries(
    prices.map((price, index) => [`rooms.${index}.price`, price]),
  );
  const amount = Math.round(prices.reduce((total, price) => total + price, 0) * 100) / 100;
  const changed = await Enquiry.updateOne(
    { ...active, _id: key, rooms: { $size: prices.length } },
    { $set: { ...roomPrices, amount } },
    { runValidators: true },
  );
  if (!changed.matchedCount)
    throw new HttpError(409, "The room list changed. Reopen the enquiry and try again.");
  return getEnquiry(id);
}
export async function listEnquiries(f: Query) {
  const now = new Date();
  const filter = {
    ...active,
    ...dateRange(f),
    ...(f.customerId ? { customerId: objectId(f.customerId) } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.upcoming === "true"
      ? {
          $and: [
            { status: working },
            { $or: [{ visitDate: { $gte: now } }, { dueDate: { $gte: now } }] },
          ],
        }
      : {}),
  };
  const needsJoin = Boolean(f.q || f.district || f.area);
  const filtersAfterJoin: PipelineStage[] = needsJoin
    ? [
        ...joinCustomer,
        {
          $match: {
            ...locationFilter(f, "customer."),
            ...(f.q
              ? {
                  $or: ["title", ...customerSearch.map((k) => `customer.${k}`)].map((key) => ({
                    [key]: substring(f.q),
                  })),
                }
              : {}),
          },
        },
      ]
    : [];
  const [page] = await Enquiry.aggregate<{ items: EnquiryDTO[]; total: { count: number }[] }>([
    { $match: filter },
    { $sort: order(f, "title") },
    ...filtersAfterJoin,
    {
      $facet: {
        items: [
          { $skip: (f.page - 1) * f.limit },
          { $limit: f.limit },
          ...(needsJoin ? [] : (joinCustomer as PipelineStage.FacetPipelineStage[])),
          excludeInternal as PipelineStage.FacetPipelineStage,
        ],
        total: [{ $count: "count" }],
      },
    },
  ]).allowDiskUse(true);
  return paginate(page?.items ?? [], page?.total[0]?.count ?? 0, f);
}
export async function saveEnquiry(input: EnquiryWrite, id?: string) {
  const { newCustomer, customerId, ...data } = input;
  const savedId = await mongoose.connection.transaction(async (session) => {
    const customer = newCustomer
      ? (await Customer.create([locationKeys(newCustomer)], { session }))[0]
      : await Customer.findByIdAndUpdate(customerId, { $inc: { refVersion: 1 } }, { session });
    if (!customer) throw new HttpError(404, "The selected customer no longer exists.");
    const update = { ...data, customerId: customer._id, isCompleted: activeStatus(data.status) };
    if (!id) return (await Enquiry.create([update], { session }))[0]._id.toString();
    const changed = await Enquiry.updateOne(
      { ...active, _id: id },
      { $set: update },
      { session, runValidators: true },
    );
    if (!changed.matchedCount) throw new HttpError(404, "Enquiry not found.");
    return id;
  });
  return getEnquiry(savedId);
}
export async function updateStatus(id: string, status: Status) {
  const changed = await Enquiry.updateOne(
    { _id: id, ...active },
    { $set: { status, isCompleted: activeStatus(status) } },
  );
  if (!changed.matchedCount) throw new HttpError(404, "Enquiry not found.");
  return getEnquiry(id);
}
export async function dashboard(): Promise<DashboardData> {
  const now = new Date();
  const recent = Enquiry.aggregate<EnquiryDTO>([
    { $match: active },
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 5 },
    ...joinCustomer,
    excludeInternal,
  ]);
  const schedule = (field: "visitDate" | "dueDate") =>
    Enquiry.aggregate<EnquiryDTO>([
      { $match: { ...active, status: working, [field]: { $gte: now } } },
      { $sort: { [field]: 1, _id: 1 } },
      { $limit: 3 },
      ...joinCustomer,
      excludeInternal,
    ]);
  const [customers, grouped, latest, visits, due] = await Promise.all([
    Customer.countDocuments(),
    Enquiry.aggregate<{ _id: Status; count: number }>([
      { $match: active },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    recent,
    schedule("visitDate"),
    schedule("dueDate"),
  ]);
  const counts = Object.fromEntries(
    statuses.map((s) => [s, grouped.find((row) => row._id === s)?.count ?? 0]),
  ) as DashboardData["counts"];
  const upcoming: ScheduleItem[] = [
    ...visits.map((enquiry) => ({
      enquiry,
      date: new Date(enquiry.visitDate!).toISOString(),
      kind: "Visit" as const,
    })),
    ...due.map((enquiry) => ({
      enquiry,
      date: new Date(enquiry.dueDate!).toISOString(),
      kind: "Due date" as const,
    })),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 3);
  return {
    customers,
    enquiries: grouped.reduce((n, row) => n + row.count, 0),
    counts,
    recent: latest,
    upcoming,
  };
}
