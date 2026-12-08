// Starts the real MCP server as a separate process and talks to it over stdio, like Claude Code does.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";

const client = new Client({ name: "test", version: "1.0.0" });

beforeAll(async () => {
  const server = fileURLToPath(new URL("../mcp/server.ts", import.meta.url));
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], stderr: "pipe" }));
}, 20_000);

afterAll(() => client.close());

type Result = { content: { type: string; text?: string; data?: string }[]; isError?: boolean };
const call = (name: string, args: Record<string, unknown> = {}) => client.callTool({ name, arguments: args }) as Promise<Result>;

test("lists the 8 tools", async () => {
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual(
    ["dump_memory", "load_rom", "press_key", "read_registers", "run_frames", "run_until", "screenshot_display", "step"].sort(),
  );
});

test("load, run, then screenshot as text and PNG", async () => {
  expect((await call("load_rom", { rom: "IBM logo" })).content[0].text).toMatch(/Loaded IBM logo/);
  expect((await call("run_until", { pc: "0x228" })).content[0].text).toMatch(/Stopped at 228/);
  const shot = await call("screenshot_display");
  expect(shot.content[0].text).toContain("########");
  expect(shot.content[1].type).toBe("image");
  expect(Buffer.from(shot.content[1].data!, "base64").subarray(1, 4).toString()).toBe("PNG");
});

test("addresses are hex strings; a plain number is refused, since 330 could mean either", async () => {
  await call("load_rom", { rom: "IBM logo" });
  expect((await call("dump_memory", { address: "200", length: 2 })).content[0].text).toBe("200: 00 E0");
  expect((await call("dump_memory", { address: "0x200", length: 2 })).content[0].text).toBe("200: 00 E0");
  // In the bug hunt, Claude sent address: 330 meaning hex, and got memory from decimal 330 (0x14A).
  const r = await call("dump_memory", { address: 330, length: 2 });
  expect(r.isError).toBe(true);
  expect(r.content[0].text).toMatch(/hex string/);
  expect(r.content[0].text).toMatch(/"330"/);
});

test("mistakes come back as errors Claude can read, not crashes", async () => {
  const r = await call("load_rom", { rom: "nope" });
  expect(r.isError).toBe(true);
  expect(r.content[0].text).toMatch(/No ROM called "nope"/);
});
