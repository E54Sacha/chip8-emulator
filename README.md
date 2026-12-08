# chip8-emulator

> A CHIP-8 emulator that runs 1970s-style games in your browser, shows the CPU working as you play, and lets Claude debug it through an MCP server.

**▶ Play it live: https://chip8-emulator-one.vercel.app** (works on a phone too, with an on-screen keypad)

![Br8kout being played, then paused and stepped one instruction at a time in the CPU viewer](docs/demo.gif)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?logo=vitest&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-000000?logo=anthropic&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)

## Features

- **Play 8 free games** in the browser, with the keyboard or an on-screen 16-key keypad on a phone, with a beep.
- **Watch the CPU live:** the next instruction decoded in plain English, registers V0–VF, I, PC, stack, timers and the memory around the PC.
- **Pause and step** one instruction at a time; the values a step changed light up (P pauses, N steps).
- **Run the Timendus test ROMs** (IBM logo, opcodes, flags, quirks, keypad): all pass, and each one is checked by an automated test.
- **Let Claude debug it:** an MCP server on the same CPU core lets Claude load ROMs, set breakpoints, step, press keys and read memory.

## Let Claude debug it (MCP server)

![A fresh Claude Code session finds a planted bug using only the MCP tools (replay of the real session, sped up)](docs/clip/bug-hunt.gif)

A random bug was planted in the CPU core, and a fresh Claude Code session with **only these tools** (no source code, no tests, no git) found it in 101 seconds: [the full story](docs/bug-hunt.md) · [video, 44 s](docs/clip/bug-hunt.mp4).

| Tool | What it does |
|---|---|
| `load_rom` | Load a bundled ROM by name (or a `.ch8` file in the project) and restart |
| `step` | Run N instructions; shows what ran, what changed, and the next instruction |
| `run_frames` | Run at game speed for N frames (60 = 1 second) |
| `run_until` | Breakpoint: run until an address, or an opcode pattern like `8xx5` |
| `press_key` | Hold, release or tap a CHIP-8 key |
| `read_registers` | V0–VF, I, PC, SP, stack, timers, next instruction |
| `dump_memory` | Memory as hex, or decoded as instructions |
| `screenshot_display` | The screen as text and as a PNG |

**Add it to Claude Code** (from the project folder, after `npm install`):

```bash
claude mcp add chip8 -- node mcp/server.ts
```

Or just open Claude Code in this folder: [`.mcp.json`](.mcp.json) already registers it, and Claude Code asks once before starting it.

## Architecture

```mermaid
flowchart LR
  ROM[".ch8 ROM"] --> Core["CPU core<br/>src/core/chip8.ts"]
  Input["Keyboard / touch keypad"] --> Core
  Core --> Screen["Canvas screen + beep"]
  Core --> Viewer["CPU viewer<br/>(disassembler)"]
  Core --> MCP["MCP server<br/>mcp/server.ts"]
  MCP <-->|stdio| Claude["Claude Code"]
  Tests["Vitest + Timendus ROMs"] --> Core
```

The CPU core has no browser code, so the exact same module runs in the page, in the tests and in the MCP server. The page only draws, plays sound and reads keys; the MCP server only turns tool calls into core calls. The 6 behaviours CHIP-8 interpreters disagree on ("quirks") are switches on the core, set per game.

## Run it locally

**Requirements:** Node 23.6 or newer (the MCP server runs its TypeScript directly on Node).

```bash
git clone https://github.com/E54Sacha/chip8-emulator.git
cd chip8-emulator
npm install
npm run dev          # the emulator at http://localhost:5173
```

```bash
npm test             # 139 tests: every opcode, the quirks, the test ROMs, the MCP tools
npm run build        # production build in dist/
npm run mcp          # run the MCP server by hand (stdio)
```

## Project structure

```
src/core/chip8.ts    the CPU: memory, registers, 35 opcodes, timers, quirks
src/core/disasm.ts   opcode → assembly + a plain-English line
src/ui/              canvas screen, beep, keyboard, touch keypad, CPU viewer
src/roms.ts          the bundled ROMs, with speed and quirks for each
mcp/                 the MCP server and the debugger behind its tools
public/roms/         the games and test ROMs
tests/               Vitest: opcodes, quirks, ROM snapshots, decoder, MCP (end to end)
docs/                demo GIF, bug-hunt write-up and clip
```

## ROM credits

**Games**, from the [CHIP-8 Archive](https://github.com/JohnEarnest/chip8Archive), released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain):

| Game | Author |
|---|---|
| Br8kout | SharpenedSpoon |
| Super Pong | offstatic |
| Dino Run | Andrezinrc |
| Flight Runner | TodPunk |
| Cave Explorer | John Earnest |
| Outlaw | John Earnest |
| Glitch Ghost | Jackie Kircher |
| Piper | Aeris, Jordan Mecom, Lillian Wang |

**Test ROMs** (IBM logo, CHIP-8 logo, opcodes, flags, quirks, keypad, beep), from [Timendus' CHIP-8 test suite](https://github.com/Timendus/chip8-test-suite), released under [GPL-3.0](public/roms/tests/LICENSE).

## What I learned

<!-- TODO: check these are true for you -->
- **How a CPU really runs:** fetch, decode, execute, and why a flag set before or after the result changes everything (the bug Claude found was one character in a flag).
- **Test-first with real reference programs:** the Timendus ROMs turned "it looks right" into check marks, and snapshotting their screens made them automated tests.
- **Building an MCP server:** tools are an API for an AI; small details matter (Claude read `330` as hex, so addresses now have to be hex strings).

## What I'd do differently

<!-- TODO: check these are true for you -->
- Add a scrolling disassembly view and breakpoints in the page, not only in the MCP server.
- Support SUPER-CHIP and XO-CHIP (bigger screen, more opcodes) to run more of the CHIP-8 Archive.

## License

Code: MIT, see [LICENSE](LICENSE). The bundled ROMs keep their own licences (above).
