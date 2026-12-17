import { addDays, formatDay, nowStamp, parseStamp, startOfDay, startOfWeek } from "./dates.js";

export type Ordinal = "first" | "second" | "third" | "fourth" | "fifth" | "last";
export type RepeatUnit = "day" | "week" | "month" | "year";

export type RepeatRule =
  | { kind: "daily" }
  | { kind: "weekly" }
  | { kind: "monthly"; day?: number }
  | { kind: "yearly"; month?: number; day?: number }
  | { kind: "weekday" }
  | {
      kind: "custom";
      basis: "due" | "completion" | "dates";
      every: number;
      unit: RepeatUnit;
      weekdays: number[];
      monthMode: "each" | "on" | "workday";
      monthDays: number[];
      ordinal: Ordinal;
      weekday: number;
      workday: "first" | "last";
      skipWeekends: boolean;
      dates: string[];
    };

const PRESETS = new Set(["daily", "weekly", "monthly", "yearly", "weekday"]);
const ORDINALS = new Set(["first", "second", "third", "fourth", "fifth", "last"]);
const UNITS = new Set(["day", "week", "month", "year"]);

function ints(value: unknown, min: number, max: number): number[] {
  if (!Array.isArray(value)) return [];
  const found = new Set<number>();
  for (const item of value) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= min && n <= max) found.add(n);
  }
  return [...found].sort((a, b) => a - b);
}

