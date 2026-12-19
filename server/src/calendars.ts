import { type Context, Hono } from "hono";
import { parseStamp } from "./dates.js";
import { db, id } from "./db.js";
import { calendarName, expandCalendar, parseCalendar, type IcsEvent } from "./ics.js";

/**
 * Subscribed calendars. TickDone keeps its own tasks in SQLite; a subscription
 * is a read-only iCalendar feed (Google Calendar's "secret address in iCal
 * format", a public calendar, or any .ics URL) cached in the same database so
 * the calendar view still works when the feed is unreachable.
 */

export type CalendarInfo = {
  id: string;
  name: string;
  url: string;
  color: string;
  visible: boolean;
  sort: number;
  fetchedAt: string | null;
  fetchError: string | null;
};

export type CalendarEvent = {
  id: string;
  calendarId: string;
  calendarName: string;
  color: string;
  uid: string;
  title: string;
  notes: string;
  location: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
};

type RawCalendar = CalendarInfo & { body: string | null };

const DEFAULT_COLOR = "#5b7cfa";
/** Feeds are refreshed lazily; a visible calendar older than this is re-read. */
const REFRESH_MS = 15 * 60 * 1000;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_NAME = 120;

const parseCache = new Map<string, { body: string; events: IcsEvent[] }>();

function rows(): RawCalendar[] {
  const list = db()
    .prepare(
      "SELECT id, name, url, color, visible, sort, fetched_at, fetch_error, body FROM calendars ORDER BY sort, rowid",
    )
    .all() as {
    id: string;
    name: string;
    url: string;
    color: string;
    visible: number;
    sort: number;
    fetched_at: string | null;
    fetch_error: string | null;
    body: string | null;
  }[];
  return list.map((row) => ({
    id: row.id,
    name: row.name,
    url: row.url,
    color: row.color,
    visible: row.visible === 1,
    sort: row.sort,
    fetchedAt: row.fetched_at,
    fetchError: row.fetch_error,
    body: row.body,
  }));
}

function toInfo(row: RawCalendar): CalendarInfo {
  const { body: _body, ...info } = row;
  return info;
}

function findRow(calendarId: string): RawCalendar | null {
  return rows().find((row) => row.id === calendarId) ?? null;
}

function eventsOf(row: RawCalendar): IcsEvent[] {
  if (!row.body) return [];
  const cached = parseCache.get(row.id);
  if (cached && cached.body === row.body) return cached.events;
  const events = parseCalendar(row.body);
  parseCache.set(row.id, { body: row.body, events });
  return events;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "TimeoutError") return "The calendar took too long to answer";
    return error.message;
  }
  return "Unknown error";
}

function normalizeFeedUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let raw = value.trim();
  if (!raw) return null;
  raw = raw.replace(/^webcals?:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  return url.toString();
}

function normalName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ").slice(0, MAX_NAME);
  return name || null;
}

function normalColor(value: unknown): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : DEFAULT_COLOR;
}

async function loadFeed(url: string): Promise<{ body: string; name: string | null }> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "text/calendar, text/plain;q=0.9, */*;q=0.8", "User-Agent": "TickDone/1.0" },
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    throw new Error(`Could not reach the calendar: ${messageOf(error)}`);
  }
  if (!response.ok) throw new Error(`The calendar answered HTTP ${response.status}`);
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("The calendar file is larger than 8 MB");
  }
  // Read chunk by chunk and stop at the limit instead of buffering a huge reply.
  const chunks: Buffer[] = [];
  let size = 0;
  if (response.body) {
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error("The calendar file is larger than 8 MB");
      }
      chunks.push(Buffer.from(value));
    }
  }
  const body = Buffer.concat(chunks).toString("utf8");
  if (!/BEGIN:VCALENDAR/i.test(body)) throw new Error("That address did not return an iCalendar feed");
  return { body, name: calendarName(body) };
}

/** Pulls the feed into the row. Throws after recording the failure on the row. */
async function fetchInto(row: RawCalendar): Promise<void> {
  const now = new Date().toISOString();
  try {
    const feed = await loadFeed(row.url);
    db().prepare("UPDATE calendars SET body = ?, fetched_at = ?, fetch_error = NULL WHERE id = ?").run(feed.body, now, row.id);
    parseCache.delete(row.id);
  } catch (error) {
    db().prepare("UPDATE calendars SET fetched_at = ?, fetch_error = ? WHERE id = ?").run(now, messageOf(error), row.id);
    throw error;
  }
}

const refreshing = new Map<string, Promise<void>>();

/**
 * The calendar view must not wait on a dead feed. With a cached copy the stale
 * feed refreshes in the background and this returns at once; only a calendar
 * with nothing cached yet is awaited. One refresh per calendar at a time.
 */
