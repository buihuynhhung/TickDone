import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

type Json = Record<string, unknown>;

/** Countdown rules: day maths, yearly roll-over, validation and archiving. */
export async function countdownSelfTest(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tickdone-countdown-"));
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

  const pad = (value: number) => String(value).padStart(2, "0");
  const day = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

  try {
    assert.equal((await request("POST", "/api/countdowns", { title: "", targetDate: "2026-11-18" })).status, 400, "title is required");
    assert.equal((await request("POST", "/api/countdowns", { title: "bad", targetDate: "2026-02-30" })).status, 400, "invalid dates are rejected");

    const past = await request("POST", "/api/countdowns", { title: "past", targetDate: "2020-01-01" });
    assert.equal(past.status, 201, "a past countdown can be created");
    const pastId = String((past.json as Json).id);
    const pastList = ((await request("GET", "/api/countdowns")).json as unknown as Json[]).find((item) => item.id === pastId);
    assert.ok(pastList, "the past countdown is listed");
    assert.ok(Number(pastList.days) < 0, "a non-repeating past date counts up");
    assert.equal(pastList.nextDate, "2020-01-01", "a past date keeps its own day");

    const yearly = await request("POST", "/api/countdowns", {
      title: "yearly",
      targetDate: "1990-03-15",
      repeat: "yearly",
      icon: "🎂",
      type: "birthday",
      unit: "weeks",
      style: "aurora",
      pinned: true,
    });
    assert.equal(yearly.status, 201, "a yearly countdown can be created");
    const yearlyId = String((yearly.json as Json).id);
    const listed = ((await request("GET", "/api/countdowns")).json as unknown as Json[]).find((item) => item.id === yearlyId);
    assert.ok(listed, "the yearly countdown is listed");
    assert.equal(listed.pinned, true, "pinned round-trips");
    assert.equal(listed.icon, "🎂", "icon round-trips");
    assert.equal(listed.unit, "weeks", "unit round-trips");
    assert.equal(listed.repeat, "yearly", "repeat round-trips");

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let expected = new Date(today.getFullYear(), 2, 15);
    if (expected < today) expected = new Date(today.getFullYear() + 1, 2, 15);
    assert.equal(listed.nextDate, day(expected), "yearly dates roll to the next occurrence");
    assert.ok(Number(listed.days) >= 0, "a yearly date never counts negative");
    assert.equal(
      Math.round(Number(listed.days)),
      Math.round((expected.getTime() - today.getTime()) / 86400000),
      "days are measured to the next occurrence",
    );

    assert.equal((await request("PATCH", `/api/countdowns/${pastId}`, { unit: "years" })).status, 400, "unknown units are rejected");
    assert.equal((await request("PATCH", `/api/countdowns/${pastId}`, { repeat: "monthly" })).status, 400, "unknown repeats are rejected");
    assert.equal((await request("PATCH", `/api/countdowns/${pastId}`, { type: "exam" })).status, 400, "unknown types are rejected");

    const styled = await request("PATCH", `/api/countdowns/${pastId}`, { style: "sunset", color: "#FF5A5F", note: "a note", unit: "months" });
    assert.equal(styled.status, 200, "style, colour, note and unit can change");
    const styledItem = ((await request("GET", "/api/countdowns")).json as unknown as Json[]).find((item) => item.id === pastId);
    assert.equal(styledItem?.style, "sunset", "style round-trips");
    assert.equal(styledItem?.color, "#FF5A5F", "colour round-trips");
    assert.equal(styledItem?.note, "a note", "note round-trips");
    assert.equal(styledItem?.unit, "months", "unit change round-trips");

    assert.equal((await request("PATCH", `/api/countdowns/${pastId}`, { style: "image", image: "/countdown/preset_daisy.jpg" })).status, 200, "a preset background can be chosen");
    const imageItem = ((await request("GET", "/api/countdowns")).json as unknown as Json[]).find((item) => item.id === pastId);
    assert.equal(imageItem?.style, "image", "the image style round-trips");
    assert.equal(imageItem?.image, "/countdown/preset_daisy.jpg", "the preset path round-trips");
    assert.equal((await request("PATCH", `/api/countdowns/${pastId}`, { image: "https://example.com/nope.jpg" })).status, 200, "an invalid image is ignored");
    const stillImage = ((await request("GET", "/api/countdowns")).json as unknown as Json[]).find((item) => item.id === pastId);
    assert.equal(stillImage?.image, "/countdown/preset_daisy.jpg", "an invalid image does not replace the old one");

    assert.equal((await request("PATCH", `/api/countdowns/${pastId}`, { archived: true })).status, 200, "a countdown can be archived");
    assert.equal(((await request("GET", "/api/countdowns")).json as unknown as Json[]).some((item) => item.id === pastId), false, "archived items leave the main list");
    assert.equal(((await request("GET", "/api/countdowns?archived=1")).json as unknown as Json[]).some((item) => item.id === pastId), true, "archived items appear in the archive");
    assert.equal((await request("PATCH", `/api/countdowns/${pastId}`, { archived: false })).status, 200, "a countdown can be restored");
    assert.equal(((await request("GET", "/api/countdowns")).json as unknown as Json[]).some((item) => item.id === pastId), true, "restored items return");

    assert.equal((await request("DELETE", `/api/countdowns/${pastId}`)).status, 200, "a countdown can be deleted");
    assert.equal(((await request("GET", "/api/countdowns")).json as unknown as Json[]).some((item) => item.id === pastId), false, "deleted items are gone");
  } finally {
    resetDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
