# TickDone landing page

This standalone Astro site uses Tailwind and the sample screenshots in `../docs/screenshots/`. The English page lives at `/` and the Vietnamese version at `/vi/`. Edit both translations in `src/content.ts`.

Use Node.js 22.23.4 or later and run the following from the repository root.

```sh
cd landing
npm ci
npm run dev
```

Run `npm run build` to produce `landing/dist/` and `npm run preview` to check the build. Set `SITE_URL` at build time if the public origin changes.

The production site at [tickdone.vercel.app](https://tickdone.vercel.app/) uses a static upload of the contents of `landing/dist/` to the Vercel project `tickdone`. Rebuild and publish those files after changing the site. The deployment does not require a database or the TickDone API.
