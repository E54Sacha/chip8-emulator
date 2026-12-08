// MCP server: lets Claude load a ROM, run it, and look inside the CPU, on the same core as the page.
// Run with `node mcp/server.ts` (Node 23.6+ runs TypeScript directly). Claude Code starts it from .mcp.json.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { ROMS } from "../src/roms.ts";
import { Debugger } from "./debugger.ts";

const machine = new Debugger();
const server = new McpServer({ name: "chip8", version: "0.1.0" });

/**
 * An address, written as a hex string ("2B7" or "0x2B7"). A plain number is refused: in the bug hunt, Claude
 * sent 330 meaning hex and silently got decimal 330 (0x14A) instead.
 */
const hexAddress = z.union([z.string(), z.number()]).transform((v, ctx) => {
  if (typeof v === "number") {
    ctx.addIssue({ code: "custom", message: `Give the address as a hex string, like "${v}" or "0x${v}", not the number ${v} (decimal ${v} would be 0x${v.toString(16).toUpperCase()}).` });
    return z.NEVER;
  }
  if (!/^(0x)?[0-9a-f]+$/i.test(v)) {
    ctx.addIssue({ code: "custom", message: `"${v}" is not hex. Use hex digits, like "2B7" or "0x2B7".` });
    return z.NEVER;
  }
  return parseInt(v.replace(/^0x/i, ""), 16);
});

/** A CHIP-8 key: 0 to 15 as a number, or one hex digit as a string ("A"). Not ambiguous, so both are fine. */
const key = z
  .union([z.number().int(), z.string().regex(/^(0x)?[0-9a-f]$/i, "one hex digit, 0 to F")])
  .transform((v) => (typeof v === "number" ? v : parseInt(v.replace(/^0x/i, ""), 16)));

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

/** Turns a Debugger call into a tool result; its errors become messages Claude can act on. */
function tool(run: () => string | Content[]) {
  try {
    const out = run();
    return { content: typeof out === "string" ? [{ type: "text" as const, text: out }] : out };
  } catch (e) {
    return { content: [{ type: "text" as const, text: (e as Error).message }], isError: true };
  }
}

const romNames = ROMS.map((r) => `"${r.title}"`).join(", ");

server.registerTool(
  "load_rom",
  {
    title: "Load a ROM",
    description: `Load a CHIP-8 program and restart the machine. Bundled ROMs (by title or file name): ${romNames}. A path to a .ch8 file also works. Calling it again restarts the program.`,
    inputSchema: { rom: z.string().describe('ROM title, file name, or path, e.g. "Br8kout" or "3-corax+.ch8"') },
    annotations: { destructiveHint: false, openWorldHint: false },
  },
  ({ rom }) => tool(() => machine.loadRom(rom)),
);

server.registerTool(
  "step",
  {
    title: "Step",
    description:
      "Run instructions one at a time (like the page's Step button) and report what ran, which registers changed, and the next instruction. Timers only tick when a draw makes the CPU wait for the next frame; use run_frames for game-speed time.",
    inputSchema: { count: z.number().int().min(1).max(10_000).default(1).describe("How many instructions") },
  },
  ({ count }) => tool(() => machine.step(count)),
);

server.registerTool(
  "run_frames",
  {
    title: "Run frames",
    description: "Run the program at game speed for some 60 Hz frames (the ROM's instructions per frame, then a timer tick). 60 frames = 1 second of game time.",
    inputSchema: { frames: z.number().int().min(1).max(36_000).describe("How many frames, 60 per second") },
  },
  ({ frames }) => tool(() => machine.runFrames(frames)),
);

server.registerTool(
  "run_until",
  {
    title: "Run until (breakpoint)",
    description:
      'Run at game speed until the next instruction is at an address, or matches an opcode pattern (4 hex digits, x = any digit: "8xx5" stops at the next 8XY5 subtraction, "Dxxx" at the next draw). Stops before running it. The instruction it starts on never counts, so calling it again finds the next match.',
    inputSchema: {
      pc: hexAddress.optional().describe('Address to stop at, as a hex string, e.g. "2B7"'),
      opcode: z.string().optional().describe('Opcode pattern, e.g. "8xx5" or "00EE"'),
      max_instructions: z.number().int().min(1).max(10_000_000).default(100_000).describe("Give up after this many"),
    },
  },
  ({ pc, opcode, max_instructions }) => tool(() => machine.runUntil({ pc, opcode, maxInstructions: max_instructions })),
);

server.registerTool(
  "press_key",
  {
    title: "Press a key",
    description:
      'Press a CHIP-8 key (0-F). "down" holds it and "up" releases it, without running anything. "tap" holds it for 4 frames, releases it and runs 4 more frames, like a quick press.',
    inputSchema: {
      key: key.describe('CHIP-8 key, 0 to F (a number, or a hex digit like "A")'),
      action: z.enum(["down", "up", "tap"]).default("tap"),
    },
  },
  ({ key, action }) => tool(() => machine.pressKey(key, action)),
);

server.registerTool(
  "read_registers",
  {
    title: "Read registers",
    description: "V0-VF, I, PC, SP, the stack, the timers, the keys held, and the next instruction decoded. Works after a crash too.",
    annotations: { readOnlyHint: true },
  },
  () => tool(() => machine.registers()),
);

server.registerTool(
  "dump_memory",
  {
    title: "Dump memory",
    description: "Read memory as hex rows of 16 bytes, or decoded as instructions (2 bytes each). Programs start at 200, the font is at 050. Works after a crash too.",
    inputSchema: {
      address: hexAddress.describe('Start address, as a hex string, e.g. "200"'),
      length: z.number().int().min(1).max(1024).default(64).describe("How many bytes"),
      as_instructions: z.boolean().default(false).describe("Decode two bytes at a time as instructions"),
    },
    annotations: { readOnlyHint: true },
  },
  ({ address, length, as_instructions }) => tool(() => machine.dumpMemory(address, length, as_instructions)),
);

server.registerTool(
  "screenshot_display",
  {
    title: "Screenshot the display",
    description: "The 64 × 32 screen as text (# = lit pixel, exact) and as a PNG image (8× bigger, the page's colours).",
    annotations: { readOnlyHint: true },
  },
  () => tool(() => [
    { type: "text", text: machine.screenText() },
    { type: "image", data: machine.screenPng().toString("base64"), mimeType: "image/png" },
  ]),
);

await server.connect(new StdioServerTransport());
