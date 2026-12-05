"use client";

import { useDeferredValue, useState } from "react";
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Columns3,
  Filter,
  List,
  MapPin,
  Plus,
  Search,
  UserRoundPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContactActions } from "./contact-actions";
import { Blank, LoadingPanel, PageHeading, StatusBadge } from "./dashboard";
import { useList } from "./use-records";
import {
  initials,
  fullDate,
  shortDate,
  statuses,
  money,
  type Customer,
  type Enquiry,
  type Filters,
  type Location,
  type PageResult,
  type Status,
} from "@/lib/records";
import { errorText } from "@/lib/client";

export function RequestError({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="panel flex flex-wrap items-center justify-between gap-2 p-4" role="alert">
      <p>{errorText(error)}</p>
      {retry && (
        <Button variant="outline" size="sm" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}
export function Pagination({
  data,
  setPage,
}: {
  data: PageResult<unknown>;
  setPage: (page: number) => void;
}) {
  if (data.pages === 1 && data.page === 1) return null;
  return (
    <footer className="panel-footer flex items-center justify-between gap-3">
      <span className="helper">
        Page {data.page} of {data.pages} · {data.total} results
      </span>
      <div className="actions">
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => setPage(data.page - 1)}
          disabled={data.page === 1}
          aria-label="Previous page"
        >
          <ArrowLeft />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => setPage(data.page + 1)}
          disabled={data.page >= data.pages}
          aria-label="Next page"
        >
          <ArrowRight />
        </Button>
      </div>
    </footer>
  );
}
function FilterBar({
  kind,
  filters,
  setFilters,
  locations,
}: {
  kind: "customers" | "enquiries";
  filters: Filters;
  setFilters: (f: Filters) => void;
  locations: Location[];
}) {
  const [showDates, setShowDates] = useState(Boolean(filters.from || filters.to));
  function set(part: Partial<Filters>) {
    setFilters({ ...filters, ...part, page: 1 });
  }
  const distinct = (values: string[]) =>
    [...new Map(values.map((v) => [v.toLowerCase(), v])).values()].sort((a, b) =>
      a.localeCompare(b),
    );
  const districts = distinct(locations.map((l) => l.district));
  const areas = distinct(
    locations
      .filter(
        (l) => !filters.district || l.district.toLowerCase() === filters.district.toLowerCase(),
      )
      .map((l) => l.area),
  );
  return (
    <div className="toolbar">
      <label className="control search-control">
        <Search size={15} aria-hidden="true" />
        <input
          aria-label={`Search ${kind}`}
          placeholder={`Search ${kind}…`}
          type="search"
          value={filters.q}
          onChange={(e) => set({ q: e.target.value })}
          maxLength={100}
        />
      </label>
      <input
        className="control w-28"
        aria-label="Filter by district"
        placeholder="District"
        list="district-filter"
        maxLength={80}
        value={filters.district}
        onChange={(e) => set({ district: e.target.value, area: "" })}
      />
      <datalist id="district-filter">
        {districts.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
      <input
        className="control w-27"
        aria-label="Filter by area"
        placeholder="Area / locality"
        list="area-filter"
        maxLength={80}
        value={filters.area}
        onChange={(e) => set({ area: e.target.value })}
      />
      <datalist id="area-filter">
        {areas.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
      <select
        className="control"
        aria-label={
          kind === "customers" ? "Filter by associated enquiry status" : "Filter by status"
        }
        value={filters.status}
        onChange={(e) => set({ status: e.target.value })}
      >
        <option value="">{kind === "customers" ? "Enquiry status" : "All statuses"}</option>
        {statuses.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <label className="control flex items-center gap-1">
        <ArrowDownUp size={13} aria-hidden="true" />
        <select
          className="outline-0 focus-visible:outline-2"
          aria-label="Sort records"
          value={filters.sort}
          onChange={(e) => set({ sort: e.target.value })}
        >
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
          <option value="name">{kind === "enquiries" ? "Title A–Z" : "Name A–Z"}</option>
        </select>
      </label>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setShowDates(!showDates)}
        aria-expanded={showDates}
      >
        <Filter data-icon="inline-start" />
        Dates
      </Button>
      {(showDates || filters.upcoming) && (
        <div className="flex basis-full flex-wrap items-center gap-2">
          {showDates && (
            <>
              <span className="helper">Created:</span>
              <input
                className="control"
                type="date"
                aria-label="Created from"
                max={filters.to || undefined}
                value={filters.from}
                onChange={(e) => set({ from: e.target.value })}
              />
              <input
                className="control"
                type="date"
                aria-label="Created to"
                min={filters.from || undefined}
                value={filters.to}
                onChange={(e) => set({ to: e.target.value })}
              />
            </>
          )}
          {filters.upcoming && (
            <Button variant="secondary" size="sm" onClick={() => set({ upcoming: undefined })}>
              <CalendarDays data-icon="inline-start" />
              Upcoming only · Clear
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
export function EnquiryTable({
  enquiries,
  open,
  compact = false,
}: {
  enquiries: Enquiry[];
  open: (record: Enquiry) => void;
  compact?: boolean;
}) {
  if (!enquiries.length)
    return <Blank title="No enquiries found" text="Add an enquiry or try different filters." />;
  return (
    <div className="data-scroll">
      <table className="data-table" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              Enquiry
            </th>
            <th scope="col" role="columnheader">
              Contact
            </th>
            <th scope="col" role="columnheader">
              Status
            </th>
            {!compact && (
              <th scope="col" role="columnheader">
                Location
              </th>
            )}
            <th scope="col" role="columnheader">
              Due date
            </th>
            {!compact && (
              <th scope="col" role="columnheader">
                Agreed amount
              </th>
            )}
            <th scope="col" role="columnheader">
              <span className="sr-only">Open record</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {enquiries.map((e) => (
            <tr key={e._id} role="row">
              <td role="cell" data-label="Enquiry" className="record-primary">
                <button className="row-title" onClick={() => open(e)}>
                  {e.title}
                </button>
                {!compact && <span className="row-secondary">{e.customer.name}</span>}
              </td>
              <td role="cell" data-label="Contact">
                <ContactActions person={e.customer} />
              </td>
              <td role="cell" data-label="Status">
                <StatusBadge status={e.status} />
              </td>
              {!compact && (
                <td role="cell" data-label="Location">
                  {e.customer.area}
                  <span className="row-secondary">{e.customer.district}</span>
                </td>
              )}
              <td role="cell" data-label="Due date">
                {e.dueDate ? shortDate(e.dueDate) : "—"}
              </td>
              {!compact && (
                <td role="cell" data-label="Agreed amount">
                  {e.amount != null ? money(e.amount) : "—"}
                </td>
              )}
              <td role="cell" className="record-open">
                <button
                  className="icon-only"
                  aria-label={`Open ${e.title}`}
                  onClick={() => open(e)}
                >
                  <ChevronRight size={15} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function CustomerTable({
  customers,
  open,
}: {
  customers: Customer[];
  open: (customer: Customer) => void;
}) {
  if (!customers.length)
    return <Blank title="No customers found" text="Add a customer or try different filters." />;
  return (
    <div className="data-scroll">
      <table className="data-table" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              Customer
            </th>
            <th scope="col" role="columnheader">
              Phone
            </th>
            <th scope="col" role="columnheader">
              District
            </th>
            <th scope="col" role="columnheader">
              Area / locality
            </th>
            <th scope="col" role="columnheader">
              Added on
            </th>
            <th scope="col" role="columnheader">
              <span className="sr-only">Open profile</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {customers.map((c) => (
            <tr key={c._id} role="row">
              <td role="cell" data-label="Customer" className="record-primary">
                <div className="flex items-center gap-2">
                  <span className="avatar" aria-hidden="true">
                    {initials(c.name)}
                  </span>
                  <div className="min-w-0">
                    <button className="row-title" onClick={() => open(c)}>
                      {c.name}
                    </button>
                    {c.email && <span className="row-secondary">{c.email}</span>}
                  </div>
                </div>
              </td>
              <td role="cell" data-label="Phone">
                <div className="record-phone flex items-center gap-2">
                  {c.phone}
                  <ContactActions person={c} />
                </div>
              </td>
              <td role="cell" data-label="District">
                {c.district}
              </td>
              <td role="cell" data-label="Area / locality">
                {c.area}
              </td>
              <td role="cell" data-label="Added on">
                {fullDate(c.createdAt)}
              </td>
              <td role="cell" className="record-open">
                <button className="icon-only" aria-label={`Open ${c.name}`} onClick={() => open(c)}>
                  <ChevronRight size={15} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Board({
  filters,
  open,
  change,
}: {
  filters: Filters;
  open: (e: Enquiry) => void;
  change: (e: Enquiry, status: Status) => Promise<Enquiry>;
}) {
  return (
    <div className="kanban" aria-label="Enquiry board">
      {statuses
        .filter((s) => !filters.status || s === filters.status)
        .map((s) => (
          <Lane key={s} status={s} filters={filters} open={open} change={change} />
        ))}
    </div>
  );
}
function Lane({
  status,
  filters,
  open,
  change,
}: {
  status: Status;
  filters: Filters;
  open: (e: Enquiry) => void;
  change: (e: Enquiry, status: Status) => Promise<Enquiry>;
}) {
  const [page, setPage] = useState(1);
  const { data, error, retry } = useList<Enquiry>("enquiries", { ...filters, status, page }, 8);
  return (
    <section className="lane">
      <header className="flex items-center justify-between gap-1">
        <h2>
          <StatusBadge status={status} />
        </h2>
        <span className="helper">{data?.total ?? "–"}</span>
      </header>
      {error ? (
        <RequestError error={error} retry={() => void retry()} />
      ) : !data ? (
        <LoadingPanel />
      ) : (
        <>
          {data.items.length ? (
            data.items.map((e) => (
              <article className="ticket" key={e._id}>
                <button className="row-title break-words" onClick={() => open(e)}>
                  {e.title}
                </button>
                <span className="helper flex items-center gap-1">
                  <MapPin size={12} aria-hidden="true" />
                  {e.customer.area}
                </span>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="helper break-words">{e.customer.name}</span>
                  <ContactActions person={e.customer} />
                </div>
                <QuickStatus record={e} change={change} />
              </article>
            ))
          ) : (
            <p className="helper p-2">No enquiries</p>
          )}
          {data.pages > 1 || page > 1 ? (
            <div className="mt-3 flex items-center justify-between gap-1">
              <button
                className="icon-only"
                aria-label={`Previous ${status} page`}
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                <ArrowLeft size={14} />
              </button>
              <span className="helper">
                {page} / {data.pages}
              </span>
              <button
                className="icon-only"
                aria-label={`Next ${status} page`}
                disabled={page >= data.pages}
                onClick={() => setPage(page + 1)}
              >
                <ArrowRight size={14} />
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
export function QuickStatus({
  record,
  change,
}: {
  record: Enquiry;
  change: (e: Enquiry, status: Status) => Promise<Enquiry>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <select
      className="control"
      aria-label={`Update status for ${record.title}`}
      value={record.status}
      disabled={busy}
      onChange={async (e) => {
        const value = e.target.value as Status;
        setBusy(true);
        try {
          await change(record, value);
        } catch {
        } finally {
          setBusy(false);
        }
      }}
    >
      {statuses.map((s) => (
        <option key={s}>{s}</option>
      ))}
    </select>
  );
}
export function RecordList({
  kind,
  filters,
  setFilters,
  locations,
  newRecord,
  openCustomer,
  openEnquiry,
  change,
}: {
  kind: "customers" | "enquiries";
  filters: Filters;
  setFilters: (f: Filters) => void;
  locations: Location[];
  newRecord: () => void;
  openCustomer: (c: Customer) => void;
  openEnquiry: (e: Enquiry) => void;
  change: (e: Enquiry, status: Status) => Promise<Enquiry>;
}) {
  const [view, setView] = useState<"list" | "board">("list");
  const deferred = useDeferredValue(filters);
  const customerView = kind === "customers";
  const isBoard = !customerView && view === "board";
  const Icon = customerView ? UserRoundPlus : Plus;
  return (
    <>
      <PageHeading
        section="Workspace"
        title={customerView ? "Customers" : "Enquiries"}
        subtitle={
          customerView
            ? "Manage customer profiles and find work by location."
            : "Track every enquiry from first conversation to completion."
        }
      >
        <Button onClick={newRecord}>
          <Icon data-icon="inline-start" />
          {customerView ? "Add customer" : "New enquiry"}
        </Button>
      </PageHeading>
      <div className="panel mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
          <strong className="text-sm">
            {filters.upcoming
              ? "Upcoming work"
              : customerView
                ? "Customer directory"
                : "Enquiry pipeline"}
          </strong>
          {!customerView && (
            <div className="actions" aria-label="Enquiry view">
              <Button
                variant={view === "list" ? "secondary" : "ghost"}
                size="sm"
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
              >
                <List data-icon="inline-start" />
                List
              </Button>
              <Button
                variant={view === "board" ? "secondary" : "ghost"}
                size="sm"
                aria-pressed={view === "board"}
                onClick={() => setView("board")}
              >
                <Columns3 data-icon="inline-start" />
                Kanban
              </Button>
            </div>
          )}
        </div>
        <FilterBar kind={kind} filters={filters} setFilters={setFilters} locations={locations} />
        {!isBoard &&
          (customerView ? (
            <DataList
              kind="customers"
              filters={deferred}
              open={openCustomer}
              setPage={(page) => setFilters({ ...filters, page })}
            />
          ) : (
            <DataList
              kind="enquiries"
              filters={deferred}
              open={openEnquiry}
              setPage={(page) => setFilters({ ...filters, page })}
            />
          ))}
      </div>
      {isBoard && (
        <Board
          key={JSON.stringify(deferred)}
          filters={deferred}
          open={openEnquiry}
          change={change}
        />
      )}
    </>
  );
}
function DataList<T extends Enquiry | Customer>({
  kind,
  filters,
  open,
  setPage,
}: {
  kind: "customers" | "enquiries";
  filters: Filters;
  open: (item: T) => void;
  setPage: (n: number) => void;
}) {
  const { data, error, retry } = useList<T>(kind, filters, 12);
  if (error) return <RequestError error={error} retry={() => void retry()} />;
  if (!data) return <LoadingPanel />;
  return (
    <>
      {kind === "customers" ? (
        <CustomerTable customers={data.items as Customer[]} open={open as (c: Customer) => void} />
      ) : (
        <EnquiryTable enquiries={data.items as Enquiry[]} open={open as (e: Enquiry) => void} />
      )}
      <Pagination data={data} setPage={setPage} />
    </>
  );
}
