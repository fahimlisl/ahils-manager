import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Clock3,
  LayoutDashboard,
  Timer,
  UserRoundPlus,
  UsersRound,
  Plus,
  Calendar,
  Inbox,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ContactActions } from "./contact-actions";
import {
  datePart,
  shortDate,
  statusTone,
  timeLabel,
  type DashboardData,
  type Enquiry,
  type Status,
} from "@/lib/records";

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`status-pill tone-${statusTone[status]}`}>
      <span className="status-dot" aria-hidden="true" />
      {status}
    </span>
  );
}
export function PageHeading({
  section,
  title,
  subtitle,
  children,
}: {
  section: string;
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <div className="eyebrow">
          <span className="status-dot" aria-hidden="true" />
          {section}
        </div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      <div className="actions">{children}</div>
    </header>
  );
}
export function Blank({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty-state">
      <Inbox size={22} aria-hidden="true" />
      <strong>{title}</strong>
      {text}
    </div>
  );
}
export function LoadingPanel() {
  return (
    <div className="panel flex flex-col gap-3 p-4" aria-label="Loading" aria-busy="true">
      <Skeleton className="h-8 w-1/3" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
    </div>
  );
}

export function Dashboard({
  data,
  newCustomer,
  newEnquiry,
  goCustomers,
  goEnquiries,
  open,
}: {
  data?: DashboardData;
  newCustomer: () => void;
  newEnquiry: () => void;
  goCustomers: () => void;
  goEnquiries: (status?: Status, upcoming?: boolean) => void;
  open: (record: Enquiry) => void;
}) {
  const metrics = [
    {
      name: "Total customers",
      count: data?.customers,
      tone: "indigo",
      icon: UsersRound,
      action: goCustomers,
    },
    {
      name: "Total enquiries",
      count: data?.enquiries,
      tone: "blue",
      icon: ClipboardList,
      action: () => goEnquiries(),
    },
    {
      name: "Pending",
      count: data?.counts.Pending,
      tone: "amber",
      icon: Clock3,
      action: () => goEnquiries("Pending"),
    },
    {
      name: "In progress",
      count: data?.counts["In Progress"],
      tone: "indigo",
      icon: Timer,
      action: () => goEnquiries("In Progress"),
    },
    {
      name: "Completed",
      count: data?.counts.Completed,
      tone: "green",
      icon: CircleCheck,
      action: () => goEnquiries("Completed"),
    },
  ];
  return (
    <>
      <PageHeading
        section="Workspace overview"
        title="Dashboard"
        subtitle="Here’s what’s happening across your workspace."
      >
        <Button variant="outline" onClick={newCustomer}>
          <UserRoundPlus data-icon="inline-start" />
          Add customer
        </Button>
        <Button onClick={newEnquiry}>
          <Plus data-icon="inline-start" />
          New enquiry
        </Button>
      </PageHeading>
      <div className="metrics" aria-label="Workspace totals">
        {metrics.map(({ name, count, tone, icon: Icon, action }) => (
          <button className="metric" key={name} onClick={action}>
            <span className={`metric-icon tone-${tone}`}>
              <Icon size={16} aria-hidden="true" />
            </span>
            <span className="metric-name">{name}</span>
            <span className="metric-value">{count ?? "–"}</span>
          </button>
        ))}
      </div>
      {!data ? (
        <LoadingPanel />
      ) : (
        <div className="dash-panels">
          <section className="panel" aria-labelledby="recent-title">
            <header className="panel-header">
              <div>
                <h2 id="recent-title">Recent enquiries</h2>
                <p>The latest work added to your workspace.</p>
              </div>
              <button className="link-button" onClick={() => goEnquiries()}>
                View all <ArrowRight size={13} aria-hidden="true" />
              </button>
            </header>
            {data.recent.length ? (
              <div className="data-scroll">
                <table className="data-table" role="table">
                  <thead role="rowgroup">
                    <tr role="row">
                      <th scope="col" role="columnheader">
                        Enquiry
                      </th>
                      <th scope="col" role="columnheader">
                        Status
                      </th>
                      <th className="dash-district" scope="col" role="columnheader">
                        Location
                      </th>
                      <th className="dash-due" scope="col" role="columnheader">
                        Due date
                      </th>
                      <th scope="col" role="columnheader">
                        Contact
                      </th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {data.recent.map((row) => (
                      <tr key={row._id} role="row">
                        <td role="cell" data-label="Enquiry" className="record-primary">
                          <button className="row-title" onClick={() => open(row)}>
                            {row.title}
                          </button>
                          <span className="row-secondary">{row.customer.name}</span>
                        </td>
                        <td role="cell" data-label="Status">
                          <StatusBadge status={row.status} />
                        </td>
                        <td role="cell" data-label="Location" className="dash-district">
                          {row.customer.area}
                        </td>
                        <td
                          role="cell"
                          data-label="Due date"
                          className="dash-due text-muted-foreground"
                        >
                          {row.dueDate ? shortDate(row.dueDate) : "—"}
                        </td>
                        <td role="cell" data-label="Contact">
                          <div className="flex items-center gap-1">
                            <ContactActions person={row.customer} />
                            <button
                              className="icon-only size-6"
                              aria-label={`Open ${row.title}`}
                              onClick={() => open(row)}
                            >
                              <ChevronRight size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Blank
                title="No enquiries yet"
                text="Create your first enquiry to start tracking work."
              />
            )}
          </section>
          <section className="panel" aria-labelledby="schedule-title">
            <header className="panel-header">
              <div>
                <h2 id="schedule-title">Upcoming tasks</h2>
                <p>Visits and deadlines to keep an eye on.</p>
              </div>
              <span className="metric-icon tone-indigo mb-0">
                <CalendarDays size={16} aria-hidden="true" />
              </span>
            </header>
            {data.upcoming.length ? (
              <div className="schedule">
                {data.upcoming.map(({ enquiry, date, kind }) => (
                  <div className="schedule-item" key={`${enquiry._id}-${kind}`}>
                    <button
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      onClick={() => open(enquiry)}
                    >
                      <span className="date-tile" aria-hidden="true">
                        <small>{datePart(date, "month")}</small>
                        <b>{datePart(date, "day")}</b>
                      </span>
                      <span className="min-w-0">
                        <span className="schedule-title truncate">{enquiry.title}</span>
                        <span className="row-secondary truncate">
                          {shortDate(date)} · {kind}
                          {kind === "Visit" && ` at ${timeLabel(date)}`}
                        </span>
                      </span>
                      <ChevronRight
                        className="schedule-arrow shrink-0"
                        size={14}
                        aria-hidden="true"
                      />
                    </button>
                    <ContactActions person={enquiry.customer} />
                  </div>
                ))}
              </div>
            ) : (
              <Blank title="Nothing scheduled" text="Add a visit or due date to an enquiry." />
            )}
            <footer className="panel-footer">
              <button className="link-button" onClick={() => goEnquiries(undefined, true)}>
                <Calendar size={13} />
                View upcoming work <ArrowRight size={13} />
              </button>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
export const dashboardIcon = LayoutDashboard;
