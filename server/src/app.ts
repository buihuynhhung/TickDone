import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { calendarRoutes } from "./calendars.js";
import { db, tx } from "./db.js";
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
// The API has no login: it trusts whoever can reach 127.0.0.1. Three checks keep
// web pages open in the same browser out of it:
// - Host must be a loopback name, so a DNS-rebinding page cannot read the API.
// - A browser Origin must be this server or an allowed dev origin. Browsers send
//   Origin on every cross-site POST, including "simple" text/plain requests that
//   skip the CORS preflight.
// - A write that carries a body must be JSON, which no plain HTML form can send.
const hosts = new Set(
  ["127.0.0.1", "localhost", "[::1]", ...(process.env.TICKDONE_HOSTS ?? "").split(",")]
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean),
);
const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);
app.use("/api/*", async (c, next) => {
  const url = new URL(c.req.url);
  if (!hosts.has(url.hostname.toLowerCase())) return c.json({ error: "Host not allowed" }, 403);
  const origin = c.req.header("origin");
  if (origin !== undefined && origin !== url.origin && !origins.includes(origin)) {
    return c.json({ error: "Origin not allowed" }, 403);
  }
  if (WRITES.has(c.req.method)) {
    const length = Number(c.req.header("content-length") ?? 0);
    const hasBody = length > 0 || c.req.header("transfer-encoding") !== undefined;
    const type = (c.req.header("content-type") ?? "").toLowerCase();
    if (hasBody && !type.startsWith("application/json")) {
      return c.json({ error: "Send JSON (Content-Type: application/json)" }, 415);
    }
  }
  await next();
});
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
  const removed = tx(() => {
    const rows = db().prepare("SELECT id FROM tasks WHERE deleted_at IS NOT NULL").all() as { id: string }[];
    const dropTags = db().prepare("DELETE FROM task_tags WHERE task_id = ?");
    const dropReminders = db().prepare("DELETE FROM task_reminders WHERE task_id = ?");
    for (const row of rows) {
      dropTags.run(row.id);
      dropReminders.run(row.id);
    }
    db().prepare("DELETE FROM tasks WHERE deleted_at IS NOT NULL").run();
    return rows.length;
  });
  return c.json({ ok: true, removed });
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
