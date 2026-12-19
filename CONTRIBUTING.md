# Contributing to TickDone

Thanks for taking the time to help! Bug reports, ideas and pull requests are all welcome.

## Reporting bugs and ideas

Open an [issue](https://github.com/buihuynhhung/TickDone/issues/new/choose) and pick **Bug report** or **Feature request**. For bugs, include the steps to reproduce, your OS, Node.js version and browser.

## Setting up

You need Node.js 22.13 or newer.

```bash
git clone https://github.com/buihuynhhung/TickDone.git
cd TickDone
npm install
npm run dev        # API on :8797, web app on http://127.0.0.1:5173
```

To work on a throwaway database instead of your own data, point `TICKDONE_DB` at another file:

```bash
TICKDONE_DB=/tmp/tickdone-dev.db npm run dev
```

## Project layout

| Path | Contents |
|---|---|
| `server/src/` | Hono API, SQLite access, MCP server and the self-tests (`*SelfTest.ts`, `check.ts`) |
| `web/src/views/` | One file or folder per page (Tasks, Calendar, Timeline, Habits, Focus, ...) |
| `web/src/components/` | Shared React components |
| `web/src/store.tsx` | Client state and API calls |

## Before you open a pull request

Run the same checks CI runs:

```bash
npm run typecheck
npm run typecheck -w server
npm run check
```

`npm run check` uses a temporary database, so it never touches `data/tickdone.db`.

Then:

1. Create a branch from `main`.
2. Keep the change focused: one fix or feature per pull request.
3. Add or extend a self-test in `server/src/` when you change server behaviour.
4. For UI changes, add before and after screenshots to the pull request.
5. Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md).

## Code style

- TypeScript everywhere, strict mode, no `any` unless there is no way around it.
- Keep the database the single source of truth: schema changes must migrate older databases in place.
- The app is local-first: do not add network calls to third-party services.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
