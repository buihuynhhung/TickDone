# TickDone

Local task manager in the shape of TickTick: lists, tags, subtasks, recurring
tasks, multiple reminders, calendar, kanban, timeline, Eisenhower matrix, habits,
focus timer, countdowns and note lists. One user, one machine, SQLite file.

## Requirements

- Node.js >= 22.5 (uses `node:sqlite`)
- Windows, macOS or Linux

## Run (development)

```powershell
npm install
npm run dev
```

- Web: http://127.0.0.1:5173
- API: http://127.0.0.1:8797

`npm run dev` starts Vite and the API together. The API port can be changed with
`PORT`; Vite proxies `/api` to the same port, so the browser only talks to
`http://127.0.0.1:5173`.

The API only answers requests whose Host is `127.0.0.1`, `localhost` or `::1`
(add names with `TICKDONE_HOSTS`), whose browser Origin is the API itself or the
Vite dev server (`TICKDONE_ORIGIN`), and whose writes carry JSON. This keeps other
web pages open in the same browser from reaching your data.

## Run (built bundle)

```powershell
npm run build     # typecheck + vite build into web/dist
npm start         # API serves web/dist on http://127.0.0.1:8797
```

The API serves the bundle only when `web/dist/index.html` exists, so run
`npm run build` once before `npm start`.

## Data

- Database: `data/tickdone.db` (SQLite, WAL). WAL lets the app and the MCP server
  use the file at the same time.
- Override with `TICKDONE_DB=/path/to/file.db` — used by the tests and useful for
  a throwaway copy.
- Back up by copying `tickdone.db`, `tickdone.db-wal`, and `tickdone.db-shm` while
  the server is stopped. The `-wal` and `-shm` files are absent when nothing is
  connected.

## Subscribed calendars

The calendar view can show Google Calendar events next to tasks. TickDone reads
the feed's iCal address, so no Google sign-in is stored and the events still
render from the cached copy when Google is unreachable.

1. Google Calendar → Settings → pick the calendar → *Secret address in iCal
   format* → copy the address.
2. TickDone → Calendar → **+ Add** under Calendars → paste the address, pick a
   colour, add.

The feed is kept in the `calendars` table of the same SQLite file and refreshed
at most every 15 minutes (or immediately with ⟳ in the Calendars dialog). Events
are read-only and drawn with a dashed edge; uncheck a calendar to hide it, click
its colour dot to pick another colour. Any `.ics` or `webcal://` address works,
including public holiday calendars. A
Google "secret address" is a bearer token: anyone holding it can read that
calendar, so it stays in the local database and is never sent anywhere else.

## Timeline

The Timeline view is TickTick's light Gantt: every dated task is a horizontal
bar, one row per task, grouped by list. Its icon sits directly under Tasks in
the rail. The list name is written down the left edge of its group, rotated,
with the list's colour on the edge and the number of tasks on screen.

- **Week** and **Month** in the header switch between one week (Monday to
  Sunday) and one calendar month (the 1st to its last day). **‹ / Today / ›**
  move the window by a week or a month. The week or month is stretched to fill
  the pane, so the whole range is always on screen without sideways scrolling.
- A bar runs from the task's start date to its end date. Drag the body to move
  the whole task and keep its length; drag either edge to change the duration.
  A timed task keeps its time of day, an all-day task stays on whole days.
- Click a bar to open the task panel. A bar that starts before or ends after the
  window is clipped at the edge, with the square corner marking the cut.
- Click a date in an **＋ Add task** row to create a task on that day; the small
  form takes the title and Enter adds it.
- Tasks without a date wait in **Schedule Tasks** on the right. Drag one onto
  the grid to schedule it for a single day, or click it to edit.
- The list picker in the header narrows the grid and the panel to one list;
  **All lists** shows every task list at once. Completed bars stay visible,
  dimmed and struck through, like in the calendar.

## Focus

The Focus page follows TickTick's layout: the ring timer in the middle, the day
panel on the right.

- The right panel opens with **Overview** — Today's Pomos, Today's Focus, Total
  Pomos, Total Focus Duration — followed by the day timeline and the Focus Note.

- **Pomo** counts down the focus length, **Stopwatch** counts up. The mode switch
  is locked while a session is open.
- A session row is created on Start and closed on Stop; a sitting under one minute
  is discarded. A session still open on reload resumes, one left open past its
  target is banked at the full length, and one from another day is dropped.
- When a pomo lands: **Relax** starts the break, **Skip** opens the next sitting,
  **Exit** returns to the timer. Every `Long break after` pomos the break is the
  long one.
