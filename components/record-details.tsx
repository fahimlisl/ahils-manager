"use client";

import { useState } from "react";
import {
  CalendarDays,
  Check,
  ExternalLink,
  FileDown,
  Image as ImageIcon,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContactActions } from "./contact-actions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { errorText, photoUrl, write } from "@/lib/client";
import { downloadInvoice } from "@/lib/invoice";
import {
  emptyFilters,
  fullDate,
  initials,
  money,
  timeLabel,
  type Customer,
  type Enquiry,
  type Photo,
  type Status,
} from "@/lib/records";
import { Blank, LoadingPanel, StatusBadge } from "./dashboard";
import { EnquiryTable, Pagination, QuickStatus, RequestError } from "./record-lists";
import { useList } from "./use-records";
import { PhotoPicker, PrivatePhoto, uploadPhotos, type Draft } from "./photo-controls";

function Detail({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground mb-1 text-xs font-medium">{name}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}
export function CustomerProfile({
  record,
  open,
  add,
  edit,
  remove,
}: {
  record: Customer;
  open: (e: Enquiry) => void;
  add: () => void;
  edit: () => void;
  remove: () => void;
}) {
  const [page, setPage] = useState(1);
  const result = useList<Enquiry>(
    "enquiries",
    { ...emptyFilters, customerId: record._id, page },
    6,
  );
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="avatar" aria-hidden="true">
            {initials(record.name)}
          </span>
          <span className="helper">Customer since {fullDate(record.createdAt)}</span>
        </div>
        <div className="actions">
          <Button variant="outline" size="sm" onClick={edit}>
            <Pencil data-icon="inline-start" />
            Edit profile
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Delete customer" onClick={remove}>
            <Trash2 />
          </Button>
        </div>
      </div>
      <dl className="field-grid bg-muted/35 rounded-lg border p-3">
        <Detail name="Phone">{record.phone}</Detail>
        <Detail name="Email">{record.email || "—"}</Detail>
        <Detail name="District">{record.district}</Detail>
        <Detail name="Area / locality">{record.area}</Detail>
        {record.address && <Detail name="Address">{record.address}</Detail>}
      </dl>
      <ContactActions person={record} showLabels />
      <section className="panel">
        <header className="panel-header">
          <div>
            <h2>Associated enquiries</h2>
            <p>All enquiries for this customer.</p>
          </div>
          <Button size="sm" onClick={add}>
            <Plus data-icon="inline-start" />
            New enquiry
          </Button>
        </header>
        {result.error ? (
          <RequestError error={result.error} retry={() => void result.retry()} />
        ) : !result.data ? (
          <LoadingPanel />
        ) : (
          <>
            <EnquiryTable enquiries={result.data.items} open={open} compact />
            <Pagination data={result.data} setPage={setPage} />
          </>
        )}
      </section>
    </div>
  );
}
export function EnquiryProfile({
  record,
  photosEnabled,
  change,
  edit,
  openCustomer,
  remove,
  onUpdate,
  onPhotos,
}: {
  record: Enquiry;
  photosEnabled: boolean;
  change: (e: Enquiry, status: Status) => Promise<Enquiry>;
  edit: () => void;
  openCustomer: () => void;
  remove: () => void;
  onUpdate: (e: Enquiry) => void;
  onPhotos: (e: Enquiry) => void;
}) {
  const [photo, setPhoto] = useState<Photo>();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [deletePhoto, setDeletePhoto] = useState<Photo>();
  const [deleting, setDeleting] = useState(false);
  const [editingPrices, setEditingPrices] = useState(false);
  const [savingPrices, setSavingPrices] = useState(false);
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [prices, setPrices] = useState(() => record.rooms.map((room) => String(room.price ?? 0)));
  const roomTotal = record.rooms.reduce((sum, room) => sum + (Number(room.price) || 0), 0);
  const draftTotal = editingPrices
    ? prices.reduce((sum, price) => sum + (Number(price) || 0), 0)
    : roomTotal;
  async function savePrices() {
    const nextPrices = prices.map((value) => (value.trim() ? Number(value) : Number.NaN));
    if (
      nextPrices.some(
        (price) =>
          !Number.isFinite(price) ||
          price < 0 ||
          price > 1_000_000_000 ||
          Math.abs(price * 100 - Math.round(price * 100)) > 0.000001,
      )
    ) {
      toast.error("Enter a valid price for each room, using up to two decimal places.");
      return;
    }
    setSavingPrices(true);
    try {
      const updated = await write<Enquiry>(`/api/enquiries/${record._id}/room-prices`, "PATCH", {
        prices: nextPrices,
      });
      setPrices(updated.rooms.map((room) => String(room.price ?? 0)));
      setEditingPrices(false);
      onUpdate(updated);
      toast.success("Room prices saved.");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSavingPrices(false);
    }
  }
  async function generateInvoice() {
    setGeneratingInvoice(true);
    try {
      await downloadInvoice(record);
      toast.success("Invoice PDF downloaded.");
    } catch {
      toast.error("Could not generate the invoice PDF. Please try again.");
    } finally {
      setGeneratingInvoice(false);
    }
  }
  async function upload() {
    setUploading(true);
    setProgress(0);
    try {
      const result = await uploadPhotos(record, drafts, setProgress);
      onPhotos(result.record);
      setDrafts(result.failed);
      if (result.failed.length < drafts.length) toast.success("Photos attached.");
    } finally {
      setUploading(false);
    }
  }
  async function removePhoto() {
    if (!deletePhoto) return;
    setDeleting(true);
    try {
      onPhotos(await write<Enquiry>(photoUrl(record._id, deletePhoto.publicId), "DELETE"));
      setDeletePhoto(undefined);
      toast.success("Photo deleted.");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setDeleting(false);
    }
  }
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusBadge status={record.status} />
        <div className="actions">
          <QuickStatus record={record} change={change} />
          <Button variant="outline" size="sm" onClick={edit}>
            <Pencil data-icon="inline-start" />
            Edit enquiry
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Delete enquiry" onClick={remove}>
            <Trash2 />
          </Button>
        </div>
      </div>
      <dl className="field-grid bg-muted/35 rounded-lg border p-3">
        <Detail name="Customer">
          <button className="row-title" onClick={openCustomer}>
            {record.customer.name}
          </button>
        </Detail>
        <Detail name="Location">
          <span className="flex items-center gap-1">
            <MapPin size={14} aria-hidden="true" />
            {record.customer.area}, {record.customer.district}
          </span>
        </Detail>
        <Detail name="Agreed amount">{record.amount != null ? money(record.amount) : "—"}</Detail>
        <Detail name="Completed">{record.isCompleted ? "Yes" : "No"}</Detail>
        <Detail name="Visit date and time (IST)">
          {record.visitDate
            ? `${fullDate(record.visitDate)} at ${timeLabel(record.visitDate)}`
            : "Not scheduled"}
        </Detail>
        <Detail name="Due date">
          <span className="flex items-center gap-1">
            <CalendarDays size={14} aria-hidden="true" />
            {record.dueDate ? fullDate(record.dueDate) : "Not set"}
          </span>
        </Detail>
        <Detail name="Created">{fullDate(record.createdAt)}</Detail>
        <Detail name="Last updated">{fullDate(record.updatedAt)}</Detail>
      </dl>
      <div className="actions">
        <ContactActions person={record.customer} showLabels />
        {record.mapUrl && (
          <a href={record.mapUrl} target="_blank" rel="noopener noreferrer" className="link-button">
            <ExternalLink size={14} />
            Open Google Maps
          </a>
        )}
      </div>
      <section className="form-section flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold">
              Room pricing <span className="text-muted-foreground">({record.rooms.length})</span>
            </h3>
            <p className="helper">
              Set a price for each room; the total updates the agreed amount.
            </p>
          </div>
          {record.rooms.length > 0 &&
            (editingPrices ? (
              <div className="actions">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPrices(record.rooms.map((room) => String(room.price ?? 0)));
                    setEditingPrices(false);
                  }}
                  disabled={savingPrices}
                >
                  <X data-icon="inline-start" />
                  Cancel
                </Button>
                <Button size="sm" onClick={() => void savePrices()} disabled={savingPrices}>
                  <Check data-icon="inline-start" />
                  {savingPrices ? "Saving…" : "Save prices"}
                </Button>
              </div>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setEditingPrices(true)}>
                <Pencil data-icon="inline-start" />
                Edit prices
              </Button>
            ))}
        </div>
        {record.rooms.length ? (
          <ul className="grid gap-2">
            {record.rooms.map((room, index) => (
              <li
                key={`${room.name}-${index}`}
                className="bg-muted/25 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2"
              >
                <div className="min-w-0">
                  <strong className="block truncate text-sm">{room.name}</strong>
                  <span className="helper">
                    {room.length} × {room.width} ft
                  </span>
                </div>
                {editingPrices ? (
                  <label className="flex items-center gap-2">
                    <span className="sr-only">Price for {room.name}</span>
                    <input
                      className="control max-w-40 text-right"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max="1000000000"
                      step="0.01"
                      value={prices[index] ?? "0"}
                      onChange={(event) =>
                        setPrices((current) =>
                          current.map((price, i) => (i === index ? event.target.value : price)),
                        )
                      }
                      disabled={savingPrices}
                    />
                  </label>
                ) : (
                  <span className="min-w-28 text-right text-sm font-semibold">
                    {money(room.price ?? 0)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="helper">Add rooms to set per-room prices.</p>
        )}
        <div className="flex justify-end border-t pt-2 text-sm">
          <span className="text-muted-foreground mr-auto">Room total</span>
          <strong>{money(draftTotal)}</strong>
        </div>
      </section>
      <section className="form-section grid gap-3">
        <DetailBlock label="Discussion conclusion" text={record.conclusion} />
        <DetailBlock label="Additional notes" text={record.notes} />
      </section>
      <section className="form-section flex flex-col gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <ImageIcon size={16} aria-hidden="true" />
          Photos <span className="text-muted-foreground">({record.photos.length})</span>
        </h3>
        {record.photos.length > 0 && (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {record.photos.map((item, i) => (
              <li key={item.publicId} className="relative">
                <button
                  className="block w-full"
                  aria-label={`View attachment ${i + 1} fullscreen`}
                  onClick={() => setPhoto(item)}
                >
                  <PrivatePhoto enquiryId={record._id} photo={item} />
                </button>
                <button
                  className="icon-only absolute top-1 right-1 bg-white"
                  aria-label={`Delete attachment ${i + 1}`}
                  onClick={() => setDeletePhoto(item)}
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {photosEnabled ? (
          <>
            <PhotoPicker
              drafts={drafts}
              setDrafts={setDrafts}
              remaining={12 - record.photos.length}
              disabled={uploading}
            />
            {uploading && (
              <label className="text-xs">
                Upload progress: {progress}%
                <progress className="accent-primary w-full" value={progress} max={100} />
              </label>
            )}
            {drafts.length > 0 && (
              <Button
                size="sm"
                disabled={uploading}
                className="w-fit"
                onClick={() => void upload()}
              >
                {uploading ? "Uploading…" : "Upload photos"}
              </Button>
            )}
          </>
        ) : (
          <p className="helper">Set up Cloudinary to upload new photos.</p>
        )}
      </section>
      <section className="form-section flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Invoice</h3>
          <p className="helper">Download a PDF based on saved room prices.</p>
        </div>
        <div className="actions">
          <strong className="text-sm">{money(roomTotal)}</strong>
          <Button onClick={() => void generateInvoice()} disabled={generatingInvoice}>
            <FileDown data-icon="inline-start" />
            {generatingInvoice ? "Generating…" : "Generate invoice PDF"}
          </Button>
        </div>
      </section>
      <Dialog
        open={!!photo}
        onOpenChange={(open) => {
          if (!open) setPhoto(undefined);
        }}
      >
        <DialogContent className="sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Enquiry photo</DialogTitle>
            <DialogDescription>{record.title}</DialogDescription>
          </DialogHeader>
          {photo && <PrivatePhoto enquiryId={record._id} photo={photo} full />}
        </DialogContent>
      </Dialog>
      <ConfirmDelete
        open={!!deletePhoto}
        title="Delete this photo?"
        description="The photo will be permanently removed from this enquiry."
        busy={deleting}
        close={() => setDeletePhoto(undefined)}
        confirm={removePhoto}
      />
    </div>
  );
}
function DetailBlock({ label, text }: { label: string; text?: string }) {
  return (
    <div>
      <h3 className="mb-1 font-semibold">{label}</h3>
      {text ? (
        <p className="text-muted-foreground text-sm break-words whitespace-pre-wrap">{text}</p>
      ) : (
        <p className="helper">Not recorded.</p>
      )}
    </div>
  );
}
export function ConfirmDelete({
  open,
  title,
  description,
  busy,
  close,
  confirm,
}: {
  open: boolean;
  title: string;
  description: string;
  busy: boolean;
  close: () => void;
  confirm: () => Promise<void>;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) close();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => void confirm()} disabled={busy}>
            {busy ? "Deleting…" : "Delete permanently"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
