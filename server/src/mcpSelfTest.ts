import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { formatDay } from "./dates.js";
import { createTickdoneServer } from "./mcp.js";

type ToolResult = { content: { type: string; text?: string }[]; isError?: boolean };

function payload(result: ToolResult): Record<string, unknown> {
  assert.equal(result.isError, undefined);
  const text = result.content[0]?.text ?? "";
  return JSON.parse(text) as Record<string, unknown>;
}

/**
 * Drives the MCP server in-process against a scratch database. TICKDONE_MCP_LOCAL
 * keeps the test off the live API, so a running TickDone on port 8797 is untouched.
 */
export async function mcpSelfTest(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tickdone-mcp-"));
  process.env.TICKDONE_MCP_LOCAL = "1";
  process.env.TICKDONE_DB = path.join(dir, "test.db");
  const { resetDb } = await import("./db.js");
  resetDb();

  const server = createTickdoneServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "tickdone-check", version: "1.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  try {
    const tools = await client.listTools();
    for (const name of ["overview", "list_tasks", "get_task", "create_task", "complete_task", "list_notes"]) {
      assert.ok(tools.tools.some((tool) => tool.name === name), name);
    }

    const today = formatDay(new Date());
    const created = payload(
      (await client.callTool({
        name: "create_task",
        arguments: { title: "Buy milk", priority: "high", tags: ["errand"], startAt: today, notes: "oat if they have it" },
      })) as ToolResult,
    );
    assert.equal(created.title, "Buy milk");
    assert.equal(created.priority, "high");
    assert.deepEqual(created.tags, ["errand"]);
    const id = String(created.id);

    const board = payload((await client.callTool({ name: "list_tasks", arguments: { view: "today" } })) as ToolResult);
    const tasks = board.tasks as { title: string }[];
    assert.ok(tasks.some((task) => task.title === "Buy milk"));

    const got = payload((await client.callTool({ name: "get_task", arguments: { id } })) as ToolResult);
    assert.equal(got.notes, "oat if they have it");

    const renamed = payload(
      (await client.callTool({ name: "update_task", arguments: { id, title: "Buy oat milk" } })) as ToolResult,
    );
    assert.equal(renamed.title, "Buy oat milk");

    const done = payload((await client.callTool({ name: "complete_task", arguments: { id } })) as ToolResult);
    assert.ok(done.completedAt);

    const open = payload((await client.callTool({ name: "list_tasks", arguments: { view: "today" } })) as ToolResult);
    assert.equal((open.tasks as { id: string }[]).some((task) => task.id === id), false);

    const trashed = payload((await client.callTool({ name: "delete_task", arguments: { id } })) as ToolResult);
    assert.ok(trashed.deletedAt);
    const restored = payload((await client.callTool({ name: "restore_task", arguments: { id } })) as ToolResult);
    assert.equal(restored.deletedAt, null);

    const blank = (await client.callTool({ name: "create_task", arguments: { title: "   " } })) as ToolResult;
    assert.equal(blank.isError, true);

    await client.callTool({ name: "create_list", arguments: { name: "Journal", type: "note" } });
    const note = payload(
      (await client.callTool({
        name: "create_note",
        arguments: { list: "Journal", title: "Standup", content: "Shipped the MCP server" },
      })) as ToolResult,
    );
    assert.equal(note.title, "Standup");
    const notes = payload((await client.callTool({ name: "list_notes", arguments: { q: "MCP" } })) as ToolResult);
    assert.equal(notes.total, 1);

    const summary = payload((await client.callTool({ name: "overview" })) as ToolResult);
    assert.equal(summary.now, today);
    assert.ok(Array.isArray(summary.lists));
  } finally {
    await client.close();
    await server.close();
    resetDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
