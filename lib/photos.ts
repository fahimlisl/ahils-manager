import { randomBytes } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { z } from "zod";
import { Enquiry, UploadIntent } from "./models";
import { HttpError } from "./http";
import { photoFormat } from "./validation";
import { getEnquiry } from "./repository";

const maxBytes = 10 * 1024 * 1024;
const maxPhotos = 12;
const active = { deletedAt: null };
export const mimeTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
] as const;
export const requestUpload = z
  .object({ mime: z.enum(mimeTypes), bytes: z.number().int().positive().max(maxBytes) })
  .strict();
export const cloudReady = () =>
  Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET &&
    process.env.CLOUDINARY_UPLOAD_PRESET,
  );
function cloud() {
  if (!cloudReady()) throw new HttpError(503, "Private photo storage has not been configured.");
  const cfg = {
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME!,
    api_key: process.env.CLOUDINARY_API_KEY!,
    api_secret: process.env.CLOUDINARY_API_SECRET!,
    secure: true,
    timeout: 8000,
  };
  cloudinary.config(cfg);
  return cfg;
}
export async function signUpload(id: string, sid: string) {
  const cfg = cloud();
  const enquiry = await Enquiry.findOne({ ...active, _id: id })
    .select("photos.publicId")
    .lean();
  if (!enquiry) throw new HttpError(404, "Enquiry not found.");
  if (enquiry.photos.length >= maxPhotos)
    throw new HttpError(409, "An enquiry can have up to 12 photos.");
  const publicId = `fieldwork/${id}/${randomBytes(16).toString("hex")}`;
  const params = {
    timestamp: Math.floor(Date.now() / 1000),
    public_id: publicId,
    type: "authenticated",
    overwrite: false,
    upload_preset: process.env.CLOUDINARY_UPLOAD_PRESET!,
    allowed_formats: "jpg,jpeg,png,webp,avif,heic,heif",
  };
  await UploadIntent.create({
    _id: publicId,
    enquiryId: id,
    sessionId: sid,
    expiresAt: new Date(Date.now() + 55 * 60_000),
  });
  return {
    endpoint: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloud_name)}/image/upload`,
    params,
    signature: cloudinary.utils.api_sign_request(params, cfg.api_secret),
    apiKey: cfg.api_key,
  };
}
export async function attachPhoto(id: string, sid: string, publicId: string) {
  const cfg = cloud();
  if (await Enquiry.exists({ ...active, _id: id, "photos.publicId": publicId }))
    return getEnquiry(id);
  if (
    !(await UploadIntent.exists({
      _id: publicId,
      enquiryId: id,
      sessionId: sid,
      expiresAt: { $gt: new Date() },
    }))
  )
    throw new HttpError(400, "This upload was not signed for this enquiry.");
  const resource = await cloudinary.api
    .resource(publicId, { type: "authenticated", resource_type: "image" })
    .catch((error) => {
      if (error?.http_code === 404 || error?.error?.http_code === 404)
        throw new HttpError(400, "The photo has not finished uploading.");
      throw error;
    });
  const format = photoFormat.safeParse(resource.format);
  const allowedUrl = `https://res.cloudinary.com/${cfg.cloud_name}/image/authenticated/`;
  if (
    resource.public_id !== publicId ||
    resource.type !== "authenticated" ||
    resource.resource_type !== "image" ||
    !format.success ||
    !Number.isSafeInteger(resource.bytes) ||
    resource.bytes <= 0 ||
    resource.bytes > maxBytes ||
    !String(resource.secure_url).startsWith(allowedUrl)
  ) {
    await destroy(publicId);
    throw new HttpError(400, "Unsupported photo. Choose an image under 10 MB.");
  }
  const result = await Enquiry.updateOne(
    {
      ...active,
      _id: id,
      "photos.publicId": { $ne: publicId },
      $expr: { $lt: [{ $size: "$photos" }, maxPhotos] },
    },
    { $push: { photos: { publicId, format: format.data, url: resource.secure_url } } },
  );
  if (
    !result.modifiedCount &&
    !(await Enquiry.exists({ ...active, _id: id, "photos.publicId": publicId }))
  ) {
    await destroy(publicId);
    throw new HttpError(409, "The enquiry is unavailable or already has 12 photos.");
  }
  await UploadIntent.deleteOne({ _id: publicId });
  return getEnquiry(id);
}
async function destroy(publicId: string) {
  cloud();
  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: "image",
    type: "authenticated",
    invalidate: true,
  });
  if (!["ok", "not found"].includes(result.result))
    throw new HttpError(503, "Photo deletion failed. Try again.");
}
export async function getPhoto(id: string, publicId: string) {
  cloud();
  const record = await Enquiry.findOne({ ...active, _id: id, "photos.publicId": publicId })
    .select({ photos: { $elemMatch: { publicId } } })
    .lean();
  const asset = record?.photos[0];
  if (!asset) throw new HttpError(404, "Photo not found.");
  const signed = cloudinary.utils.private_download_url(publicId, asset.format, {
    resource_type: "image",
    type: "authenticated",
    expires_at: Math.floor(Date.now() / 1000) + 60,
    attachment: false,
  });
  const upstream = await fetch(signed, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!upstream.ok || !upstream.body) throw new HttpError(404, "Photo could not be loaded.");
  const type = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    avif: "image/avif",
    heic: "image/heic",
    heif: "image/heif",
  }[photoFormat.parse(asset.format)];
  return new Response(upstream.body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
export async function removePhoto(id: string, publicId: string) {
  if (!(await Enquiry.exists({ ...active, _id: id, "photos.publicId": publicId })))
    throw new HttpError(404, "Photo not found.");
  await destroy(publicId);
  await Enquiry.updateOne({ ...active, _id: id }, { $pull: { photos: { publicId } } });
  return getEnquiry(id);
}
export async function deleteEnquiry(id: string) {
  const marked = await Enquiry.findOneAndUpdate(
    { ...active, _id: id },
    { $set: { deletedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  const entry = marked ?? (await Enquiry.findById(id).lean());
  if (!entry) throw new HttpError(404, "Enquiry not found.");
  for (const photo of entry.photos) await destroy(photo.publicId);
  await Enquiry.deleteOne({ _id: id, deletedAt: { $ne: null } });
}
export async function cleanUpPhotos() {
  let discarded = 0;
  let deleted = 0;
  const errors: string[] = [];
  const cutoff = new Date(Date.now() - 15 * 60_000);
  for (const intent of await UploadIntent.find({ expiresAt: { $lt: cutoff } })
    .sort("expiresAt")
    .limit(100)
    .lean()) {
    try {
      if (!(await Enquiry.exists({ "photos.publicId": intent._id }))) await destroy(intent._id);
      await UploadIntent.deleteOne({ _id: intent._id });
      discarded++;
    } catch {
      errors.push(intent._id);
    }
  }
  for (const enquiry of await Enquiry.find({ deletedAt: { $lt: cutoff, $ne: null } })
    .select("_id")
    .sort("deletedAt")
    .limit(100)
    .lean()) {
    try {
      await deleteEnquiry(enquiry._id.toString());
      deleted++;
    } catch {
      errors.push(enquiry._id.toString());
    }
  }
  return { discarded, deleted, retryableFailures: errors.length };
}
