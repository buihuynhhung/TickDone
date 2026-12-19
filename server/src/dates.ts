export type Priority = "none" | "low" | "medium" | "high";
export type Bucket = "today" | "tomorrow" | "next7" | "later" | "nodate";

export type Schedule = {
  startAt: string | null;
  endAt: string | null;
  allDay: boolean;
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function formatDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function nowStamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${formatDay(d)}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Local time down to the millisecond, for trash stamps that must tell apart
 * deletions made within the same minute. Sorts after a plain nowStamp() of the
 * same minute, so older rows and newer rows still order correctly.
 */
export function trashStamp(d = new Date()): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${nowStamp(d)}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

export function parseStamp(s: string): Date {
  const [date, time] = s.split("T");
  const [y, m, d] = date.split("-").map(Number);
  if (!time) return new Date(y, m - 1, d, 0, 0, 0, 0);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0);
}

const STAMP_SHAPE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;

/**
 * True only for stamps that round-trip: the shape matches and the calendar
 * fields survive Date normalisation, so "2026-13-45" and "2026-02-30" fail.
 */
export function isStamp(value: unknown): value is string {
  if (typeof value !== "string" || !STAMP_SHAPE.test(value)) return false;
  const date = parseStamp(value);
  if (Number.isNaN(date.getTime())) return false;
  if (formatDay(date) !== value.slice(0, 10)) return false;
  if (value.includes("T")) {
    const clock = value.slice(11);
    const actual = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    if (clock !== actual) return false;
  }
  return true;
}

export function startOfWeek(d: Date): Date {
  const x = startOfDay(d);
  const day = x.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(x, diff);
}

export function interval(task: Schedule): { start: Date; end: Date } | null {
  if (!task.startAt && !task.endAt) return null;
  const start = parseStamp(task.startAt || task.endAt!);
  let end = parseStamp(task.endAt || task.startAt!);
  if (task.allDay) {
    end = startOfDay(end);
    end.setHours(23, 59, 59, 999);
  }
  if (end < start) {
    if (task.allDay) {
      const fixed = startOfDay(start);
      fixed.setHours(23, 59, 59, 999);
      return { start, end: fixed };
    }
    return { start, end: start };
  }
  return { start, end };
}

export function overlapsDay(task: Schedule, day: Date): boolean {
  const iv = interval(task);
  if (!iv) return false;
  const a = startOfDay(day);
  const b = addDays(a, 1);
  return iv.start < b && iv.end >= a;
}

export function isOverdue(task: Schedule, now: Date): boolean {
  const iv = interval(task);
  if (!iv) return false;
  return iv.end < startOfDay(now);
}

export function primaryBucket(task: Schedule, now: Date): Bucket {
  const iv = interval(task);
  if (!iv) return "nodate";
  const today = startOfDay(now);
  if (iv.end < today || overlapsDay(task, today)) return "today";
  const tomorrow = addDays(today, 1);
  if (overlapsDay(task, tomorrow)) return "tomorrow";
  const day2 = addDays(today, 2);
  const day8 = addDays(today, 8);
  if (iv.start < day8 && iv.end >= day2) return "next7";
  return "later";
}

export function inNext7(task: Schedule, now: Date): boolean {
  const today = startOfDay(now);
  // Tomorrow through day+7. The smart list includes tomorrow even though the
  // kanban keeps a separate Tomorrow column; a seven-day list that skips
  // tomorrow is the wrong seven days.
  for (let i = 1; i <= 7; i++) {
    if (overlapsDay(task, addDays(today, i))) return true;
  }
  return false;
}

export function groupTitle(key: Bucket, now: Date): string {
  if (key === "today") return `${WEEKDAYS[now.getDay()]}, Today`;
  if (key === "tomorrow") return `${WEEKDAYS[addDays(startOfDay(now), 1).getDay()]}, Tomorrow`;
  if (key === "next7") return "Next 7 Days";
  if (key === "later") return "Later";
  return "No Date";
}

export function weekdayOf(day: string): string {
  return WEEKDAYS[parseStamp(day).getDay()];
}

