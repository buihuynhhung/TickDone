<div align="center">

# ✅ TickDone

**A fast, private, all-in-one planner that runs entirely on your own machine.**

Tasks, calendar, kanban, timeline, Eisenhower matrix, habits, focus timer, countdowns and notes:
one app, one SQLite file, no account and no cloud.

[Website](https://tickdone.vercel.app/) · English · [Tiếng Việt](README.vi.md)

[![CI](https://github.com/buihuynhhung/TickDone/actions/workflows/ci.yml/badge.svg)](https://github.com/buihuynhhung/TickDone/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522.13-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-ready-8A2BE2)

</div>

<p align="center">
  <img src="docs/screenshots/today.png" alt="Today board with tasks and habits" width="100%">
</p>

<table>
  <tr>
    <td><img src="docs/screenshots/calendar.png" alt="Calendar"></td>
    <td><img src="docs/screenshots/timeline.png" alt="Timeline"></td>
  </tr>
  <tr>
    <td align="center"><sub>Calendar</sub></td>
    <td align="center"><sub>Timeline</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/habits.png" alt="Habits"></td>
    <td><img src="docs/screenshots/focus.png" alt="Focus timer"></td>
  </tr>
  <tr>
    <td align="center"><sub>Habits</sub></td>
    <td align="center"><sub>Focus timer</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/countdown.png" alt="Countdowns"></td>
    <td><img src="docs/screenshots/statistics.png" alt="Statistics"></td>
  </tr>
  <tr>
    <td align="center"><sub>Countdowns</sub></td>
    <td align="center"><sub>Statistics</sub></td>
  </tr>
</table>

<p align="center"><sub>Screenshots use sample data.</sub></p>

---

## Why TickDone?

- **Local-first.** Your data lives in one SQLite file on your disk. Nothing is synced, tracked or sent anywhere.
- **Everything in one place.** The productivity tools you normally spread across five apps, in one clean interface inspired by TickTick.
- **Works offline.** No sign-in, no server to pay for. Subscribed calendars keep rendering from cache when you are offline.
- **AI-ready.** A built-in [MCP](https://modelcontextprotocol.io) server lets assistants such as Claude Code or Cursor read your day and create or complete tasks for you.
- **Secure by default.** The API only answers local hosts, rejects foreign browser origins and accepts JSON writes only, so other web pages cannot reach your data.

## Features

| | Feature | Highlights |
|---|---|---|
| 📋 | **Tasks** | Lists and tags, subtasks, priorities, recurring tasks, multiple reminders, trash with restore |
| 📅 | **Calendar** | Tasks next to subscribed Google Calendar or any `.ics` / `webcal://` feed |
| 🗂️ | **Kanban** | Per-list columns (To do / Doing / Done), rename or add your own, drag and drop |
| 📊 | **Timeline** | Gantt-style week and month view; drag to move, drag edges to resize |
| 🎯 | **Eisenhower matrix** | Sort work by urgency and importance |
| 🔁 | **Habits** | Weekly board, streaks, month calendar, check-in thoughts |
| ⏱️ | **Focus** | Pomodoro and stopwatch, linked tasks, focus notes, daily timeline |
| ⏳ | **Countdowns** | Days until or since, yearly repeat, gradients or photo backgrounds |
| 📝 | **Note lists** | Markdown notes with autosave, pinning and templates |
| 📈 | **Statistics** | Completion, focus and habit trends, achievement score |
| 👤 | **Profile** | Avatar, accent colour, reduce motion, one-click JSON export |
| 🤖 | **MCP server** | Let an AI assistant read and manage your tasks and notes |

## Quick start

**Requirements:** Node.js **22.13 or newer** (TickDone uses the built-in `node:sqlite`). Works on Windows, macOS and Linux.

```bash
git clone https://github.com/buihuynhhung/TickDone.git
cd TickDone
npm install
npm run dev
```

Then open **http://127.0.0.1:5173**.

`npm run dev` starts the API (port `8797`) and the Vite dev server together. Vite proxies `/api` to the API, so the browser only ever talks to port `5173`.

### Production build

```bash
npm run build   # typecheck + build the web app into web/dist
npm start       # the API serves web/dist at http://127.0.0.1:8797
```

The API serves the bundle only when `web/dist/index.html` exists, so run `npm run build` once before `npm start`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the API and the web app with live reload |
| `npm run build` | Typecheck and build the web app |
| `npm start` | Serve the built app and the API on one port |
| `npm run mcp` | Start the MCP server on stdio |
| `npm run check` | Run the date, repeat, countdown, habit, task, note and MCP self-tests |
| `npm run typecheck` | Typecheck the web app (`-w server` for the server) |

## Configuration

All settings are optional environment variables.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8797` | API port. Vite proxies to the same port. |
| `TICKDONE_DB` | `data/tickdone.db` | Path of the SQLite database |
| `TICKDONE_HOSTS` | `127.0.0.1`, `localhost`, `::1` | Extra Host names the API accepts |
| `TICKDONE_ORIGIN` | `http://127.0.0.1:5173`, `http://localhost:5173` | Comma-separated browser origins allowed to call the API |
| `TICKDONE_API` | `http://127.0.0.1:8797` | API the MCP server calls when it is running |
| `TICKDONE_TEST_TZ` | `Asia/Ho_Chi_Minh` | Time zone pinned by `npm run check` |

## Your data

- Everything is stored in `data/tickdone.db` (SQLite in WAL mode, so the app and the MCP server can use it at the same time).
- **Back up** by copying `tickdone.db`, `tickdone.db-wal` and `tickdone.db-shm` while the server is stopped. The `-wal` and `-shm` files are absent when nothing is connected.
- **Export** everything as a single JSON file from **Profile → Data → Export** (`GET /api/profile/export`).
- Older databases are migrated in place when a new version adds columns.

## AI assistant integration (MCP)

TickDone ships an MCP server so a local assistant can read today's tasks, answer from your lists and notes, and create or complete tasks.

It speaks stdio. When the API is running it goes through the API, so there is a single writer; when the API is stopped it opens the database directly.

Register it in your MCP host (Claude Code, Cursor and others) as a stdio server named `tickdone`:

```json
{
  "mcpServers": {
    "tickdone": {
      "command": "npx",
      "args": ["tsx", "server/src/mcp.ts"],
      "cwd": "/path/to/TickDone"
    }
  }
}
```

Or launch it from the repo root with `npm run mcp`. The process then waits on stdin for its host, so running it by hand only prints `tickdone MCP server on stdio`.

**Tools:** `overview`, `list_tasks`, `get_task`, `create_task`, `update_task`, `complete_task`, `delete_task`, `restore_task`, `create_list`, `list_notes`, `create_note`, `update_note`
**Prompt:** `briefing` asks for a daily summary.
Dates are local `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`.

## Tech stack

- **Web:** React 19, TypeScript, Vite 7, date-fns
- **API:** Hono on Node.js, Zod validation
- **Storage:** SQLite through Node's built-in `node:sqlite`
- **AI:** Model Context Protocol server and client SDKs

```
TickDone/
├── server/src/   API, database, MCP server and self-tests
├── web/src/      React app: shell, views and components
├── web/public/   Static assets (countdown photo presets)
└── data/         Your local SQLite database (git-ignored)
```

## Feature guide

<details>
<summary><b>📅 Subscribed calendars</b></summary>

The calendar view can show Google Calendar events next to your tasks. TickDone reads the feed's iCal address, so no Google sign-in is stored.

1. Google Calendar → **Settings** → pick the calendar → **Secret address in iCal format** → copy it.
2. TickDone → **Calendar** → **+ Add** under Calendars → paste the address, pick a colour, add.

Feeds refresh at most every 15 minutes (or immediately with ⟳). Events are read-only and drawn with a dashed edge; uncheck a calendar to hide it or click its dot to recolour it. Any `.ics` or `webcal://` address works, including public holiday calendars.

> A Google "secret address" is a bearer token: anyone holding it can read that calendar. TickDone keeps it in the local database and never sends it anywhere else.

</details>

<details>
<summary><b>📊 Timeline</b></summary>

Every dated task is a horizontal bar, one row per task, grouped by list.

- **Week** and **Month** switch the range; **‹ / Today / ›** move it. The range always fits the pane, so there is no sideways scrolling.
- Drag a bar to move the task, or drag an edge to change its duration. Timed tasks keep their time of day.
- Click a bar to open the task. Click a date in an **＋ Add task** row to create a task on that day.
- Undated tasks wait in **Schedule Tasks** on the right; drag one onto the grid to schedule it.
- The list picker narrows everything to one list. Completed bars stay visible, dimmed and struck through.

</details>

<details>
<summary><b>⏱️ Focus</b></summary>

- **Pomo** counts down, **Stopwatch** counts up. The mode is locked while a session runs.
- Sessions under one minute are discarded. An open session resumes after a reload; one left past its target is saved at full length.
- When a pomo ends: **Relax** starts the break, **Skip** starts the next one, **Exit** returns to the timer. Every *Long break after* pomos the break is the long one.
- Link a task from Today so the timeline and statistics carry its title.
- **Focus Note** autosaves; **⋯ → Edit Focus Duration** corrects a record. Lengths and auto-start live in **⋯ → Focus Settings** (stored per browser).

</details>

<details>
<summary><b>⏳ Countdowns</b></summary>

- Click the number to cycle days → weeks → months.
- Past dates count up in green ("Days since …"), or roll forward with **Every year**.
- Hover a card to **Pin** it or open **⋯** (Edit, Style, Archive, Delete).
- **Style** offers nine gradients, a custom colour, number colours, nine photo presets or your own photo (resized to 1600 px and stored locally).
- Click a card to open the full-window view with its note. Archived cards live under **⋯ → Archived countdowns**.

</details>

<details>
<summary><b>🔁 Habits</b></summary>

- Rows are grouped into Morning, Afternoon, Evening and Others, each with lifetime check-ins, the current streak and the last seven days.
- The detail pane shows monthly and lifetime check-ins, the monthly rate and the streak (click it for the best streak), plus a month calendar and the Habit Log.
- Click any past day to toggle a check-in, and add a thought to it.
- A streak runs to today, or to yesterday while today is still unchecked, so it does not reset every morning.

</details>

<details>
<summary><b>📈 Statistics</b></summary>

Open it from the avatar menu at the top of the rail.

- **Overview:** totals, a productivity line, the achievement score, four trend curves (Day / Week / Month) and weekly habit rings.
- **Task:** completed and completion rate per day, week or month, with breakdowns by list, priority and tag.
- **Focus:** overview, details donut, focus records, trends and a weekly heat grid.

All numbers come from your local database. The "more productive than N%" line compares your last 30 days with a fixed benchmark curve, and the achievement score is `completed × 3 + pomos × 2 + 10-minute focus blocks + habit check-ins` over the last seven days.

</details>

<details>
<summary><b>📝 Note lists</b></summary>

- Choose **Task List** or **Note List** when creating a list; the type is fixed afterwards.
- A note list opens as a notes page. Notes cannot be completed or scheduled, and tasks cannot be added to it.
- Start from the Meeting note, Reading note or Weekly review template. The editor autosaves, and pinned notes stay on top.

</details>

<details>
<summary><b>💡 Behaviour notes</b></summary>

- Reminders are either an offset from the start time ("15 minutes before") or an absolute time. Offsets follow a recurring task to its next occurrence.
- A reminder more than 12 hours overdue is marked missed instead of firing when the app opens.
- A list name may start with an emoji; it becomes the list's icon ("🏡 Family").
- Every list, Inbox included, owns its kanban columns. All / Today / Tomorrow / Next 7 Days use date buckets instead.

</details>

## Testing

```bash
npm run check                 # self-tests (uses a temporary database)
npm run typecheck             # web
npm run typecheck -w server   # server
```

`npm run check` sets `TICKDONE_DB` to a temporary file, so it never touches your real data.

## Contributing

Bug reports, ideas and pull requests are welcome. Read the [contributing guide](CONTRIBUTING.md) to get set up, and see the [changelog](CHANGELOG.md) for what has changed.

## License

TickDone is released under the [MIT License](LICENSE).

---

<div align="center">
Made for people who want their planner to stay on their own computer.
</div>
