"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/lib/client";
import { businessZone, timeLabel, type Enquiry } from "@/lib/records";
import { LoadingPanel } from "./dashboard";
import { RequestError } from "./record-lists";

function dateKey(value: string | Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: businessZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
function currentMonthKey() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: businessZone,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}`;
}
function shiftMonth(month: string, amount: number) {
  const [year, monthIndex] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, monthIndex - 1 + amount, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}
function isUrgent(visitDate: string) {
  const remaining = new Date(visitDate).getTime() - Date.now();
  return remaining >= 0 && remaining <= 24 * 60 * 60 * 1000;
}

export function VisitCalendar({
  open,
  onOpenChange,
  openEnquiry,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  openEnquiry: (record: Enquiry) => void;
}) {
  const [month, setMonth] = useState(currentMonthKey);
  const [selectedDate, setSelectedDate] = useState(dateKey(new Date()));
  const { data, error, mutate } = useSWR<Enquiry[]>(
    open ? `/api/calendar?month=${month}` : null,
    api,
    { shouldRetryOnError: false },
  );
  const [year, monthNumber] = month.split("-").map(Number);
  const monthStart = new Date(Date.UTC(year, monthNumber - 1, 1));
  const days = Array.from(
    { length: 42 },
    (_, index) =>
      new Date(Date.UTC(year, monthNumber - 1, 1 + index - ((monthStart.getUTCDay() + 6) % 7))),
  );
  const visits = data ?? [];
  const visitsByDay = useMemo(() => {
    const grouped = new Map<string, Enquiry[]>();
    for (const visit of visits) {
      if (!visit.visitDate) continue;
      const key = dateKey(visit.visitDate);
      grouped.set(key, [...(grouped.get(key) ?? []), visit]);
    }
    return grouped;
  }, [visits]);
  const selectedVisits = visitsByDay.get(selectedDate) ?? [];
  const monthLabel = new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: businessZone,
  }).format(new Date(`${month}-01T12:00:00+05:30`));
  const today = dateKey(new Date());

  function moveMonth(amount: number) {
    const next = shiftMonth(month, amount);
    setMonth(next);
    setSelectedDate(`${next}-01`);
  }
  function chooseEnquiry(record: Enquiry) {
    onOpenChange(false);
    openEnquiry(record);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[760px]">
        <DialogHeader className="pr-8">
          <DialogTitle className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <CalendarDays aria-hidden="true" />
            Visit calendar
          </DialogTitle>
          <DialogDescription>
            Scheduled enquiry visits, shown in India Standard Time.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 md:grid-cols-[minmax(0,1.15fr)_minmax(250px,0.85fr)]">
          <section aria-label={`${monthLabel} calendar`}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Previous month"
                onClick={() => moveMonth(-1)}
              >
                <ChevronLeft />
              </Button>
              <h2 className="font-semibold">{monthLabel}</h2>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const next = currentMonthKey();
                    setMonth(next);
                    setSelectedDate(today);
                  }}
                >
                  Today
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Next month"
                  onClick={() => moveMonth(1)}
                >
                  <ChevronRight />
                </Button>
              </div>
            </div>
            <div className="visit-calendar-grid" aria-label={monthLabel}>
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
                <div key={day} className="visit-weekday" aria-hidden="true">
                  {day}
                </div>
              ))}
              {days.map((day) => {
                const key = dateKey(day);
                const inMonth = day.getUTCMonth() === monthNumber - 1;
                const dayVisits = visitsByDay.get(key) ?? [];
                const urgent = dayVisits.some((visit) =>
                  Boolean(visit.visitDate && isUrgent(visit.visitDate)),
                );
                const label = `${new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeZone: businessZone }).format(day)}${dayVisits.length ? `, ${dayVisits.length} ${dayVisits.length === 1 ? "visit" : "visits"}` : ""}`;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={label}
                    aria-pressed={selectedDate === key}
                    disabled={!inMonth}
                    onClick={() => setSelectedDate(key)}
                    className={`visit-day${inMonth ? "" : "visit-day-muted"}${selectedDate === key ? "visit-day-selected" : ""}${key === today ? "visit-day-today" : ""}`}
                  >
                    <span>{day.getUTCDate()}</span>
                    {dayVisits.length > 0 && (
                      <span className={`visit-day-count${urgent ? "visit-day-count-urgent" : ""}`}>
                        {dayVisits.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <p className="helper mt-3">Red pulse marks visits starting in the next 24 hours.</p>
          </section>
          <section
            className="visit-agenda"
            aria-live="polite"
            aria-label={`Visits for ${selectedDate}`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold">
                  {new Intl.DateTimeFormat("en-IN", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    timeZone: businessZone,
                  }).format(new Date(`${selectedDate}T12:00:00+05:30`))}
                </h3>
                <p className="helper">
                  {selectedVisits.length} scheduled{" "}
                  {selectedVisits.length === 1 ? "visit" : "visits"}
                </p>
              </div>
            </div>
            {error ? (
              <RequestError error={error} retry={() => void mutate()} />
            ) : !data ? (
              <LoadingPanel />
            ) : selectedVisits.length ? (
              <ul className="flex flex-col gap-2">
                {selectedVisits.map((visit) => {
                  const urgent = Boolean(visit.visitDate && isUrgent(visit.visitDate));
                  return (
                    <li key={visit._id}>
                      <button
                        type="button"
                        className={`visit-event${urgent ? "visit-event-urgent" : ""}`}
                        onClick={() => chooseEnquiry(visit)}
                      >
                        <span className="flex items-center gap-1.5">
                          <Clock3 aria-hidden="true" />
                          <time dateTime={visit.visitDate ?? undefined}>
                            {visit.visitDate ? timeLabel(visit.visitDate) : "Time not set"}
                          </time>
                          {urgent && <span className="visit-urgent-label">Soon</span>}
                        </span>
                        <strong>{visit.title}</strong>
                        <span>
                          {visit.customer.name} · {visit.customer.area}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="visit-empty">
                <CalendarDays aria-hidden="true" />
                <p>No visits scheduled for this day.</p>
              </div>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
