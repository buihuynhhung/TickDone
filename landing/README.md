# TickDone landing page

This standalone Astro site uses Tailwind and the sample screenshots in `../docs/screenshots/`. The English page lives at `/` and the Vietnamese version at `/vi/`. Edit both translations in `src/content.ts`.

Use Node.js 22.23.4 or later and run the following from the repository root.

```sh
cd landing
npm ci
npm run dev
```

Run `npm run build` to produce `landing/dist/` and `npm run preview` to check the build. Set `SITE_URL` at build time if the public origin changes.

Vercel builds [tickdone.vercel.app](https://tickdone.vercel.app/) automatically on each push to `main` in `buihuynhhung/TickDone`. The `tickdone` project runs `npm ci` and `npm run build` in `landing/` with Node.js 24 and publishes only `dist/`. Keep access to files outside the root directory enabled so Astro can import the screenshots from `docs/screenshots/`. The site needs no database or TickDone API.
