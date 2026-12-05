export const statuses = ["Pending", "In Progress", "Completed", "Cancelled"] as const;
export type Status = (typeof statuses)[number];
export type CustomerInput = {
  name: string;
  phone: string;
  email?: string;
  district: string;
  area: string;
  address?: string;
};
export type Customer = CustomerInput & { _id: string; createdAt: string; updatedAt: string };
export type Room = { name: string; length: number; width: number; price: number };
export type Photo = { publicId: string; format: string };
export type EnquiryInput = {
  title: string;
  customerId?: string;
  newCustomer?: CustomerInput;
  rooms: Room[];
  amount?: number | null;
  conclusion?: string;
  notes?: string;
  dueDate?: string | null;
  visitDate?: string | null;
  mapUrl?: string;
  status: Status;
};
export type Enquiry = Omit<EnquiryInput, "newCustomer" | "customerId"> & {
  _id: string;
  customerId: string;
  customer: Customer;
  isCompleted: boolean;
  photos: Photo[];
  createdAt: string;
  updatedAt: string;
};
export type PageResult<T> = { items: T[]; total: number; page: number; pages: number };
export type ScheduleItem = { enquiry: Enquiry; date: string; kind: "Visit" | "Due date" };
export type DashboardData = {
  customers: number;
  enquiries: number;
  counts: Record<Status, number>;
  recent: Enquiry[];
  upcoming: ScheduleItem[];
};
export type Location = { district: string; area: string };
export type Filters = {
  q: string;
  district: string;
  area: string;
  status: string;
  from: string;
  to: string;
  sort: string;
  page: number;
  upcoming?: boolean;
  customerId?: string;
};
export const emptyFilters: Filters = {
  q: "",
  district: "",
  area: "",
  status: "",
  from: "",
  to: "",
  sort: "newest",
  page: 1,
};
export const businessZone = "Asia/Kolkata";
export const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
export const shortDate = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: businessZone,
  }).format(new Date(value));
export const fullDate = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: businessZone,
  }).format(new Date(value));
export const timeLabel = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: businessZone,
  }).format(new Date(value));
export const datePart = (value: string, part: "month" | "day") =>
  new Intl.DateTimeFormat("en-IN", {
    [part]: part === "month" ? "short" : "numeric",
    timeZone: businessZone,
  }).format(new Date(value));
export const initials = (value: string) =>
  value
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
export const statusTone: Record<Status, string> = {
  Pending: "amber",
  "In Progress": "indigo",
  Completed: "green",
  Cancelled: "grey",
};
