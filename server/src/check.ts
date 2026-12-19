// Must stay the first import: the fixtures are written for one time zone, so
// the checks pin it instead of depending on the machine's setting.
import "./testZone.js";
import { selfTest } from "./dates.js";
import { countdownSelfTest } from "./countdownSelfTest.js";
import { habitSelfTest } from "./habitSelfTest.js";
import { icsSelfTest } from "./ics.js";
import { mcpSelfTest } from "./mcpSelfTest.js";
import { noteSelfTest } from "./noteSelfTest.js";
import { repeatSelfTest } from "./repeat.js";
import { taskSelfTest } from "./taskSelfTest.js";

selfTest();
icsSelfTest();
repeatSelfTest();
await countdownSelfTest();
await habitSelfTest();
await taskSelfTest();
await noteSelfTest();
await mcpSelfTest();

console.log("date rules ok");
console.log("calendar rules ok");
console.log("countdown rules ok");
console.log("habit rules ok");
console.log("task rules ok");
console.log("note rules ok");
console.log("mcp rules ok");