- The pill above the timer links a task from Today to the session, so the timeline
  block and the statistics carry its title.
- **Focus Note** saves to the selected session 600 ms after typing stops;
  **⋯ → Edit Focus Duration** corrects a record and **Statistics** shows 7/30-day
  totals plus the last 20 sittings.
- Focus length, short/long break and the auto-start switches live in **⋯ → Focus
  Settings** and are kept per browser in `localStorage`.

## Countdown

The Countdown page follows TickTick's card wall: icon + title, a large serif
number and "Days until …" underneath.

- Click the number to cycle days → weeks → months. The choice is stored per
  countdown.
- A past date without a repeat counts up in green ("Days since …"); **Every year**
  rolls the target to its next occurrence instead.
- Hover a card for **Pin** and **⋯**. The menu holds Edit, Style, Archive and
  Delete. Pinned cards stay first; upcoming dates sort before past ones.
- **Style** offers nine gradients, a custom colour and eight number colours for
  the plain card. The foreground switches to dark automatically on light custom
  colours.
- The **Image** tab holds nine photo presets in `web/public/countdown/`, or you
  can upload a photo from the device. Uploads are resized to 1600 px, compressed
  to JPEG and stored as a data URL beside the countdown; a scrim keeps the title
  and date readable on the photo.
- Click the card (not the number) to open the full-window countdown with its note
  and Style button. **⋯ → Archived countdowns** lists archived cards, where the
  menu restores or deletes them.

The `countdowns` table carries `icon`, `note`, `style`, `image`, `pinned`,
`unit`, `repeat`, `type` and `archived_at` alongside the title and target date;
older databases are migrated in place.

## Habits

The Habit page is a week board with TickTick's detail pane beside it.

- Rows are grouped by section (Morning, Afternoon, Evening, Others). Each shows
  the icon, name, lifetime check-ins, the current streak and one circle per day
  of the last seven days. A circle checks the day in or undoes it; the row opens
  the habit.
- The strip above the rows carries the weekday, the date and a ring with the
  share of habits already checked in that day.
- The detail pane is 36% of the window (a full-width overlay behind a back arrow
  below 900 px). It holds the four stat cards — monthly check-ins, lifetime
  check-ins, the monthly rate and the streak — the month calendar and the Habit
  Log. Click the streak card to flip it to the best streak.
- Days in the calendar toggle a check-in, including the neighbouring-month days
  that pad the grid. Next month stays disabled: a habit has no future to check yet.
- Habit Log lists the check-in thoughts of the visible month; **+** writes one
  for a day and clicking a thought edits it. Saving an empty thought drops the
  note and keeps the check-in.
- **⋯** in the detail header edits the habit (name, section, icon, colour) or
  deletes it; Delete asks for a second click.
- A streak runs to today, or to yesterday while today is still unchecked, so the
  number does not reset every morning.
- `habit_logs` gained a `note` column; older databases are migrated in place.
  `GET /api/habits/:id?month=YYYY-MM` returns the stats, the whole-week month
  grid and the thoughts the pane draws.

## Statistics

The avatar at the top of the rail opens a small menu with **Profile** and
**Statistics** (TickTick keeps it in the same place). `#/statistics` is a
full-width page with its own header, the three tabs and a **Done** button that
returns to the view you came from.

- **Overview** repeats TickTick's layout: the task/completed/list/day strip with
the productivity line, the six-number Overview card, My Achievement Score, the
four curves (completion, completion rate, pomo, focused duration), and the
Weekly Habit Status rings. The **Day / Week / Month** pill on each curve redraws
it as 7 days, 6 weeks or 6 months.
- **Task** has a Daily/Weekly/Monthly period with **‹ date ›**, the completed and
completion-rate figures with their change against the previous period, the
Completion Rate Distribution donut and Classified Completion Statistics
switchable between List, Priority and Tag.
- **Focus** mirrors TickTick's focus report: the four-number Overview, the
Details donut (day/week/month), the Focus Record list, the Trends bars with the
daily average, and the week Timeline heat grid.
- Everything is read from the local database through `GET /api/stats?range=day|week|month&anchor=YYYY-MM-DD`.
  The "more productive than N%" line compares the last 30 days of completions
  against a fixed benchmark curve in `server/src/stats.ts`; a local app has no
  population of users to rank against, so the number is deterministic, not
  sampled.
- The achievement score is local too: `completed × 3 + pomos × 2 + 10-minute
  blocks of focus + habit check-ins`, summed over the last seven days.

