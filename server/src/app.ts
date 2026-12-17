import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { calendarRoutes } from "./calendars.js";
import { db } from "./db.js";
import { focusRoutes } from "./focus.js";
import { countdownRoutes, habitRoutes } from "./habits.js";
import { noteRoutes } from "./notes.js";
import { profileRoutes } from "./profile.js";
import { statsRoutes } from "./stats.js";
import { counts, dueReminders, filterRoutes, listRoutes, summaryRoutes, tagRoutes, taskRoutes } from "./tasks.js";

export const app = new Hono();

// Only the dev server may call the API cross-origin. In production the bundle is
// served from this same origin and sends no Origin header at all.
const origins = (process.env.TICKDONE_ORIGIN ?? "http://127.0.0.1:5173,http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(
  "/api/*",
  cors({
    origin: origins,
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type"],
    maxAge: 600,
  }),
);

app.get("/api/health", (c) => c.json({ ok: true }));
app.route("/api/calendars", calendarRoutes);
app.route("/api/tasks", taskRoutes);
app.route("/api/lists", listRoutes);
app.route("/api/notes", noteRoutes);
app.route("/api/tags", tagRoutes);
app.route("/api/filters", filterRoutes);
app.route("/api/summary", summaryRoutes);
app.route("/api/stats", statsRoutes);
app.route("/api/profile", profileRoutes);
app.route("/api/habits", habitRoutes);
app.route("/api/countdowns", countdownRoutes);
app.route("/api/focus-sessions", focusRoutes);
app.get("/api/counts", (c) => c.json(counts()));
app.get("/api/reminders", (c) => c.json(dueReminders()));
app.delete("/api/trash", (c) => {
  const rows = db().prepare("SELECT id FROM tasks WHERE deleted_at IS NOT NULL").all() as { id: string }[];
  for (const row of rows) {
    db().prepare("DELETE FROM task_tags WHERE task_id = ?").run(row.id);
    db().prepare("DELETE FROM task_reminders WHERE task_id = ?").run(row.id);
  }
  db().prepare("DELETE FROM tasks WHERE deleted_at IS NOT NULL").run();
  return c.json({ ok: true, removed: rows.length });
});

app.onError((error, c) => {
  console.error(`${c.req.method} ${c.req.path} failed:`, error);
  return c.json({ error: error instanceof Error ? error.message : "Internal error" }, 500);
});

// Serve the built bundle when it exists; `npm run dev` keeps using Vite instead.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const webRoot = path.join(root, "web", "dist");
if (fs.existsSync(path.join(webRoot, "index.html"))) {
  app.use("/*", serveStatic({ root: webRoot }));
}

app.notFound((c) => c.json({ error: "Not found" }, 404));
