import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseStamp } from "./dates.js";

type Json = Record<string, unknown>;

const pad = (value: number) => String(value).padStart(2, "0");
const dayOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const monthOf = (date: Date) => dayOf(date).slice(0, 7);
const shift = (date: Date, days: number): Date => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

/** Habit rules: check-ins, streak, month grid, check-in thoughts and validation. */
export async function habitSelfTest(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tickdone-habit-"));
  process.env.TICKDONE_DB = path.join(dir, "test.db");

  const [{ app }, { resetDb }] = await Promise.all([import("./app.js"), import("./db.js")]);

  const request = async (method: string, url: string, body?: unknown) => {
    const res = await app.request(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: Json | null = null;
    try {
      json = JSON.parse(text) as Json;
    } catch {
      json = null;
    }
    return { status: res.status, json };
  };

  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const today = dayOf(now);
  const yesterday = dayOf(shift(now, -1));
  const log = (id: string, body: unknown) => request("POST", `/api/habits/${id}/logs`, body);
  const detailOf = async (id: string, month?: string) =>
    (await request("GET", `/api/habits/${id}${month ? `?month=${month}` : ""}`)).json as unknown as Json;

  try {
    assert.equal((await request("POST", "/api/habits", { name: "   " })).status, 400, "a name is required");
    assert.equal((await request("GET", "/api/habits?days=abc")).status, 400, "a junk day count is rejected");
    assert.equal((await request("GET", "/api/habits?days=100000")).status, 400, "an oversized day count is rejected");

    const created = await request("POST", "/api/habits", {
      name: "  Read 20 pages  ",
      section: "morning",
      icon: "📖",
      color: "#4772FA",
    });
    assert.equal(created.status, 201, "a habit can be created");
    const id = String((created.json as Json).id);

    const board = (await request("GET", "/api/habits")).json as unknown as Json[];
    assert.equal(board.length, 1, "the habit is listed");
    const row = board[0];
    assert.equal(row.name, "Read 20 pages", "the name is trimmed");
    assert.equal(row.section, "morning", "the section round-trips");
    assert.equal(row.icon, "📖", "the icon round-trips");
    assert.equal(row.total, 0, "a new habit has no check-ins");
    assert.equal(row.streak, 0, "a new habit has no streak");
    assert.equal((row.days as Json[]).length, 7, "the board carries seven days");
    assert.equal((row.days as Json[])[6].day, today, "the board ends today");

    assert.equal((await log(id, { day: today })).status, 200, "today can be checked in");
    let one = ((await request("GET", "/api/habits")).json as unknown as Json[])[0];
    assert.equal(one.total, 1, "the check-in counts once");
    assert.equal(one.streak, 1, "one day in a row is a one-day streak");

    assert.equal((await log(id, { day: yesterday })).status, 200, "yesterday can be checked in");
    one = ((await request("GET", "/api/habits")).json as unknown as Json[])[0];
    assert.equal(one.total, 2, "two days count");
    assert.equal(one.streak, 2, "today and yesterday make a two-day streak");

    const detail = await detailOf(id);
    assert.equal(detail.total, 2, "the detail carries the same lifetime total");
    assert.equal(detail.streak, 2, "the detail carries the current streak");
    assert.equal(detail.best, 2, "the best streak equals the longest run");
    const days = detail.days as Json[];
    assert.equal(days.length % 7, 0, "the month grid is whole weeks");
    assert.equal(parseStamp(String(days[0].day)).getDay(), 1, "the grid starts on a Monday");
    const month = detail.month as Json;
    assert.ok(String(days[0].day) <= String(month.from), "the grid never starts after the month");
    assert.ok(String(days[days.length - 1].day) >= String(month.to), "the grid never ends before the month");
    const expectedCheckins = [today, yesterday].filter((day) => day.slice(0, 7) === monthOf(now)).length;
    assert.equal(month.checkins, expectedCheckins, "the month counts only its own days");
    assert.equal(month.rate, Math.round((expectedCheckins / Number(month.daysInMonth)) * 100), "the rate uses every day of the month");
    assert.deepEqual(detail.thoughts, [], "no thoughts before one is written");

    assert.equal((await log(id, { day: today, done: false })).status, 200, "a check-in can be undone");
    one = ((await request("GET", "/api/habits")).json as unknown as Json[])[0];
    assert.equal(one.total, 1, "the undone day leaves the total");
    assert.equal(one.streak, 1, "the streak now ends yesterday");

    assert.equal((await log(id, { day: today, note: "  20 pages before bed  " })).status, 200, "a thought can be saved with the check-in");
    const withThought = await detailOf(id);
    assert.equal((withThought.thoughts as Json[]).length, 1, "the thought is listed");
    assert.equal((withThought.thoughts as Json[])[0].note, "20 pages before bed", "the thought is trimmed");

    assert.equal((await log(id, { day: today })).status, 200, "checking in again keeps the thought");
    assert.equal(((await detailOf(id)).thoughts as Json[]).length, 1, "a plain check-in does not erase the thought");

    assert.equal((await log(id, { day: today, done: true, note: "" })).status, 200, "a thought can be cleared");
    assert.equal(((await detailOf(id)).thoughts as Json[]).length, 0, "the cleared thought is gone");
    assert.equal(((await detailOf(id)).total as number), 2, "clearing the thought keeps the check-in");

    assert.equal((await log(id, { day: "2026-02-30" })).status, 400, "an impossible day is rejected");
    assert.equal((await log(id, { day: "nope" })).status, 400, "a junk day is rejected");
    assert.equal((await request("GET", `/api/habits/${id}?month=2026-13`)).status, 400, "an impossible month is rejected");
    assert.equal((await request("GET", "/api/habits/missing")).status, 404, "an unknown habit is not found");
    assert.equal((await log("missing", { day: today })).status, 404, "logging against an unknown habit is not found");

    const patched = await request("PATCH", `/api/habits/${id}`, { name: "Read 30 pages", section: "evening", color: "#FF6F6F" });
    assert.equal(patched.status, 200, "a habit can be edited");
    const renamed = await detailOf(id);
    assert.equal(renamed.name, "Read 30 pages", "the new name round-trips");
    assert.equal(renamed.section, "evening", "the new section round-trips");
    assert.equal(renamed.color, "#FF6F6F", "the new colour round-trips");
    assert.equal((await request("PATCH", `/api/habits/${id}`, { section: "midnight" })).status, 400, "an unknown section is rejected");

    assert.equal((await request("DELETE", `/api/habits/${id}`)).status, 200, "a habit can be deleted");
    assert.equal(((await request("GET", "/api/habits")).json as unknown as Json[]).length, 0, "deleted habits leave the board");
    assert.equal((await request("GET", `/api/habits/${id}`)).status, 404, "a deleted habit has no detail");
  } finally {
    resetDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