async function refreshIfStale(row: RawCalendar): Promise<void> {
  const fetched = row.fetchedAt ? Date.parse(row.fetchedAt) : 0;
  if (row.body && Number.isFinite(fetched) && Date.now() - fetched < REFRESH_MS) return;
  let pending = refreshing.get(row.id);
  if (!pending) {
    pending = fetchInto(row)
      .catch(() => {
        // fetch_error is stored on the row; the cached events still render.
      })
      .finally(() => refreshing.delete(row.id));
    refreshing.set(row.id, pending);
  }
  if (!row.body) await pending;
}

async function readBody(c: Context): Promise<Record<string, unknown>> {
  const body = (await c.req.json().catch(() => null)) as unknown;
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

export const calendarRoutes = new Hono();

calendarRoutes.get("/", (c) => c.json({ calendars: rows().map(toInfo) }));

calendarRoutes.post("/", async (c) => {
  const body = await readBody(c);
  const url = normalizeFeedUrl(body.url);
  if (!url) return c.json({ error: "Enter the calendar's iCal address (http, https or webcal)" }, 400);
  let feed: { body: string; name: string | null };
  try {
    feed = await loadFeed(url);
  } catch (error) {
    return c.json({ error: messageOf(error) }, 400);
  }
  const name = normalName(body.name) ?? feed.name ?? new URL(url).hostname;
  const color = normalColor(body.color);
  const next = rows().reduce((max, row) => Math.max(max, row.sort), 0) + 1;
  const calendarId = id();
  db()
    .prepare(
      "INSERT INTO calendars (id, name, url, color, visible, sort, created_at, fetched_at, body) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)",
    )
    .run(calendarId, name, url, color, next, new Date().toISOString(), new Date().toISOString(), feed.body);
  const row = findRow(calendarId);
  return c.json({ calendar: row ? toInfo(row) : null }, 201);
});

calendarRoutes.patch("/:id", async (c) => {
  const row = findRow(c.req.param("id"));
  if (!row) return c.json({ error: "Calendar not found" }, 404);
  const body = await readBody(c);

  let url = row.url;
  let feedBody: string | null = null;
  if (body.url !== undefined) {
    const next = normalizeFeedUrl(body.url);
    if (!next) return c.json({ error: "Enter the calendar's iCal address (http, https or webcal)" }, 400);
    if (next !== row.url) {
      try {
        feedBody = (await loadFeed(next)).body;
      } catch (error) {
        return c.json({ error: messageOf(error) }, 400);
      }
      url = next;
    }
  }

  const name = body.name === undefined ? row.name : (normalName(body.name) ?? row.name);
  const color = body.color === undefined ? row.color : normalColor(body.color);
  const visible = typeof body.visible === "boolean" ? (body.visible ? 1 : 0) : row.visible ? 1 : 0;

  if (feedBody !== null) {
    db()
      .prepare(
        "UPDATE calendars SET name = ?, url = ?, color = ?, visible = ?, body = ?, fetched_at = ?, fetch_error = NULL WHERE id = ?",
      )
      .run(name, url, color, visible, feedBody, new Date().toISOString(), row.id);
    parseCache.delete(row.id);
  } else {
    db().prepare("UPDATE calendars SET name = ?, url = ?, color = ?, visible = ? WHERE id = ?").run(name, url, color, visible, row.id);
  }
  return c.json({ calendar: toInfo(findRow(row.id) ?? row) });
});

calendarRoutes.delete("/:id", (c) => {
  const row = findRow(c.req.param("id"));
  if (!row) return c.json({ error: "Calendar not found" }, 404);
  db().prepare("DELETE FROM calendars WHERE id = ?").run(row.id);
  parseCache.delete(row.id);
  return c.json({ ok: true });
});

calendarRoutes.post("/:id/refresh", async (c) => {
  const row = findRow(c.req.param("id"));
  if (!row) return c.json({ error: "Calendar not found" }, 404);
  try {
    await fetchInto(row);
  } catch (error) {
    return c.json({ error: messageOf(error) }, 400);
  }
  return c.json({ calendar: toInfo(findRow(row.id) ?? row) });
});

calendarRoutes.get("/events", async (c) => {
  const from = c.req.query("from") ?? "";
  const to = c.req.query("to") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return c.json({ error: "from and to must be YYYY-MM-DD dates" }, 400);
  }
  const start = parseStamp(from);
  const end = parseStamp(to);
  end.setDate(end.getDate() + 1);

  const subscribed = rows().filter((row) => row.visible);
  await Promise.all(subscribed.map((row) => refreshIfStale(row)));

  const events: CalendarEvent[] = [];
  for (const row of rows().filter((item) => item.visible)) {
    for (const occurrence of expandCalendar(eventsOf(row), start, end)) {
      events.push({
        id: `${row.id}:${occurrence.uid}:${occurrence.startAt}`,
        calendarId: row.id,
        calendarName: row.name,
        color: row.color,
        ...occurrence,
      });
    }
  }
  events.sort((a, b) => a.startAt.localeCompare(b.startAt) || a.title.localeCompare(b.title));
  return c.json({ events });
});
