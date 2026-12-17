/**
 * iCalendar reader for subscribed calendars. It parses VEVENT blocks and expands
 * recurrence rules into concrete occurrences, so the calendar view can ask for
 * "everything between two dates" instead of shipping RRULEs to the browser.
 *
 * Scope is what Google Calendar's ICS export emits: DTSTART/DTEND in UTC or with
 * an IANA TZID, RRULE with DAILY/WEEKLY/MONTHLY/YEARLY, EXDATE, RDATE and
 * RECURRENCE-ID overrides. Unknown properties are ignored, never fatal.
 */

export type RawTime = {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  s: number;
  dateOnly: boolean;
  /** IANA zone id, "UTC", or null for a floating (server-local) time. */
  zone: string | null;
};

export type IcsEvent = {
  uid: string;
  title: string;
  notes: string;
  location: string;
  start: RawTime;
  end: RawTime | null;
  rrule: string | null;
  exdates: RawTime[];
  rdates: RawTime[];
  recurrenceId: RawTime | null;
  cancelled: boolean;
};

export type Occurrence = {
  uid: string;
  title: string;
  notes: string;
  location: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
};

type Prop = { name: string; params: Record<string, string>; value: string };

const DAY_MS = 86400000;
/** A single feed cannot flood the calendar: keep the newest events in range. */
const MAX_OCCURRENCES = 5000;
const MAX_PER_EVENT = 2000;
const MAX_PERIODS = 20000;

const pad2 = (n: number) => String(n).padStart(2, "0");

/* ------------------------------------------------------------------ lexing */

/** Unfolds RFC 5545 continuation lines (a leading space or tab). */
function unfold(text: string): string[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && out.length > 0) out[out.length - 1] += line.slice(1);
    else out.push(line);
  }
  return out;
}

