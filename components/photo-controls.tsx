"use client";

import { useEffect, useId, useState } from "react";
import useSWR from "swr";
import { ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiResponse, errorText, photoUrl, write } from "@/lib/client";
import type { Enquiry, Photo } from "@/lib/records";

const allowed = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/heic", "image/heif"];
export type Draft = { key: string; file: File };
const loadPhoto = async (url: string) => (await apiResponse(url)).blob();
function useObjectURL(source?: Blob) {
  const [object, setObject] = useState<{ source: Blob; url: string }>();
  useEffect(() => {
    if (!source) return;
    const url = URL.createObjectURL(source);
    setObject({ source, url });
    return () => URL.revokeObjectURL(url);
  }, [source]);
  return source === object?.source ? object?.url : undefined;
}
export function PrivatePhoto({
  enquiryId,
  photo,
  full = false,
}: {
  enquiryId: string;
  photo: Photo;
  full?: boolean;
}) {
  const { data, error } = useSWR(photoUrl(enquiryId, photo.publicId), loadPhoto, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });
  const url = useObjectURL(data);
  return url ? (
    <img
      className={
        full
          ? "max-h-[75dvh] w-full object-contain"
          : "aspect-square w-full rounded-md object-cover"
      }
      src={url}
      alt="Enquiry attachment"
    />
  ) : (
    <span className="bg-muted text-muted-foreground grid aspect-square place-items-center rounded-md p-2 text-center text-xs">
      {error ? (
        "Photo unavailable"
      ) : (
        <LoaderCircle className="animate-spin" size={18} aria-label="Loading photo" />
      )}
    </span>
  );
}
function Preview({ draft, remove }: { draft: Draft; remove: () => void }) {
  const url = useObjectURL(draft.file);
  return (
    <li className="relative flex flex-col gap-1">
      <img className="aspect-square w-full rounded-md border object-cover" src={url} alt="" />
      <span className="truncate text-xs" title={draft.file.name}>
        {draft.file.name}
      </span>
      <button
        type="button"
        className="icon-only absolute top-1 right-1 bg-white"
        onClick={remove}
        aria-label={`Remove ${draft.file.name}`}
      >
        <Trash2 size={14} />
      </button>
    </li>
  );
}
export function PhotoPicker({
  drafts,
  setDrafts,
  remaining = 12,
  disabled,
}: {
  drafts: Draft[];
  setDrafts: (d: Draft[]) => void;
  remaining?: number;
  disabled?: boolean;
}) {
  const id = useId();
  const [dragging, setDragging] = useState(false);
  function add(files: FileList | null) {
    if (!files || disabled) return;
    const fresh = Array.from(files).filter((file) => {
      if (!allowed.includes(file.type) || !file.size || file.size > 10 * 1024 * 1024) {
        toast.error(`${file.name}: choose a supported image under 10 MB.`);
        return false;
      }
      return !drafts.some(
        (d) =>
          d.file.name === file.name &&
          d.file.size === file.size &&
          d.file.lastModified === file.lastModified,
      );
    });
    if (fresh.length + drafts.length > remaining)
      toast.error(`You can add up to ${remaining} more photos.`);
    setDrafts([
      ...drafts,
      ...fresh
        .slice(0, Math.max(0, remaining - drafts.length))
        .map((file) => ({ file, key: crypto.randomUUID() })),
    ]);
  }
  return (
    <div className="flex flex-col gap-2">
      <input
        className="peer sr-only"
        id={id}
        type="file"
        multiple
        accept={allowed.join(",")}
        disabled={disabled || !remaining}
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />
      <label
        htmlFor={id}
        className={`text-muted-foreground peer-focus-visible:ring-primary flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed p-2 text-center text-xs peer-focus-visible:ring-2 ${dragging ? "bg-accent" : "bg-muted/40"}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add(e.dataTransfer.files);
        }}
      >
        <ImagePlus size={18} aria-hidden="true" />
        <strong className="text-foreground">Choose photos or drag them here</strong>JPEG, PNG, WebP,
        AVIF or HEIC · Up to 10 MB each
      </label>
      {!!drafts.length && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {drafts.map((draft) => (
            <Preview
              key={draft.key}
              draft={draft}
              remove={() => !disabled && setDrafts(drafts.filter((d) => d.key !== draft.key))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
type Signed = {
  endpoint: string;
  params: Record<string, string | boolean | number>;
  signature: string;
  apiKey: string;
};
function sendToCloud(signed: Signed, file: File, progress: (n: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", signed.endpoint);
    xhr.timeout = 90_000;
    const body = new FormData();
    for (const [key, value] of Object.entries(signed.params)) body.append(key, String(value));
    body.append("signature", signed.signature);
    body.append("api_key", signed.apiKey);
    body.append("file", file);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress((e.loaded / e.total) * 0.9);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error("Cloudinary did not accept the photo."));
    };
    xhr.onerror = xhr.ontimeout = () =>
      reject(new Error("Photo upload timed out or lost its connection."));
    xhr.send(body);
  });
}
export async function uploadPhotos(
  enquiry: Enquiry,
  drafts: Draft[],
  progress: (n: number) => void,
) {
  let record = enquiry;
  const failed: Draft[] = [];
  for (let i = 0; i < drafts.length; i++) {
    const draft = drafts[i];
    try {
      const signed = await write<Signed>(`/api/enquiries/${record._id}/sign-photo`, "POST", {
        mime: draft.file.type,
        bytes: draft.file.size,
      });
      await sendToCloud(signed, draft.file, (value) =>
        progress(Math.round(((i + value) / drafts.length) * 100)),
      );
      record = await write<Enquiry>(`/api/enquiries/${record._id}/photo`, "POST", {
        publicId: signed.params.public_id,
      });
    } catch (error) {
      failed.push(draft);
      toast.error(`${draft.file.name}: ${errorText(error)}`);
    }
    progress(Math.round(((i + 1) / drafts.length) * 100));
  }
  return { record, failed };
}
