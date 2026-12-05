"use client";

import { useDeferredValue, useId, useState, type ComponentProps, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { errorText } from "@/lib/client";
import {
  businessZone,
  emptyFilters,
  statuses,
  type Customer,
  type CustomerInput,
  type Enquiry,
  type EnquiryInput,
  type Location,
} from "@/lib/records";
import { useList } from "./use-records";
import { PhotoPicker, type Draft } from "./photo-controls";

export function InputField({
  label,
  className = "",
  ...props
}: ComponentProps<"input"> & { label: string }) {
  const id = useId();
  return (
    <Field className={className}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <input className="control" {...props} id={id} />
    </Field>
  );
}
function FieldControl({
  label,
  children,
  className = "",
}: {
  label: string;
  children: (id: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <Field className={className}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children(id)}
    </Field>
  );
}
export const blankCustomer: CustomerInput = {
  name: "",
  phone: "",
  email: "",
  district: "",
  area: "",
  address: "",
};
function CustomerFields({
  value,
  setValue,
  locations,
}: {
  value: CustomerInput;
  setValue: (value: CustomerInput) => void;
  locations: Location[];
}) {
  const id = useId();
  const field = (key: keyof CustomerInput) => ({
    value: value[key] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setValue({ ...value, [key]: e.target.value }),
  });
  const distinct = (values: string[]) =>
    [...new Map(values.map((v) => [v.toLowerCase(), v])).values()].sort((a, b) =>
      a.localeCompare(b),
    );
  return (
    <FieldGroup className="field-grid">
      <InputField
        label="Customer name"
        placeholder="Full name"
        maxLength={100}
        required
        {...field("name")}
      />
      <InputField
        label="Phone number"
        type="tel"
        placeholder="+91 98765 43210"
        maxLength={32}
        required
        {...field("phone")}
      />
      <InputField
        label="Email (optional)"
        type="email"
        maxLength={254}
        placeholder="name@example.com"
        className="col-span-full"
        {...field("email")}
      />
      <InputField
        label="District"
        maxLength={80}
        required
        placeholder="Choose or enter a district"
        list={`${id}-districts`}
        {...field("district")}
      />
      <datalist id={`${id}-districts`}>
        {distinct(locations.map((l) => l.district)).map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
      <InputField
        label="Area / locality"
        maxLength={80}
        required
        placeholder="Choose or enter an area"
        list={`${id}-areas`}
        {...field("area")}
      />
      <datalist id={`${id}-areas`}>
        {distinct(
          locations
            .filter(
              (l) => !value.district || l.district.toLowerCase() === value.district.toLowerCase(),
            )
            .map((l) => l.area),
        ).map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
      <FieldControl label="Detailed address (optional)" className="col-span-full">
        {(id) => (
          <textarea
            id={id}
            className="control"
            rows={2}
            maxLength={600}
            value={value.address ?? ""}
            onChange={(e) => setValue({ ...value, address: e.target.value })}
          />
        )}
      </FieldControl>
    </FieldGroup>
  );
}
export function CustomerForm({
  record,
  locations,
  save,
  close,
}: {
  record?: Customer;
  locations: Location[];
  save: (input: CustomerInput) => Promise<void>;
  close: () => void;
}) {
  const [value, setValue] = useState<CustomerInput>(() =>
    record
      ? {
          name: record.name,
          phone: record.phone,
          email: record.email,
          district: record.district,
          area: record.area,
          address: record.address,
        }
      : blankCustomer,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setError("");
        try {
          await save(value);
        } catch (err) {
          setError(errorText(err));
        } finally {
          setSaving(false);
        }
      }}
    >
      <fieldset disabled={saving}>
        <CustomerFields value={value} setValue={setValue} locations={locations} />
      </fieldset>
      {error && <FieldError>{error}</FieldError>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={close} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save customer"}
        </Button>
      </div>
    </form>
  );
}
const localDateTime = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat("sv-SE", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: businessZone,
      })
        .format(new Date(value))
        .replace(" ", "T")
    : "";
const asIso = (date: string) => (date ? new Date(`${date}:00+05:30`).toISOString() : null);
export function EnquiryForm({
  record,
  preselected,
  locations,
  photos,
  save,
  close,
}: {
  record?: Enquiry;
  preselected?: Customer;
  locations: Location[];
  photos: boolean;
  save: (data: EnquiryInput, drafts: Draft[], progress: (n: number) => void) => Promise<void>;
  close: () => void;
}) {
  const existing = record?.customer ?? preselected;
  const [customerId, setCustomerId] = useState(existing?._id ?? "");
  const [chosenCustomer, setChosenCustomer] = useState(existing);
  const [query, setQuery] = useState("");
  const [isNew, setIsNew] = useState(false);
  const [newCustomer, setNewCustomer] = useState(blankCustomer);
  const [rooms, setRooms] = useState(() =>
    (record?.rooms ?? []).map((r, i) => ({
      name: r.name,
      length: String(r.length),
      width: String(r.width),
      price: String(r.price ?? 0),
      key: `original-${i}`,
    })),
  );
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [progress, setProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const search = useDeferredValue(query);
  const results = useList<Customer>(
    "customers",
    { ...emptyFilters, q: search, sort: "name" },
    20,
    !isNew,
  );
  const choices = results.data?.items ?? [];
  const pinned =
    chosenCustomer && !choices.some((c) => c._id === chosenCustomer._id) ? [chosenCustomer] : [];
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const data = new FormData(e.currentTarget);
    const val = (key: string) => String(data.get(key) ?? "");
    setSaving(true);
    try {
      await save(
        {
          title: val("title"),
          status: val("status") as EnquiryInput["status"],
          ...(isNew ? { newCustomer } : { customerId }),
          rooms: rooms.map((r) => ({
            name: r.name,
            width: Number(r.width),
            length: Number(r.length),
            price: Number(r.price || 0),
          })),
          amount: val("amount") ? Number(val("amount")) : null,
          notes: val("notes"),
          conclusion: val("conclusion"),
          mapUrl: val("mapUrl"),
          dueDate: val("dueDate")
            ? asIso(
                `${val("dueDate")}T${record?.dueDate && val("dueDate") === localDateTime(record.dueDate).slice(0, 10) ? localDateTime(record.dueDate).slice(11) : "23:59"}`,
              )
            : null,
          visitDate: asIso(val("visitDate")),
        },
        drafts,
        setProgress,
      );
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }
  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <fieldset disabled={saving} className="flex flex-col gap-4">
        <FieldGroup className="field-grid">
          <InputField
            label="Enquiry title"
            name="title"
            className="col-span-full"
            defaultValue={record?.title}
            maxLength={140}
            required
            placeholder="e.g. Living room renovation"
          />
          <FieldControl label="Status">
            {(id) => (
              <select
                id={id}
                name="status"
                className="control"
                defaultValue={record?.status ?? "Pending"}
              >
                {statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            )}
          </FieldControl>
          <InputField
            label="Final agreed amount (₹)"
            name="amount"
            defaultValue={record?.amount ?? ""}
            type="number"
            min="0"
            max="1000000000"
            step="0.01"
            placeholder="0.00"
          />
        </FieldGroup>
        <FieldSet className="form-section">
          <FieldLegend className="sr-only">Customer</FieldLegend>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>Customer</strong>
            <Button
              type="button"
              aria-pressed={isNew}
              size="sm"
              variant="outline"
              onClick={() => {
                setIsNew(!isNew);
                setQuery("");
              }}
            >
              {isNew ? "Use existing customer" : "Create new customer"}
            </Button>
          </div>
          {isNew ? (
            <CustomerFields value={newCustomer} setValue={setNewCustomer} locations={locations} />
          ) : (
            <FieldGroup className="field-grid">
              <InputField
                label="Find a customer"
                placeholder="Search by name or phone"
                type="search"
                value={query}
                maxLength={100}
                onChange={(e) => setQuery(e.target.value)}
              />
              <FieldControl label="Select customer">
                {(id) => (
                  <select
                    id={id}
                    className="control"
                    required
                    value={customerId}
                    onChange={(e) => {
                      setCustomerId(e.target.value);
                      setChosenCustomer(
                        [...pinned, ...choices].find((c) => c._id === e.target.value),
                      );
                    }}
                  >
                    <option value="">
                      {results.error
                        ? "Could not load customers"
                        : !results.data
                          ? "Loading…"
                          : "Choose customer"}
                    </option>
                    {[...pinned, ...choices].map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name} · {c.area}
                      </option>
                    ))}
                  </select>
                )}
              </FieldControl>
            </FieldGroup>
          )}
        </FieldSet>
        <FieldSet className="form-section">
          <FieldLegend className="sr-only">Room measurements</FieldLegend>
          <div className="flex items-center justify-between gap-2">
            <div>
              <strong>Rooms</strong>
              <p className="helper">
                {rooms.length} {rooms.length === 1 ? "room" : "rooms"} · Measurements in feet
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={rooms.length >= 30}
              onClick={() =>
                setRooms((prev) => [
                  ...prev,
                  { key: crypto.randomUUID(), name: "", length: "", width: "", price: "0" },
                ])
              }
            >
              <Plus data-icon="inline-start" />
              Add room
            </Button>
          </div>
          {rooms.map((r, i) => {
            const change =
              (name: "name" | "length" | "width") => (e: React.ChangeEvent<HTMLInputElement>) =>
                setRooms((prev) =>
                  prev.map((room) =>
                    room.key === r.key ? { ...room, [name]: e.target.value } : room,
                  ),
                );
            return (
              <FieldGroup
                className="room-fields grid grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_auto] items-end gap-2"
                key={r.key}
              >
                <InputField
                  label={`Room ${i + 1} name`}
                  placeholder="Living room"
                  maxLength={80}
                  required
                  value={r.name}
                  onChange={change("name")}
                />
                <InputField
                  label="Length (ft)"
                  type="number"
                  min="0.01"
                  max="10000"
                  step="any"
                  required
                  value={r.length}
                  onChange={change("length")}
                />
                <InputField
                  label="Width (ft)"
                  type="number"
                  min="0.01"
                  max="10000"
                  step="any"
                  required
                  value={r.width}
                  onChange={change("width")}
                />
                <button
                  type="button"
                  className="icon-only"
                  aria-label={`Remove room ${i + 1}`}
                  onClick={() => setRooms((prev) => prev.filter((room) => room.key !== r.key))}
                >
                  <Trash2 size={15} />
                </button>
              </FieldGroup>
            );
          })}
        </FieldSet>
        <FieldGroup className="field-grid form-section">
          <InputField
            label="Due date (optional)"
            name="dueDate"
            type="date"
            defaultValue={localDateTime(record?.dueDate).slice(0, 10)}
          />
          <InputField
            label="Visit date and time (IST)"
            name="visitDate"
            type="datetime-local"
            defaultValue={localDateTime(record?.visitDate)}
          />
          <InputField
            label="Google Maps link (optional)"
            name="mapUrl"
            type="url"
            maxLength={1600}
            defaultValue={record?.mapUrl}
            className="col-span-full"
            placeholder="https://maps.app.goo.gl/…"
          />
          <FieldControl label="Conclusion of final discussion" className="col-span-full">
            {(id) => (
              <textarea
                className="control"
                id={id}
                name="conclusion"
                rows={2}
                maxLength={4000}
                defaultValue={record?.conclusion}
              />
            )}
          </FieldControl>
          <FieldControl label="Additional notes" className="col-span-full">
            {(id) => (
              <textarea
                className="control"
                id={id}
                name="notes"
                rows={2}
                maxLength={6000}
                defaultValue={record?.notes}
              />
            )}
          </FieldControl>
        </FieldGroup>
        {photos && (
          <section className="form-section flex flex-col gap-2">
            <h3 className="font-semibold">Attach photos</h3>
            <PhotoPicker
              drafts={drafts}
              setDrafts={setDrafts}
              remaining={12 - (record?.photos.length ?? 0)}
              disabled={saving}
            />
          </section>
        )}
      </fieldset>
      {saving && drafts.length > 0 && (
        <label className="flex flex-col gap-1 text-xs">
          Upload progress: {progress}%
          <progress value={progress} max={100} className="accent-primary w-full" />
        </label>
      )}
      {error && <FieldError>{error}</FieldError>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={close} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save enquiry"}
        </Button>
      </div>
    </form>
  );
}