export function parseRepeat(value: unknown): RepeatRule | null | undefined {
  if (value == null || value === "") return null;
  if (typeof value === "string") {
    if (PRESETS.has(value)) return { kind: value } as RepeatRule;
    if (value.startsWith("{")) {
      try {
        return parseRepeat(JSON.parse(value));
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
  if (typeof value !== "object") return undefined;
  const body = value as Record<string, unknown>;
  if (body.kind !== "custom") {
    if (typeof body.kind !== "string" || !PRESETS.has(body.kind)) return undefined;
    if (body.kind === "monthly") {
      const day = Number(body.day);
      return Number.isInteger(day) && day >= 1 && day <= 31 ? { kind: "monthly", day } : { kind: "monthly" };
    }
    if (body.kind === "yearly") {
      const month = Number(body.month);
      const day = Number(body.day);
      return Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(day) && day >= 1 && day <= 31
        ? { kind: "yearly", month, day }
        : { kind: "yearly" };
    }
    return { kind: body.kind } as RepeatRule;
  }
  const every = Number(body.every);
  const unit = body.unit;
  const basis = body.basis;
  if (!Number.isInteger(every) || every < 1 || every > 999) return undefined;
  if (typeof unit !== "string" || !UNITS.has(unit)) return undefined;
  if (basis !== "due" && basis !== "completion" && basis !== "dates") return undefined;
  const weekdays = ints(body.weekdays, 0, 6);
  const monthDays = ints(body.monthDays, 1, 32);
  const ordinal = ORDINALS.has(String(body.ordinal)) ? (body.ordinal as Ordinal) : "first";
  const weekday = Number(body.weekday);
  const dates = Array.isArray(body.dates)
    ? [...new Set(body.dates.map((item) => String(item)))].filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(item)).sort()
    : [];
  if (basis === "dates" && dates.length === 0) return undefined;
  if (basis === "due" && unit === "week" && weekdays.length === 0) return undefined;
  if (basis === "due" && unit === "month" && body.monthMode === "each" && monthDays.length === 0) return undefined;
  return {
    kind: "custom",
    basis,
    every,
    unit: unit as RepeatUnit,
    weekdays,
    monthMode: body.monthMode === "on" || body.monthMode === "workday" ? body.monthMode : "each",
    monthDays,
    ordinal,
    weekday: Number.isInteger(weekday) && weekday >= 0 && weekday <= 6 ? weekday : 1,
    workday: body.workday === "last" ? "last" : "first",
    skipWeekends: Boolean(body.skipWeekends),
    dates,
  };
}

export function encodeRepeat(rule: RepeatRule | null): string | null {
  if (!rule) return null;
  if (rule.kind === "monthly") return rule.day ? JSON.stringify({ kind: "monthly", day: rule.day }) : "monthly";
  if (rule.kind === "yearly") return rule.month && rule.day ? JSON.stringify({ kind: "yearly", month: rule.month, day: rule.day }) : "yearly";
  if (rule.kind !== "custom") return rule.kind;
  return JSON.stringify(rule);
}

export function pinRepeat(rule: RepeatRule | null, startAt: string | null, refresh: boolean): RepeatRule | null {
  if (!rule) return null;
  if ((rule.kind !== "monthly" && rule.kind !== "yearly") || !startAt) return rule;
  const date = parseStamp(startAt);
  if (rule.kind === "monthly") {
    if (!refresh && rule.day) return rule;
    return { kind: "monthly", day: date.getDate() };
  }
  if (!refresh && rule.month && rule.day) return rule;
  return { kind: "yearly", month: date.getMonth() + 1, day: date.getDate() };
}

function lastDate(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function addMonthsClamp(date: Date, months: number): Date {
  const day = date.getDate();
  const next = new Date(date.getFullYear(), date.getMonth(), 1);
  next.setMonth(next.getMonth() + months);
  next.setDate(Math.min(day, lastDate(next.getFullYear(), next.getMonth())));
  return next;
}

function weekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

function nthWeekday(year: number, month: number, ordinal: Ordinal, weekday: number): Date | null {
  const last = lastDate(year, month);
  if (ordinal === "last") {
    const end = new Date(year, month, last);
    end.setDate(last - ((end.getDay() - weekday + 7) % 7));
    return end;
  }
  const index = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 }[ordinal];
  const first = new Date(year, month, 1);
  const day = 1 + ((weekday - first.getDay() + 7) % 7) + (index - 1) * 7;
  if (day > last) return null;
  return new Date(year, month, day);
}

function workday(year: number, month: number, which: "first" | "last"): Date {
  if (which === "first") {
    const date = new Date(year, month, 1);
    while (weekend(date)) date.setDate(date.getDate() + 1);
    return date;
  }
  const date = new Date(year, month, lastDate(year, month));
  while (weekend(date)) date.setDate(date.getDate() - 1);
  return date;
}

function monthDay(year: number, month: number, code: number): Date | null {
  const last = lastDate(year, month);
  const day = code === 32 ? last : code;
  if (day < 1 || day > last) return null;
  return new Date(year, month, day);
}

function afterAnchor(anchor: Date, candidate: Date): boolean {
  return startOfDay(candidate).getTime() > startOfDay(anchor).getTime();
}

function nextWeek(anchor: Date, every: number, weekdays: number[]): Date | null {
  const allowed = new Set(weekdays);
  const origin = startOfWeek(anchor);
  for (let step = 1; step <= every * 7 * 60; step++) {
    const candidate = addDays(startOfDay(anchor), step);
    if (!allowed.has(candidate.getDay())) continue;
    const weeks = Math.round((startOfWeek(candidate).getTime() - origin.getTime()) / 86400000 / 7);
    if (weeks % every === 0) return candidate;
  }
  return null;
}

function nextMonth(anchor: Date, every: number, rule: Extract<RepeatRule, { kind: "custom" }>): Date | null {
  for (let step = 0; step < 240; step += every) {
    const cursor = addMonthsClamp(new Date(anchor.getFullYear(), anchor.getMonth(), 1), step);
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    let found: Date[] = [];
    if (rule.monthMode === "on") {
      const date = nthWeekday(year, month, rule.ordinal, rule.weekday);
      if (date) found = [date];
    } else if (rule.monthMode === "workday") {
      found = [workday(year, month, rule.workday)];
    } else {
      found = rule.monthDays
        .map((code) => monthDay(year, month, code))
        .filter((date): date is Date => Boolean(date))
        .filter((date) => !rule.skipWeekends || !weekend(date));
    }
    const next = found.filter((date) => afterAnchor(anchor, date)).sort((a, b) => a.getTime() - b.getTime())[0];
    if (next) return next;
  }
  return null;
}

function onDay(year: number, month: number, day: number): Date {
  return new Date(year, month, Math.min(day, lastDate(year, month)));
}

function oneStep(rule: RepeatRule, anchor: Date, completedAt: string | null, today: Date, origin: Date): Date | null {
  const day = startOfDay(anchor);
  if (rule.kind === "daily") return addDays(day, 1);
  if (rule.kind === "weekly") return addDays(day, 7);
  if (rule.kind === "monthly") {
    const intent = rule.day ?? origin.getDate();
    const cursor = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1);
    return onDay(cursor.getFullYear(), cursor.getMonth(), intent);
  }
  if (rule.kind === "yearly") {
    const intent = rule.day ?? origin.getDate();
    const month = (rule.month ?? origin.getMonth() + 1) - 1;
    const year = anchor.getFullYear() + 1;
    return onDay(year, month, intent);
  }
  if (rule.kind === "weekday") {
    let next = addDays(day, 1);
    while (weekend(next)) next = addDays(next, 1);
    return next;
  }
  if (rule.basis === "dates") {
    const todayDay = formatDay(today);
    const next = rule.dates.find((item) => item > formatDay(day) && item >= todayDay);
    return next ? parseStamp(next) : null;
  }
  if (rule.basis === "completion") {
    const base = startOfDay(completedAt ? parseStamp(completedAt) : today);
    if (rule.unit === "day") {
      let next = addDays(base, rule.every);
      let guard = 0;
      while (rule.skipWeekends && weekend(next) && guard < 30) {
        next = addDays(next, rule.every);
        guard += 1;
      }
      return next;
    }
    if (rule.unit === "week") return addDays(base, rule.every * 7);
    if (rule.unit === "month") return addMonthsClamp(base, rule.every);
    return addMonthsClamp(base, rule.every * 12);
  }
  if (rule.unit === "day") {
    let next = addDays(day, rule.every);
    let guard = 0;
    while (rule.skipWeekends && weekend(next) && guard < 30) {
      next = addDays(next, rule.every);
      guard += 1;
    }
    return next;
  }
  if (rule.unit === "week") return nextWeek(day, rule.every, rule.weekdays);
  if (rule.unit === "month") return nextMonth(day, rule.every, rule);
  const year = anchor.getFullYear() + rule.every;
  return onDay(year, origin.getMonth(), origin.getDate());
}

function withClock(day: Date, source: string): string {
  if (!source.includes("T")) return formatDay(day);
  const clock = parseStamp(source);
  const next = new Date(day);
  next.setHours(clock.getHours(), clock.getMinutes(), 0, 0);
  return nowStamp(next);
}

export function nextStart(rule: RepeatRule, startAt: string, completedAt: string | null, until: string | null, today: Date): string | null {
  const completion = rule.kind === "custom" && rule.basis === "completion";
  let cursor = parseStamp(startAt);
  for (let i = 0; i < 800; i++) {
    const step = oneStep(rule, cursor, completedAt, today, parseStamp(startAt));
    if (!step) return null;
    const day = formatDay(step);
    if (until && day > until) return null;
    if (completion || startOfDay(step).getTime() >= startOfDay(today).getTime()) return withClock(step, startAt);
    cursor = step;
  }
  return null;
}

export function repeatSelfTest(): void {
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(msg);
  };
  const today = new Date(2026, 9, 30);
  assert(nextStart({ kind: "daily" }, "2026-10-31", null, null, today) === "2026-11-01", "daily crosses month");
  assert(nextStart({ kind: "weekly" }, "2026-11-05T10:00", null, null, today) === "2026-11-12T10:00", "weekly keeps time");
  assert(nextStart({ kind: "monthly" }, "2026-01-31", null, null, new Date(2026, 0, 31)) === "2026-02-28", "monthly clamps February");
  assert(nextStart({ kind: "monthly", day: 31 }, "2026-02-28", null, null, new Date(2026, 1, 28)) === "2026-03-31", "monthly keeps the 31st after February");
  assert(nextStart({ kind: "monthly" }, "2026-01-31", null, null, today) === "2026-10-31", "overdue monthly catches up on the 31st");
  assert(nextStart({ kind: "yearly" }, "2024-02-29", null, null, new Date(2024, 1, 29)) === "2025-02-28", "yearly clamps leap day");
  assert(nextStart({ kind: "yearly", month: 2, day: 29 }, "2025-02-28", null, null, new Date(2028, 1, 1)) === "2028-02-29", "yearly returns to leap day");
  assert(nextStart({ kind: "weekday" }, "2026-10-30", null, null, today) === "2026-11-02", "weekday skips the weekend");
  const fortnight = parseRepeat({
    kind: "custom",
    basis: "due",
    every: 2,
    unit: "week",
    weekdays: [1, 4],
    monthMode: "each",
    monthDays: [5],
    ordinal: "first",
    weekday: 4,
    workday: "first",
    skipWeekends: false,
    dates: [],
  });
  assert(fortnight?.kind === "custom", "custom parses");
  assert(nextStart(fortnight!, "2026-11-05", null, null, today) === "2026-11-16", "every 2 weeks lands on the next on-week Monday");
  const firstThursday = parseRepeat({
    kind: "custom",
    basis: "due",
    every: 1,
    unit: "month",
    weekdays: [],
    monthMode: "on",
    monthDays: [],
    ordinal: "first",
    weekday: 4,
    workday: "first",
    skipWeekends: false,
    dates: [],
  });
  assert(nextStart(firstThursday!, "2026-11-05", null, null, today) === "2026-12-03", "first Thursday of the next month");
  const lastAnd31 = parseRepeat({
    kind: "custom",
    basis: "due",
    every: 1,
    unit: "month",
    weekdays: [],
    monthMode: "each",
    monthDays: [31, 32],
    ordinal: "first",
    weekday: 1,
    workday: "first",
    skipWeekends: false,
    dates: [],
  });
  assert(nextStart(lastAnd31!, "2026-01-31", null, null, new Date(2026, 0, 31)) === "2026-02-28", "last day stands in for a missing 31st");
  const afterDone = parseRepeat({
    kind: "custom",
    basis: "completion",
    every: 2,
    unit: "day",
    weekdays: [],
    monthMode: "each",
    monthDays: [],
    ordinal: "first",
    weekday: 1,
    workday: "first",
    skipWeekends: false,
    dates: [],
  });
  assert(nextStart(afterDone!, "2026-10-01", "2026-10-30T18:00", null, today) === "2026-11-01", "completion interval starts at completion");
  const picked = parseRepeat({
    kind: "custom",
    basis: "dates",
    every: 1,
    unit: "day",
    weekdays: [],
    monthMode: "each",
    monthDays: [],
    ordinal: "first",
    weekday: 1,
    workday: "first",
    skipWeekends: false,
    dates: ["2026-11-01", "2026-11-20"],
  });
  assert(nextStart(picked!, "2026-11-01", null, null, today) === "2026-11-20", "specific dates walk forward");
  assert(nextStart(picked!, "2026-11-20", null, null, today) === null, "last specific date ends the series");
  assert(nextStart({ kind: "daily" }, "2026-11-10", null, "2026-11-10", new Date(2026, 10, 10)) === null, "end date blocks the next day");
  assert(nextStart({ kind: "daily" }, "2026-10-01", null, null, today) === "2026-10-30", "overdue daily catches up to today");
  const skip = parseRepeat({
    kind: "custom",
    basis: "due",
    every: 5,
    unit: "day",
    weekdays: [],
    monthMode: "each",
    monthDays: [],
    ordinal: "first",
    weekday: 1,
    workday: "first",
    skipWeekends: true,
    dates: [],
  });
  assert(nextStart(skip!, "2026-10-26", null, null, new Date(2026, 9, 26)) === "2026-11-05", "every 5 days skips a weekend without shifting phase");
}
