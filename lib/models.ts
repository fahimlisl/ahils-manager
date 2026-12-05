import mongoose, { Schema, type Model } from "mongoose";

function model<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T>) ?? mongoose.model<T>(name, schema);
}
const adminSchema = new Schema(
  {
    singleton: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    phone: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
  },
  { timestamps: true },
);
const sessionSchema = new Schema(
  {
    _id: { type: String, required: true },
    adminId: { type: Schema.Types.ObjectId, required: true, index: true },
    refreshHash: { type: String, required: true },
    usedHashes: { type: [String], default: [] },
    rotatedAt: Date,
    expiresAt: { type: Date, required: true, expires: 0 },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
const customerSchema = new Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true },
    email: { type: String, default: "" },
    district: { type: String, required: true },
    area: { type: String, required: true },
    address: { type: String, default: "" },
    districtKey: { type: String, required: true },
    areaKey: { type: String, required: true },
    refVersion: { type: Number, default: 0, select: false },
  },
  { timestamps: true },
);
customerSchema.index({ districtKey: 1, areaKey: 1, createdAt: -1 });
customerSchema.index({ createdAt: -1, _id: -1 });
customerSchema.index({ name: 1, _id: 1 });
const room = new Schema(
  {
    name: { type: String, required: true },
    length: { type: Number, required: true },
    width: { type: Number, required: true },
    price: { type: Number, required: true, default: 0, min: 0, max: 1_000_000_000 },
  },
  { _id: false },
);
const photo = new Schema(
  {
    publicId: { type: String, required: true },
    url: { type: String, required: true },
    format: { type: String, required: true },
  },
  { _id: false },
);
const enquirySchema = new Schema(
  {
    title: { type: String, required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
    rooms: [room],
    amount: { type: Number, default: null },
    conclusion: { type: String, default: "" },
    notes: { type: String, default: "" },
    dueDate: { type: Date, default: null },
    visitDate: { type: Date, default: null },
    mapUrl: { type: String, default: "" },
    status: {
      type: String,
      enum: ["Pending", "In Progress", "Completed", "Cancelled"],
      required: true,
    },
    isCompleted: { type: Boolean, required: true },
    photos: [photo],
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
enquirySchema.index({ deletedAt: 1, createdAt: -1, _id: -1 });
enquirySchema.index({ customerId: 1, deletedAt: 1, createdAt: -1 });
enquirySchema.index({ deletedAt: 1, status: 1, createdAt: -1 });
enquirySchema.index({ deletedAt: 1, status: 1, visitDate: 1 });
enquirySchema.index({ deletedAt: 1, status: 1, dueDate: 1 });
enquirySchema.index({ deletedAt: 1, title: 1, _id: 1 });
const limitSchema = new Schema(
  {
    _id: { type: String, required: true },
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false },
);
const uploadSchema = new Schema(
  {
    _id: { type: String, required: true },
    enquiryId: { type: Schema.Types.ObjectId, required: true, index: true },
    sessionId: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: true },
  },
  { versionKey: false },
);

export const Admin = model("Admin", adminSchema);
export const Session = model("Session", sessionSchema);
export const Customer = model("Customer", customerSchema);
export const Enquiry = model("Enquiry", enquirySchema);
export const RateLimit = model("RateLimit", limitSchema);
export const UploadIntent = model("UploadIntent", uploadSchema);
export const models = [Admin, Session, Customer, Enquiry, RateLimit, UploadIntent];
