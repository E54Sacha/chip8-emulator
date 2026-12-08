# chip8-emulator

CHIP-8 emulator in TypeScript, playable in the browser, with an MCP debugger

**▶ Play it live: https://chip8-emulator-one.vercel.app** (works on a phone too, with an on-screen keypad)

> 🚧 **Work in progress.** Architecture diagram and setup instructions coming soon.

**Planned tech:** TypeScript, MCP
## Let Claude debug it (MCP server)

![A fresh Claude Code session finds a planted bug using only the MCP tools (replay of the real session, sped up)](docs/clip/bug-hunt.gif)

A random bug was planted in the CPU core, and a fresh Claude Code session with **only these tools** (no source code, no tests, no git) found it in 101 seconds: [the full story](docs/bug-hunt.md) · [video, 44 s](docs/clip/bug-hunt.mp4).

`mcp/server.ts` is an [MCP](https://modelcontextprotocol.io) server on the same CPU core as the page, so Claude can load a ROM, run it and look inside the CPU:

| Tool | What it does |
|---|---|
| `load_rom` | Load a bundled ROM by name (or a `.ch8` path) and restart |
| `step` | Run N instructions; shows what ran, what changed, and the next instruction |
| `run_frames` | Run at game speed for N frames (60 = 1 second) |
| `run_until` | Breakpoint: run until an address, or an opcode pattern like `8xx5` |
| `press_key` | Hold, release or tap a CHIP-8 key |
| `read_registers` | V0–VF, I, PC, SP, stack, timers, next instruction |
| `dump_memory` | Memory as hex, or decoded as instructions |
| `screenshot_display` | The screen as text and as a PNG |

It needs Node 23.6 or newer (Node runs the TypeScript directly). After `npm install`, open Claude Code in this folder: `.mcp.json` registers the server, and Claude Code asks once before starting it. To run it by hand: `npm run mcp`.