function splitParams(head: string): string[] {
  const out: string[] = [];
  let current = "";
  let quoted = false;
  for (const ch of head) {
    if (ch === '"') {
      quoted = !quoted;
      current += ch;
    } else if (ch === ";" && !quoted) {
      out.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  out.push(current);
  return out;
}

function parseLine(line: string): Prop | null {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') quoted = !quoted;
    else if (ch === ":" && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon < 0) return null;
  const parts = splitParams(line.slice(0, colon));
  const name = parts[0].trim().toUpperCase();
  if (!name) return null;
  const params: Record<string, string> = {};
  for (const part of parts.slice(1)) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    params[part.slice(0, eq).trim().toUpperCase()] = part
      .slice(eq + 1)
      .replace(/^"|"$/g, "")
      .trim();
  }
  return { name, params, value: line.slice(colon + 1) };
}

function unescapeText(value: string): string {
  return value.replace(/\\([nN,;\\])/g, (_match, ch: string) => (ch === "n" || ch === "N" ? "\n" : ch));
}

/** `/freeassociation.sourceforge.net/Tzfile/Asia/Ho_Chi_Minh` → `Asia/Ho_Chi_Minh`. */
function normalizeZone(raw: string): string {
  const clean = raw.replace(/^"|"$/g, "").trim();
  const marker = clean.toLowerCase().lastIndexOf("tzfile/");
  if (marker >= 0) return clean.slice(marker + "tzfile/".length);
  if (clean.startsWith("/")) return clean.slice(clean.lastIndexOf("/") + 1);
  return clean;
}

/* -------------------------------------------------------------------- time */

const TIME_VALUE = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/;

function parseTime(value: string, tzid?: string): RawTime | null {
  const match = TIME_VALUE.exec(value.trim());
  if (!match) return null;
  const [, y, mo, d, h, mi, s, z] = match;
  const dateOnly = h === undefined;
  let zone: string | null = null;
  if (z) zone = "UTC";
  else if (tzid) zone = normalizeZone(tzid);
  return {
    y: Number(y),
    mo: Number(mo),
    d: Number(d),
    h: dateOnly ? 0 : Number(h),
    mi: dateOnly ? 0 : Number(mi),
    s: dateOnly ? 0 : Number(s ?? 0),
    dateOnly,
    zone,
  };
}

function parseTimeProp(prop: Prop): RawTime | null {
  return parseTime(prop.value, prop.params.TZID);
}

const zoneFormats = new Map<string, Intl.DateTimeFormat | null>();

function zoneFormat(zone: string): Intl.DateTimeFormat | null {
  if (zoneFormats.has(zone)) return zoneFormats.get(zone) ?? null;
  let format: Intl.DateTimeFormat | null = null;
  try {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    format = null;
  }
  zoneFormats.set(zone, format);
  return format;
}

/** Offset of `zone` from UTC at a given instant, in milliseconds. */
function zoneOffset(instant: number, zone: string): number {
  const format = zoneFormat(zone);
  if (!format) return 0;
  const parts = format.formatToParts(new Date(instant));
  const read = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second"));
  return asUtc - instant;
}

/** Wall clock in `zone` → the UTC instant it names. Two passes settle DST edges. */
function zonedInstant(time: RawTime, zone: string): number {
  const wall = Date.UTC(time.y, time.mo - 1, time.d, time.h, time.mi, time.s);
  let instant = wall - zoneOffset(wall, zone);
  instant = wall - zoneOffset(instant, zone);
  return instant;
}

/** Every parser rule ends here, so all instants are absolute UTC milliseconds. */
export function instantOf(time: RawTime): number {
  if (time.dateOnly) return new Date(time.y, time.mo - 1, time.d).getTime();
  if (time.zone === "UTC") return Date.UTC(time.y, time.mo - 1, time.d, time.h, time.mi, time.s);
  if (time.zone) return zonedInstant(time, time.zone);
  return new Date(time.y, time.mo - 1, time.d, time.h, time.mi, time.s).getTime();
}

function instantStamp(instant: number): string {
  const d = new Date(instant);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/* ------------------------------------------------------------- day numbers */

function dayNumber(y: number, mo: number, d: number): number {
  return Math.floor(Date.UTC(y, mo - 1, d) / DAY_MS);
}

function dayParts(n: number): { y: number; mo: number; d: number } {
  const d = new Date(n * DAY_MS);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

function stampDay(n: number): string {
  const p = dayParts(n);
  return `${p.y}-${pad2(p.mo)}-${pad2(p.d)}`;
}

function localDayNumber(instant: number): number {
  const d = new Date(instant);
  return dayNumber(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function localMidnight(n: number): number {
  const p = dayParts(n);
  return new Date(p.y, p.mo - 1, p.d).getTime();
}

/** 0 = Sunday … 6 = Saturday. 1970-01-01 was a Thursday, hence the +4. */
function weekdayOfDay(n: number): number {
  return (((n + 4) % 7) + 7) % 7;
}

function daysInMonth(y: number, mo: number): number {
  return new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

/* ------------------------------------------------------------------- parse */

function parseDuration(value: string): number | null {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim().toUpperCase());
  if (!match) return null;
  const [, sign, w, d, h, mi, s] = match;
  const ms =
    Number(w ?? 0) * 7 * DAY_MS +
    Number(d ?? 0) * DAY_MS +
    Number(h ?? 0) * 3600000 +
    Number(mi ?? 0) * 60000 +
    Number(s ?? 0) * 1000;
  return sign === "-" ? -ms : ms;
}

function textOf(props: Prop[], name: string): string {
  const prop = props.find((item) => item.name === name);
  return prop ? unescapeText(prop.value).trim() : "";
}

/** Splits a feed into events. Each VEVENT keeps its own zone and recurrence. */
export function parseCalendar(ics: string): IcsEvent[] {
  const lines = unfold(ics);
  const events: IcsEvent[] = [];
  let current: Prop[] | null = null;

  for (const line of lines) {
    const prop = parseLine(line);
    if (!prop) continue;
    if (prop.name === "BEGIN" && prop.value.toUpperCase() === "VEVENT") {
      current = [];
      continue;
    }
    if (prop.name === "END" && prop.value.toUpperCase() === "VEVENT") {
      if (current) {
        const event = buildEvent(current);
        if (event) events.push(event);
      }
      current = null;
      continue;
    }
    if (current) current.push(prop);
  }
  return events;
}

function buildEvent(props: Prop[]): IcsEvent | null {
  const startProp = props.find((prop) => prop.name === "DTSTART");
  if (!startProp) return null;
  const start = parseTimeProp(startProp);
  if (!start) return null;
  const endProp = props.find((prop) => prop.name === "DTEND");
  let end = endProp ? parseTimeProp(endProp) : null;
  if (!end) {
    const duration = props.find((prop) => prop.name === "DURATION");
    const span = duration ? parseDuration(duration.value) : null;
    if (span != null && span > 0) {
      if (start.dateOnly) {
        const p = dayParts(dayNumber(start.y, start.mo, start.d) + Math.max(1, Math.round(span / DAY_MS)));
        end = { ...p, h: 0, mi: 0, s: 0, dateOnly: true, zone: null };
      } else {
        // Absolute span: reading UTC parts keeps the end independent of zones.
        const shifted = new Date(instantOf(start) + span);
        end = {
          y: shifted.getUTCFullYear(),
          mo: shifted.getUTCMonth() + 1,
          d: shifted.getUTCDate(),
          h: shifted.getUTCHours(),
          mi: shifted.getUTCMinutes(),
          s: shifted.getUTCSeconds(),
          dateOnly: false,
          zone: "UTC",
        };
      }
    }
  }
  const recurrenceProp = props.find((prop) => prop.name === "RECURRENCE-ID");
  const uid = textOf(props, "UID") || `${textOf(props, "SUMMARY")}|${instantStamp(instantOf(start))}`;
  const status = textOf(props, "STATUS").toUpperCase();
  return {
    uid,
    title: textOf(props, "SUMMARY") || "(no title)",
    notes: textOf(props, "DESCRIPTION"),
    location: textOf(props, "LOCATION"),
    start,
    end,
    rrule: props.find((prop) => prop.name === "RRULE")?.value.trim() ?? null,
    exdates: props.filter((prop) => prop.name === "EXDATE").flatMap((prop) => parseDateList(prop)),
    rdates: props.filter((prop) => prop.name === "RDATE").flatMap((prop) => parseDateList(prop)),
    recurrenceId: recurrenceProp ? parseTimeProp(recurrenceProp) : null,
    cancelled: status === "CANCELLED",
  };
}

function parseDateList(prop: Prop): RawTime[] {
  return prop.value
    .split(",")
    .map((value) => parseTime(value, prop.params.TZID))
    .filter((time): time is RawTime => time !== null);
}

/** Feed title, used when the user does not name the subscription. */
export function calendarName(ics: string): string | null {
  for (const line of unfold(ics)) {
    const prop = parseLine(line);
    if (prop?.name === "X-WR-CALNAME") return unescapeText(prop.value).trim() || null;
    if (prop?.name === "BEGIN" && prop.value.toUpperCase() === "VEVENT") return null;
  }
  return null;
}

/* ---------------------------------------------------------------- rrule */

type ByDay = { ord: number | null; dow: number };

type Rule = {
  freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  count: number | null;
  until: RawTime | null;
  byDay: ByDay[];
  byMonthDay: number[];
  byMonth: number[];
  bySetPos: number[];
  wkst: number;
};

const DOW: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function parseByDay(value: string): ByDay | null {
  const match = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(value.trim().toUpperCase());
  if (!match) return null;
  return { ord: match[1] ? Number(match[1]) : null, dow: DOW[match[2]] };
}

function numberList(value: string | undefined): number[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .map((item) => Number(item))
    .filter((item) => Number.isInteger(item));
}

export function parseRule(value: string): Rule | null {
  const map = new Map<string, string>();
  for (const part of value.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) map.set(part.slice(0, eq).trim().toUpperCase(), part.slice(eq + 1).trim());
  }
  const freq = map.get("FREQ")?.toUpperCase();
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY" && freq !== "YEARLY") return null;
  const interval = Number(map.get("INTERVAL") ?? 1);
  const count = Number(map.get("COUNT") ?? NaN);
  const wkst = map.get("WKST") ? DOW[map.get("WKST")!.toUpperCase()] : 1;
  return {
    freq,
    interval: Number.isFinite(interval) && interval > 0 ? Math.floor(interval) : 1,
    count: Number.isFinite(count) && count > 0 ? Math.floor(count) : null,
    until: map.get("UNTIL") ? parseTime(map.get("UNTIL")!) : null,
    byDay: (map.get("BYDAY") ?? "")
      .split(",")
      .map((item) => parseByDay(item))
      .filter((item): item is ByDay => item !== null),
    byMonthDay: numberList(map.get("BYMONTHDAY")).filter((day) => day !== 0),
    byMonth: numberList(map.get("BYMONTH")).filter((month) => month >= 1 && month <= 12),
    bySetPos: numberList(map.get("BYSETPOS")).filter((position) => position !== 0),
    wkst: wkst === undefined ? 1 : wkst,
  };
}

/** Days inside a month matched by a BYDAY list, including `2TU` / `-1FR`. */
function byDayInMonth(byDay: ByDay[], y: number, mo: number, dim: number): number[] {
  const firstDow = weekdayOfDay(dayNumber(y, mo, 1));
  const lastDow = weekdayOfDay(dayNumber(y, mo, dim));
  const days: number[] = [];
  for (const { ord, dow } of byDay) {
    if (ord === null) {
      for (let day = 1 + ((dow - firstDow + 7) % 7); day <= dim; day += 7) days.push(day);
    } else if (ord > 0) {
      const day = 1 + ((dow - firstDow + 7) % 7) + (ord - 1) * 7;
      if (day <= dim) days.push(day);
    } else {
      const day = dim - ((lastDow - dow + 7) % 7) + (ord + 1) * 7;
      if (day >= 1) days.push(day);
    }
  }
  return days;
}

function pickSetPos(days: number[], positions: number[]): number[] {
  if (positions.length === 0 || days.length === 0) return days;
  const picked: number[] = [];
  for (const position of positions) {
    const index = position > 0 ? position - 1 : days.length + position;
    if (index >= 0 && index < days.length) picked.push(days[index]);
  }
  return picked;
}

function timeAtDay(day: number, start: RawTime): RawTime {
  const parts = dayParts(day);
  return {
    y: parts.y,
    mo: parts.mo,
    d: parts.d,
    h: start.h,
    mi: start.mi,
    s: start.s,
    dateOnly: start.dateOnly,
    zone: start.zone,
  };
}

/**
 * Concrete start times of a repeating event, from the query window onward. When
 * the rule has no COUNT the generator jumps straight to the window; series with
 * a COUNT are bounded by it, so walking from the first occurrence is cheap.
 */
export function expandEvent(event: IcsEvent, fromMs: number, toMs: number): RawTime[] {
  const start = event.start;
  const rule = event.rrule ? parseRule(event.rrule) : null;
  if (!rule) return [start];

  const startDay = dayNumber(start.y, start.mo, start.d);
  const fromDay = localDayNumber(fromMs);
  const limitDay = localDayNumber(toMs) + 1;
  const startDow = weekdayOfDay(startDay);
  const firstWeek = startDay - ((startDow - rule.wkst + 7) % 7);
  const windowDays = Math.max(1, limitDay - fromDay + 1);
  const needed = rule.count !== null ? rule.count + 1 : 0;
  const loopLimit = Math.min(MAX_PERIODS, Math.max(rule.count !== null ? 0 : 4000, needed, windowDays + 400));

  let period = 0;
  if (rule.count === null) {
    if (rule.freq === "DAILY") period = Math.max(0, Math.floor((fromDay - 1 - startDay) / rule.interval));
    else if (rule.freq === "WEEKLY") period = Math.max(0, Math.floor((fromDay - 1 - firstWeek) / (7 * rule.interval)));
    else if (rule.freq === "MONTHLY") {
      const p = dayParts(fromDay - 1);
      const months = (p.y - start.y) * 12 + (p.mo - start.mo);
      period = Math.max(0, Math.floor(months / rule.interval));
    } else {
      const p = dayParts(fromDay - 1);
      period = Math.max(0, Math.floor((p.y - start.y) / rule.interval));
    }
  }

  const out: RawTime[] = [];
  const untilMs = rule.until ? instantOf(rule.until) : null;
  const untilDay = rule.until && rule.until.dateOnly ? dayNumber(rule.until.y, rule.until.mo, rule.until.d) : null;

  for (let step = 0; step < loopLimit; step++, period++) {
    const candidates: number[] = [];
    let firstOfPeriod = 0;

    if (rule.freq === "DAILY") {
      firstOfPeriod = startDay + period * rule.interval;
      const day = dayParts(firstOfPeriod);
      if (rule.byMonth.length === 0 || rule.byMonth.includes(day.mo)) candidates.push(firstOfPeriod);
    } else if (rule.freq === "WEEKLY") {
      firstOfPeriod = firstWeek + period * 7 * rule.interval;
      const days = rule.byDay.length > 0 ? rule.byDay.map((item) => item.dow) : [startDow];
      for (const dow of days) candidates.push(firstOfPeriod + ((dow - rule.wkst + 7) % 7));
    } else if (rule.freq === "MONTHLY") {
      const monthIndex = start.mo - 1 + period * rule.interval;
      const y = start.y + Math.floor(monthIndex / 12);
      const mo = (monthIndex % 12) + 1;
      firstOfPeriod = dayNumber(y, mo, 1);
      if (rule.byMonth.length === 0 || rule.byMonth.includes(mo)) {
        const dim = daysInMonth(y, mo);
        if (rule.byMonthDay.length > 0) {
          for (const md of rule.byMonthDay) {
            const day = md > 0 ? md : dim + md + 1;
            if (day >= 1 && day <= dim) candidates.push(dayNumber(y, mo, day));
          }
        } else if (rule.byDay.length > 0) {
          for (const day of byDayInMonth(rule.byDay, y, mo, dim)) candidates.push(dayNumber(y, mo, day));
        } else if (start.d <= dim) {
          candidates.push(dayNumber(y, mo, start.d));
        }
      }
    } else {
      const y = start.y + period * rule.interval;
      firstOfPeriod = dayNumber(y, 1, 1);
      const months = rule.byMonth.length > 0 ? rule.byMonth : [start.mo];
      for (const mo of months) {
        if (mo < 1 || mo > 12) continue;
        const dim = daysInMonth(y, mo);
        if (rule.byMonthDay.length > 0) {
          for (const md of rule.byMonthDay) {
            const day = md > 0 ? md : dim + md + 1;
            if (day >= 1 && day <= dim) candidates.push(dayNumber(y, mo, day));
          }
        } else if (rule.byDay.length > 0) {
          for (const day of byDayInMonth(rule.byDay, y, mo, dim)) candidates.push(dayNumber(y, mo, day));
        } else if (start.d <= dim) {
          candidates.push(dayNumber(y, mo, start.d));
        }
      }
    }

    if (firstOfPeriod > limitDay) break;

    candidates.sort((a, b) => a - b);
    const picked = pickSetPos(candidates, rule.bySetPos);
    for (const day of picked) {
      if (day < startDay) continue;
      if (day > limitDay) return out;
      const candidate = timeAtDay(day, start);
      const instant = instantOf(candidate);
      if (untilMs !== null) {
        if (untilDay !== null) {
          if (day > untilDay) return out;
        } else if (instant > untilMs) {
          return out;
        }
      }
      out.push(candidate);
      if (out.length >= MAX_PER_EVENT) return out;
      if (rule.count !== null && out.length >= rule.count) return out;
    }
  }
  return out;
}

/* ---------------------------------------------------------------- expand */

type Bounds = { startAt: string; endAt: string; allDay: boolean; startMs: number; endMs: number };

function spanOf(event: IcsEvent): { days: number; ms: number } {
  const startMs = instantOf(event.start);
  if (event.start.dateOnly) {
    const startDay = dayNumber(event.start.y, event.start.mo, event.start.d);
    const endDay = event.end
      ? Math.max(startDay + 1, dayNumber(event.end.y, event.end.mo, event.end.d))
      : startDay + 1;
    return { days: endDay - startDay, ms: 0 };
  }
  const endMs = event.end ? instantOf(event.end) : startMs;
  return { days: 0, ms: Math.max(0, endMs - startMs) };
}

function boundsFor(start: RawTime, span: { days: number; ms: number }): Bounds {
  if (start.dateOnly) {
    const day = dayNumber(start.y, start.mo, start.d);
    const last = day + Math.max(1, span.days) - 1;
    return {
      startAt: stampDay(day),
      endAt: stampDay(last),
      allDay: true,
      startMs: localMidnight(day),
      endMs: localMidnight(last) + DAY_MS - 1,
    };
  }
  const startMs = instantOf(start);
  const endMs = startMs + span.ms;
  return { startAt: instantStamp(startMs), endAt: instantStamp(endMs), allDay: false, startMs, endMs };
}

function minuteKey(time: RawTime): string {
  return time.dateOnly ? `D${time.y}-${time.mo}-${time.d}` : `T${Math.floor(instantOf(time) / 60000)}`;
}

function wallKey(time: RawTime): string {
  return `${time.y}-${pad2(time.mo)}-${pad2(time.d)}T${pad2(time.h)}:${pad2(time.mi)}`;
}

/**
 * Flattens a feed into occurrences that overlap [from, to). Recurrence overrides
 * (RECURRENCE-ID) replace the generated instance, EXDATE removes it, RDATE adds
 * one, and a cancelled override removes it.
 */
export function expandCalendar(events: IcsEvent[], from: Date, to: Date): Occurrence[] {
  const fromMs = from.getTime();
  const toMs = to.getTime();
  const out: Occurrence[] = [];
  const seen = new Set<string>();

  const groups = new Map<string, IcsEvent[]>();
  for (const event of events) {
    const list = groups.get(event.uid) ?? [];
    list.push(event);
    groups.set(event.uid, list);
  }

  const push = (event: IcsEvent, start: RawTime, span: { days: number; ms: number }) => {
    const bounds = boundsFor(start, span);
    if (bounds.startMs >= toMs || bounds.endMs < fromMs) return;
    if (out.length >= MAX_OCCURRENCES) return;
    const key = `${event.uid}|${bounds.startAt}|${bounds.endAt}|${event.title}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      uid: event.uid,
      title: event.title,
      notes: event.notes,
      location: event.location,
      startAt: bounds.startAt,
      endAt: bounds.endAt,
      allDay: bounds.allDay,
    });
  };

  for (const group of groups.values()) {
    const master = group.find((event) => !event.recurrenceId) ?? group[0];
    const overrides = group.filter((event) => event.recurrenceId);
    if (master.cancelled && overrides.length === 0) continue;
    const span = spanOf(master);

    const overrideByKey = new Map<string, IcsEvent>();
    for (const override of overrides) {
      if (!override.recurrenceId) continue;
      overrideByKey.set(minuteKey(override.recurrenceId), override);
      overrideByKey.set(`W${wallKey(override.recurrenceId)}`, override);
    }
    const used = new Set<IcsEvent>();
    const exdates = new Set(master.exdates.map((time) => minuteKey(time)));

    const emitOne = (start: RawTime, source: IcsEvent) => {
      const exact = minuteKey(start);
      const override = overrideByKey.get(exact) ?? overrideByKey.get(`W${wallKey(start)}`);
      if (override) {
        used.add(override);
        if (override.cancelled) return;
        push(override, override.start, spanOf(override));
        return;
      }
      if (exdates.has(exact)) return;
      if (master.cancelled) return;
      push(source, start, span);
    };

    if (master.rrule) {
      for (const start of expandEvent(master, fromMs, toMs)) emitOne(start, master);
    } else if (!master.cancelled) {
      push(master, master.start, span);
    }

    for (const extra of master.rdates) emitOne(extra, master);

    // An override whose original instance falls outside the window (a moved
    // meeting, for example) still has to show up at its new time.
    for (const override of overrides) {
      if (used.has(override) || override.cancelled) continue;
      push(override, override.start, spanOf(override));
    }
  }

  return out;
}

/* --------------------------------------------------------------- self test */

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ics: ${message}`);
}

export function icsSelfTest(): void {
  const feed = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "X-WR-CALNAME:Test calendar",
    "BEGIN:VEVENT",
    "UID:one@test",
    "SUMMARY:Standup",
    "DTSTART;TZID=Asia/Ho_Chi_Minh:20260302T090000",
    "DTEND;TZID=Asia/Ho_Chi_Minh:20260302T091500",
    "RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE;COUNT=3",
    "EXDATE;TZID=Asia/Ho_Chi_Minh:20260304T090000",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:one@test",
    "RECURRENCE-ID;TZID=Asia/Ho_Chi_Minh:20260309T090000",
    "SUMMARY:Standup moved",
    "DTSTART;TZID=Asia/Ho_Chi_Minh:20260309T100000",
    "DTEND;TZID=Asia/Ho_Chi_Minh:20260309T101500",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:allday@test",
    "SUMMARY:Trip",
    "DTSTART;VALUE=DATE:20261106",
    "DTEND;VALUE=DATE:20261109",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:utc@test",
    "SUMMARY:UTC event",
    "DTSTART:20261106T020000Z",
    "DURATION:PT1H30M",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:monthly@test",
    "SUMMARY:Last friday",
    "DTSTART;VALUE=DATE:20260130",
    "RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=3",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:folded@test",
    "SUMMARY:Long ti",
    " tle",
    "DTSTART:20261107T000000Z",
    "DTEND:20261107T010000Z",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const events = parseCalendar(feed);
  assert(events.length === 6, "parses every VEVENT");
  assert(calendarName(feed) === "Test calendar", "reads X-WR-CALNAME");
  const folded = events.find((event) => event.uid === "folded@test");
  assert(folded?.title === "Long title", "unfolds continuation lines");

  // A recurring event: weekly on Mon/Wed, EXDATE drops Wednesday, override moves
  // the second Monday and renames it.
  const march = expandCalendar(events, new Date(2026, 2, 1), new Date(2026, 3, 1));
  const standups = march.filter((item) => item.uid === "one@test");
  assert(standups.length === 2, `EXDATE drops one of three generated instances, got ${standups.length}`);
  assert(standups[0].startAt === "2026-03-02T09:00", `first standup ${standups[0].startAt}`);
  assert(standups[1].startAt === "2026-03-09T10:00", `override moves to 10:00, got ${standups[1].startAt}`);
  assert(standups[1].title === "Standup moved", "override title wins");
  assert(
    !standups.some((item) => item.startAt.startsWith("2026-03-04")),
    "EXDATE keeps the Wednesday slot out",
  );

  // UTC DTSTART + DURATION lands on the same instant regardless of server zone.
  const november = expandCalendar(events, new Date(2026, 10, 1), new Date(2026, 11, 1));
  const utc = november.find((item) => item.uid === "utc@test");
  if (!utc) throw new Error("ics: UTC event is missing from the range");
  assert(utc.allDay === false, "UTC event is timed");
  // The stamp is local, so parsing it back must reproduce the UTC instant.
  assert(new Date(utc.startAt).getTime() === Date.UTC(2026, 10, 6, 2, 0, 0), `UTC start ${utc.startAt}`);
  assert(
    new Date(utc.endAt).getTime() - new Date(utc.startAt).getTime() === 90 * 60000,
    "DURATION gives a 90 minute span",
  );

  // All-day DTEND is exclusive in iCalendar, inclusive in TickDone.
  const trip = november.find((item) => item.uid === "allday@test");
  assert(trip?.allDay === true, "all-day flag");
  assert(trip?.startAt === "2026-11-06" && trip?.endAt === "2026-11-08", `trip ${trip?.startAt}..${trip?.endAt}`);

  // Monthly BYDAY=-1FR yields Jan 30, Feb 27, Mar 27 2026.
  const lastFridays = expandCalendar(events, new Date(2026, 0, 1), new Date(2026, 5, 1)).filter(
    (item) => item.uid === "monthly@test",
  );
  assert(
    lastFridays.map((item) => item.startAt).join(",") === "2026-01-30,2026-02-27,2026-03-27",
    `last fridays ${lastFridays.map((item) => item.startAt).join(",")}`,
  );

  // EXDATE compares instants, so a zone-shifted duplicate still cancels.
  const single = parseCalendar(
    [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:single@test",
      "SUMMARY:One",
      "DTSTART:20261106T090000Z",
      "DTEND:20261106T100000Z",
      "RRULE:FREQ=DAILY;COUNT=2",
      "EXDATE:20261107T090000Z",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\n"),
  );
  const kept = expandCalendar(single, new Date(2026, 10, 1), new Date(2026, 11, 1));
  assert(kept.length === 1, `EXDATE drops the second day, got ${kept.length}`);
}
