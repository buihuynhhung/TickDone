import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { db } from "./db.js";
import { selfTest } from "./dates.js";
import { icsSelfTest } from "./ics.js";
import { repeatSelfTest } from "./repeat.js";

selfTest();
icsSelfTest();
repeatSelfTest();
db();

const port = Number(process.env.PORT ?? 8797);
serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, () => {
  console.log(`api http://127.0.0.1:${port}`);
});