## Account page

`#/user` (menu: **Profile**) is TickTick's Settings → Account panel rebuilt as a
page: the section list on the left, the account pane on the right.

- **Account** shows the avatar, name, email and member-since date. Click the
  avatar to upload a photo (resized to 192 px and stored in the database) or
  pick an emoji; click the name or email to edit it inline, Enter saves and Esc
  cancels. Below it: tasks completed, focus time, habits, lists and a shortcut
  to Statistics.
- **Appearance** holds the accent colour (it repaints `--blue` immediately) and
  a **Reduce motion** switch on top of the system preference.
- **Data** lists what the database holds and **Export** downloads one JSON file
  with every table (`GET /api/profile/export`). Import is deliberately not
  offered: a half-applied restore is worse than a file you can inspect first.
- **About** has the app mark, a one-line description, the data-file path and
  another Statistics shortcut.
- `GET /api/profile` returns the profile and counts; `PATCH /api/profile` saves
  any of name, email, avatar, emoji, accent and reduceMotion.

## Note lists

A list is either a **Task List** or a **Note List**. The type is chosen in **+ New
list → List type**, the same split TickTick makes; it is fixed afterwards and the
edit dialog shows it read-only.

- A Note List opens as a notes page instead of a task board, and the sidebar
  counts notes rather than tasks. Notes cannot be completed, scheduled or
  prioritised, and tasks cannot be added to a note list.
- A list created as a Note List without an emoji gets the note icon, so the two
  list types stay distinguishable in the sidebar.
- **+ Add note** creates a note and opens the editor. On an empty list, the
  Meeting note / Reading note / Weekly review templates start with Markdown
  headings.
- The editor saves 700 ms after typing stops and flushes on the way out, so
  nothing is dropped when navigating away. Pin keeps a note at the top of the
  list; **Delete** needs a second click before the note is removed.
- Notes live in the `notes` table and the type in `lists.type`; older databases
  are migrated in place, with every existing list becoming a task list.

## MCP

An MCP server exposes TickDone to a local assistant: read today's tasks, answer
from lists and notes, and create or complete tasks. It speaks stdio. When the
API is already running on `http://127.0.0.1:8797` it calls that process, so
there is one writer. When the API is stopped it opens `data/tickdone.db` itself.
Point it at another API with `TICKDONE_API`.

Grok picks the server up from `.grok/config.toml`. The launch directory is set
there, so the host does not depend on its own working directory. A session
that was already open when this file appeared keeps the server disabled until
you start a new session. In `/mcps`, highlight `tickdone` and press Space.
The launch command, from the repo root, is:

```powershell
npm run mcp
```

The process waits on stdin. A host owns that process; running it in a terminal
only prints `tickdone MCP server on stdio` and then sits there.

Tools: `overview`, `list_tasks`, `get_task`, `create_task`, `update_task`,
`complete_task`, `delete_task`, `restore_task`, `create_list`, `list_notes`,
`create_note`, `update_note`. The `briefing` prompt asks for a daily summary.
Dates are local `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`.

For Cursor or Claude Code, the same command is a stdio server named `tickdone`
with args `tsx`, `server/src/mcp.ts`, and the working directory set to this repo.

## Checks

```powershell
npm run check                 # date, repeat, countdown, habit, task, note and MCP self-tests
npm run typecheck             # web
npm run typecheck -w server   # server
```

`npm run check` writes only to a temporary database (`TICKDONE_DB` is set inside
the test), so it never touches `data/tickdone.db`.
The checks pin the time zone to `Asia/Ho_Chi_Minh` (the zone the calendar
fixtures are written for); override with `TICKDONE_TEST_TZ`.

## Notes on behaviour

- Reminders are stored per task as either an offset from the start time (for
  example "15 minutes before") or an absolute stamp. Offsets survive a repeated
  task's next occurrence; absolute reminders shift with the occurrence.
- A list name may begin with an emoji. It is split into the list's icon column on
  save, so the sidebar renders the icon once ("🏡 Family", not "📁 🏡 Family").
- Every list (Inbox included) owns its Kanban columns, seeded as To do / Doing /
  Done. Rename or add columns on the board; custom lists and Inbox use these
  columns, while All / Today / Tomorrow / Next 7 Days keep the date buckets.
- A reminder more than 12 hours overdue is marked missed instead of firing when
  the app opens.
- The API only accepts cross-origin calls from `http://127.0.0.1:5173` and
  `http://localhost:5173`; set `TICKDONE_ORIGIN` to a comma-separated list to
  change that.
