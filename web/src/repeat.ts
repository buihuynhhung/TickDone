import { dayStamp, parseStamp } from "./format";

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

const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const ORDINALS: Ordinal[] = ["first", "second", "third", "fourth", "fifth", "last"];

function nth(day: number): string {
  const tail = day % 10;
  if (day % 100 >= 11 && day % 100 <= 13) return `${day}th`;
  if (tail === 1) return `${day}st`;
  if (tail === 2) return `${day}nd`;
  if (tail === 3) return `${day}rd`;
  return `${day}th`;
}

function anchorDate(startAt: string | null): Date {
  return startAt ? parseStamp(startAt) : new Date();
}

export function blankCustom(startAt: string | null, from?: RepeatRule | null): Extract<RepeatRule, { kind: "custom" }> {
  if (from?.kind === "custom") return { ...from, weekdays: [...from.weekdays], monthDays: [...from.monthDays], dates: [...from.dates] };
  const date = anchorDate(startAt);
  const weekday = date.getDay();
  const day = date.getDate();
  const ordinal = ORDINALS[Math.floor((day - 1) / 7)] ?? "last";
  const unit: RepeatUnit = from?.kind === "daily" ? "day" : from?.kind === "weekly" || from?.kind === "weekday" ? "week" : from?.kind === "yearly" ? "year" : "month";
  return {
    kind: "custom",
    basis: "due",
    every: 1,
    unit,
    weekdays: from?.kind === "weekday" ? [1, 2, 3, 4, 5] : [weekday],
    monthMode: "on",
    monthDays: [day],
    ordinal,
    weekday,
    workday: "first",
    skipWeekends: false,
    dates: [dayStamp(date)],
  };
}

function everyLabel(count: number, unit: string): string {
  return count === 1 ? `Every ${unit}` : `Every ${count} ${unit}s`;
}

export function repeatLabel(rule: RepeatRule | null, startAt: string | null, until: string | null, left: number | null): string {
  if (!rule) return "None";
  const date = anchorDate(startAt);
  let text = "Custom";
  if (rule.kind === "daily") text = "Daily";
  else if (rule.kind === "weekly") text = `Weekly on ${WEEK[date.getDay()]}`;
  else if (rule.kind === "monthly") text = `Monthly on the ${nth(rule.day ?? date.getDate())}`;
  else if (rule.kind === "yearly") {
    const month = (rule.month ?? date.getMonth() + 1) - 1;
    const dayNum = rule.day ?? date.getDate();
    text = `Yearly on ${new Date(2000, month, 1).toLocaleString("en", { month: "short" })} ${dayNum}`;
  }
  else if (rule.kind === "weekday") text = "Every weekday";
  else if (rule.basis === "dates") text = `On ${rule.dates.slice(0, 3).join(", ")}${rule.dates.length > 3 ? ` +${rule.dates.length - 3}` : ""}`;
  else if (rule.basis === "completion") text = `${everyLabel(rule.every, rule.unit)} after completion`;
  else if (rule.unit === "day") text = `${everyLabel(rule.every, "day")}${rule.skipWeekends ? ", skip weekends" : ""}`;
  else if (rule.unit === "week") text = `${everyLabel(rule.every, "week")} on ${rule.weekdays.map((day) => SHORT[day]).join(", ")}`;
  else if (rule.unit === "year") text = everyLabel(rule.every, "year");
  else if (rule.monthMode === "on") text = `${everyLabel(rule.every, "month")} on the ${rule.ordinal} ${WEEK[rule.weekday]}`;
  else if (rule.monthMode === "workday") text = `${everyLabel(rule.every, "month")} on the ${rule.workday} workday`;
  else text = `${everyLabel(rule.every, "month")} on ${rule.monthDays.map((day) => (day === 32 ? "last" : String(day))).join(", ")}${rule.skipWeekends ? ", skip weekends" : ""}`;
  if (until) text += `, until ${until}`;
  if (left) text += `, ${left} left`;
  return text;
}

export function repeatShort(rule: RepeatRule | null): string {
  if (!rule) return "";
  if (rule.kind === "daily") return "Daily";
  if (rule.kind === "weekly") return "Weekly";
  if (rule.kind === "monthly") return "Monthly";
  if (rule.kind === "yearly") return "Yearly";
  if (rule.kind === "weekday") return "Weekdays";
  if (rule.basis === "dates") return "Custom dates";
  if (rule.basis === "completion") return "After completion";
  return "Custom";
}