export function shiftStamp(stamp: string | null, days: number): string | null {
  if (!stamp) return null;
  const next = addDays(parseStamp(stamp), days);
  return stamp.includes("T") ? nowStamp(next) : formatDay(next);
}

export function offsetStamp(stamp: string, minutes: number): string {
  const date = parseStamp(stamp);
  date.setMinutes(date.getMinutes() + minutes);
  return nowStamp(date);
}

export function selfTest(): void {
  const now = new Date(2026, 9, 29, 15, 0, 0);
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(msg);
  };
  const allDay = (day: string): Schedule => ({ startAt: day, endAt: day, allDay: true });
  assert(primaryBucket(allDay("2026-10-29"), now) === "today", "today all-day");
  assert(primaryBucket(allDay("2026-10-28"), now) === "today", "overdue lands in today");
  assert(isOverdue(allDay("2026-10-28"), now), "overdue flag");
  assert(!isOverdue(allDay("2026-10-29"), now), "today is not overdue");
  const tomorrowTimed: Schedule = { startAt: "2026-10-30T09:00", endAt: "2026-10-30T10:00", allDay: false };
  assert(primaryBucket(tomorrowTimed, now) === "tomorrow", "tomorrow timed");
  assert(primaryBucket(allDay("2026-11-02"), now) === "next7", "Nov 2 is inside next 7");
  assert(primaryBucket(allDay("2026-11-05"), now) === "next7", "day+7 inclusive");
  assert(primaryBucket(allDay("2026-11-06"), now) === "later", "day+8 is later");
  assert(primaryBucket({ startAt: null, endAt: null, allDay: false }, now) === "nodate", "no date");
  const span: Schedule = { startAt: "2026-10-29T08:00", endAt: "2026-10-30T09:00", allDay: false };
  assert(primaryBucket(span, now) === "today", "span primary is today");
  assert(overlapsDay(span, new Date(2026, 9, 30)), "span hits tomorrow");
  assert(inNext7(allDay("2026-10-30"), now), "tomorrow is inside next7");
  assert(inNext7(allDay("2026-11-05"), now), "day+7 is inside next7");
  assert(!inNext7(allDay("2026-10-29"), now), "today is not counted in next7");
  assert(!inNext7(allDay("2026-11-06"), now), "day+8 is outside next7");
  assert(formatDay(startOfWeek(now)) === "2026-10-26", "week starts Monday Oct 26");
  assert(formatDay(parseStamp("2026-10-29")) === "2026-10-29", "parse date");
  assert(isStamp("2026-10-29"), "plain day is a stamp");
  assert(isStamp("2026-10-29T08:30"), "day plus clock is a stamp");
  assert(!isStamp("2026-13-45"), "month 13 is rejected");
  assert(!isStamp("2026-02-30"), "February 30 is rejected");
  assert(!isStamp("2026-10-29T24:00"), "24:00 is rejected");
  assert(!isStamp("2026-10-29T09:60"), "minute 60 is rejected");
  assert(!isStamp("not-a-date"), "free text is rejected");
  assert(!isStamp(12345), "a number is rejected");
  const timed = parseStamp("2026-10-29T08:30");
  assert(timed.getHours() === 8 && timed.getMinutes() === 30, "parse time is local");
  assert(shiftStamp("2026-10-31", 1) === "2026-11-01", "all-day crosses month");
  assert(shiftStamp("2026-10-29T08:30", 7) === "2026-11-05T08:30", "weekly keeps clock time");
  assert(shiftStamp("2026-10-29T22:00", 1) === "2026-10-30T22:00", "span start shifts one day");
  assert(shiftStamp("2026-10-30T09:15", 1) === "2026-10-31T09:15", "span end shifts one day");
  assert(offsetStamp("2026-10-29T08:30", -15) === "2026-10-29T08:15", "reminder offsets the clock back");
  assert(offsetStamp("2026-10-29", 0) === "2026-10-29T00:00", "an all-day reminder starts at midnight");
}
