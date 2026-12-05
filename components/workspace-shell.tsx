"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import {
  CalendarDays,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  PanelTop,
  Settings,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Dashboard, LoadingPanel, PageHeading } from "./dashboard";
import { Brand } from "./login";
import { useRecords } from "./use-records";
import { RecordList, RequestError } from "./record-lists";
import { ConfirmDelete, CustomerProfile, EnquiryProfile } from "./record-details";
import { CustomerForm, EnquiryForm } from "./record-forms";
import { uploadPhotos } from "./photo-controls";
import { VisitCalendar } from "./visit-calendar";
import { api, errorText, write } from "@/lib/client";
import {
  emptyFilters,
  initials,
  type Customer,
  type Enquiry,
  type Filters,
  type Status,
} from "@/lib/records";

const sections = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Customers", icon: UsersRound },
  { name: "Enquiries", icon: ClipboardList },
  { name: "Settings", icon: Settings },
] as const;
type Section = (typeof sections)[number]["name"];
type Modal =
  | { type: "customer-form"; record?: Customer }
  | { type: "customer"; record: Customer }
  | { type: "enquiry-form"; record?: Enquiry; preselected?: Customer }
  | { type: "enquiry"; record: Enquiry };
type Profile = { admin: { name: string; email: string; phone: string }; photosEnabled: boolean };
function SettingsPanel({
  profile,
  error,
  retry,
}: {
  profile?: Profile;
  error?: unknown;
  retry: () => void;
}) {
  return (
    <>
      <PageHeading
        section="Workspace"
        title="Settings"
        subtitle="Manage your administrator profile and workspace integrations."
      />
      {error ? (
        <RequestError error={error} retry={retry} />
      ) : !profile ? (
        <LoadingPanel />
      ) : (
        <div className="dash-panels">
          <section className="panel">
            <header className="panel-header">
              <div>
                <h2>Administrator profile</h2>
                <p>Only the registered business owner can sign in.</p>
              </div>
              <ShieldCheck size={20} className="text-primary" aria-hidden="true" />
            </header>
            <dl className="field-grid border-t p-4">
              <div>
                <dt className="helper">Name</dt>
                <dd className="font-medium">{profile?.admin.name ?? "Administrator"}</dd>
              </div>
              <div>
                <dt className="helper">Role</dt>
                <dd>Administrator</dd>
              </div>
              {profile && (
                <>
                  <div>
                    <dt className="helper">Email</dt>
                    <dd className="break-words">{profile.admin.email}</dd>
                  </div>
                  <div>
                    <dt className="helper">Phone</dt>
                    <dd>{profile.admin.phone}</dd>
                  </div>
                </>
              )}
            </dl>
          </section>
          <section className="panel">
            <header className="panel-header">
              <div>
                <h2>Workspace configuration</h2>
                <p>Storage, attachments and scheduling.</p>
              </div>
            </header>
            <dl className="grid gap-2 border-t p-4">
              <div className="flex justify-between gap-2">
                <dt>Workspace</dt>
                <dd className="helper">MongoDB Atlas</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Private photos</dt>
                <dd className="helper">
                  {profile?.photosEnabled ? "Cloudinary enabled" : "Not configured"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Business timezone</dt>
                <dd className="helper">India (IST)</dd>
              </div>
            </dl>
          </section>
        </div>
      )}
    </>
  );
}
export function WorkspaceShell({ photosEnabled }: { photosEnabled: boolean }) {
  const [section, setSection] = useState<Section>("Dashboard");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [modal, setModal] = useState<Modal | null>(null);
  const [remove, setRemove] = useState<{
    kind: "customers" | "enquiries";
    id: string;
    name: string;
  } | null>(null);
  const [removing, setRemoving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [saving, setSaving] = useState(false);
  const records = useRecords(section === "Dashboard");
  const profile = useSWR<Profile>("/api/settings", api, { shouldRetryOnError: false });
  const admin = profile.data?.admin.name ?? "Administrator";
  function navigate(next: Section, partial: Partial<Filters> = {}) {
    setSection(next);
    setFilters({ ...emptyFilters, ...partial });
    setModal(null);
  }
  const goEnquiries = (status?: Status, upcoming?: boolean) =>
    navigate("Enquiries", { status: status ?? "", upcoming });
  const openEnquiry = (record: Enquiry) => setModal({ type: "enquiry", record });
  const openCustomer = (record: Customer) => setModal({ type: "customer", record });
  const close = () => setModal(null);
  async function changeStatus(record: Enquiry, status: Status) {
    try {
      const updated = await records.changeStatus(record, status);
      setModal((current) =>
        current?.type === "enquiry" && current.record._id === updated._id
          ? { type: "enquiry", record: updated }
          : current,
      );
      toast.success(`Status updated to ${status.toLowerCase()}.`);
      return updated;
    } catch (error) {
      toast.error(errorText(error));
      throw error;
    }
  }
  async function confirmDelete() {
    if (!remove) return;
    setRemoving(true);
    try {
      await records.remove(remove.kind, remove.id);
      setRemove(null);
      close();
      toast.success(remove.kind === "customers" ? "Customer deleted." : "Enquiry deleted.");
      if (filters.page > 1) setFilters({ ...filters, page: 1 });
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setRemoving(false);
    }
  }
  async function logout() {
    setLoggingOut(true);
    try {
      await write("/api/auth/logout", "POST");
      window.location.replace("/login");
    } catch (error) {
      toast.error(errorText(error));
      setLoggingOut(false);
    }
  }
  const navItems = sections.flatMap(({ name, icon: Icon }) => {
    const item = (
      <button
        key={name}
        className="nav-item"
        aria-current={name === section ? "page" : undefined}
        onClick={() => navigate(name)}
      >
        <Icon size={16} aria-hidden="true" />
        <span>{name}</span>
      </button>
    );
    return name === "Settings"
      ? [
          <button
            key="Calendar"
            className="nav-item"
            aria-haspopup="dialog"
            aria-expanded={calendarOpen}
            onClick={() => setCalendarOpen(true)}
          >
            <CalendarDays size={16} aria-hidden="true" />
            <span>Calendar</span>
          </button>,
          item,
        ]
      : [item];
  });
  const modalLabel =
    modal?.type === "customer-form"
      ? [modal.record ? "Edit customer" : "Add customer", "Save contact and location details."]
      : modal?.type === "enquiry-form"
        ? [
            modal.record ? "Edit enquiry" : "New enquiry",
            "Capture the details you need to follow up.",
          ]
        : modal?.type === "customer"
          ? [modal.record.name, "Customer profile"]
          : modal?.type === "enquiry"
            ? [modal.record.title, "Enquiry details"]
            : ["", ""];
  return (
    <div className="workspace" data-ready="true">
      <aside className="side" aria-label="Sidebar">
        <button className="brand" onClick={() => navigate("Dashboard")}>
          <Brand />
        </button>
        <p className="nav-heading">Workspace</p>
        <nav aria-label="Main navigation">{navItems}</nav>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => void logout()} disabled={loggingOut}>
            <LogOut size={16} aria-hidden="true" />
            {loggingOut ? "Signing out…" : "Logout"}
          </button>
          <div className="sidebar-profile">
            <span className="avatar" aria-hidden="true">
              {initials(admin)}
            </span>
            <div className="min-w-0">
              <strong className="block truncate text-xs font-semibold">{admin}</strong>
              <small className="text-muted-foreground block text-[10px]">Business owner</small>
            </div>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="topbar">
          <div className="crumb">
            <PanelTop size={15} aria-hidden="true" />
            <span>Workspace</span>
            <ChevronRight size={13} aria-hidden="true" />
            <strong>{section}</strong>
          </div>
          <div className="actions">
            <span className="helper flex items-center gap-1">
              <LockKeyhole size={12} aria-hidden="true" />
              Private
            </span>
            <Button
              className="mobile-action"
              size="icon-sm"
              variant="ghost"
              aria-label={loggingOut ? "Signing out…" : "Logout"}
              onClick={() => void logout()}
              disabled={loggingOut}
            >
              <LogOut aria-hidden="true" />
            </Button>
          </div>
        </header>
        <nav className="mobile-nav" aria-label="Mobile navigation">
          {navItems}
        </nav>
        <main className="content">
          {section === "Dashboard" && (
            <>
              <Dashboard
                data={records.dashboard}
                newCustomer={() => setModal({ type: "customer-form" })}
                newEnquiry={() => setModal({ type: "enquiry-form" })}
                goCustomers={() => navigate("Customers")}
                goEnquiries={goEnquiries}
                open={openEnquiry}
              />
              {records.dashboardError && (
                <div className="mt-3">
                  <RequestError
                    error={records.dashboardError}
                    retry={() => void records.retryDashboard()}
                  />
                </div>
              )}
            </>
          )}
          {(section === "Customers" || section === "Enquiries") && (
            <RecordList
              key={section}
              kind={section === "Customers" ? "customers" : "enquiries"}
              filters={filters}
              setFilters={setFilters}
              locations={records.locations}
              newRecord={() =>
                setModal({ type: section === "Customers" ? "customer-form" : "enquiry-form" })
              }
              openCustomer={openCustomer}
              openEnquiry={openEnquiry}
              change={changeStatus}
            />
          )}
          {section === "Settings" && (
            <SettingsPanel
              profile={profile.data}
              error={profile.error}
              retry={() => void profile.mutate()}
            />
          )}
        </main>
      </div>
      <Dialog
        open={!!modal}
        onOpenChange={(value) => {
          if (!value && !saving && !removing) close();
        }}
      >
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[610px]"
          showCloseButton={!saving}
        >
          <DialogHeader className="pr-7">
            <DialogTitle className="text-xl font-bold tracking-tight break-words">
              {modalLabel[0]}
            </DialogTitle>
            <DialogDescription>{modalLabel[1]}</DialogDescription>
          </DialogHeader>
          {modal?.type === "customer-form" && (
            <CustomerForm
              key={modal.record?._id ?? "new-customer"}
              record={modal.record}
              locations={records.locations}
              close={close}
              save={async (input) => {
                setSaving(true);
                try {
                  const customer = await records.saveCustomer(input, modal.record);
                  toast.success(modal.record ? "Customer updated." : "Customer added.");
                  openCustomer(customer);
                } finally {
                  setSaving(false);
                }
              }}
            />
          )}
          {modal?.type === "enquiry-form" && (
            <EnquiryForm
              key={modal.record?._id ?? "new-enquiry"}
              record={modal.record}
              preselected={modal.preselected}
              locations={records.locations}
              photos={photosEnabled}
              close={close}
              save={async (input, drafts, progress) => {
                setSaving(true);
                try {
                  let record = await records.saveEnquiry(input, modal.record);
                  if (drafts.length) {
                    const result = await uploadPhotos(record, drafts, progress);
                    record = result.record;
                    if (result.failed.length)
                      toast.warning("Enquiry saved. Re-select any failed photos from its details.");
                    records.invalidate();
                  }
                  toast.success(modal.record ? "Enquiry updated." : "Enquiry created.");
                  openEnquiry(record);
                } finally {
                  setSaving(false);
                }
              }}
            />
          )}
          {modal?.type === "customer" && (
            <CustomerProfile
              key={modal.record._id}
              record={modal.record}
              open={openEnquiry}
              add={() => setModal({ type: "enquiry-form", preselected: modal.record })}
              edit={() => setModal({ type: "customer-form", record: modal.record })}
              remove={() =>
                setRemove({ kind: "customers", id: modal.record._id, name: modal.record.name })
              }
            />
          )}
          {modal?.type === "enquiry" && (
            <EnquiryProfile
              key={modal.record._id}
              record={modal.record}
              photosEnabled={photosEnabled}
              change={changeStatus}
              edit={() => setModal({ type: "enquiry-form", record: modal.record })}
              openCustomer={() => openCustomer(modal.record.customer)}
              remove={() =>
                setRemove({ kind: "enquiries", id: modal.record._id, name: modal.record.title })
              }
              onUpdate={(updated) => {
                openEnquiry(updated);
                records.invalidate();
              }}
              onPhotos={(updated) => {
                openEnquiry(updated);
                records.invalidate();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDelete
        open={!!remove}
        title={remove?.kind === "customers" ? "Delete this customer?" : "Delete this enquiry?"}
        description={
          remove ? `“${remove.name}” will be removed. This action cannot be undone.` : ""
        }
        busy={removing}
        close={() => setRemove(null)}
        confirm={confirmDelete}
      />
      <VisitCalendar open={calendarOpen} onOpenChange={setCalendarOpen} openEnquiry={openEnquiry} />
    </div>
  );
}
