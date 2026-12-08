# Claude finds a planted bug through the MCP server

**Date:** 2026-12-08 · **Result:** found the instruction, the exact case and the line, in 101 seconds and 36 tool calls, without reading the code first.

![Replay of the real session, sped up](clip/bug-hunt.gif)

[Video (44 s)](clip/bug-hunt.mp4). The clip is a replay of the real session: [clip/replay.html](clip/replay.html) plays back the tool calls, results and screenshots from the transcript ([clip/hunt-data.json](clip/hunt-data.json)), sped up. To watch it, run `npm run dev` and open `/docs/clip/replay.html`.

## The setup

1. A script picked one of five candidate bugs at random: **8XY5 (subtract) sets the wrong flag when both numbers are equal** (`>=` changed to `>` in `src/core/chip8.ts`). The unit tests catch it at once (3 fail), so the hunter was not allowed to run them.
2. A fresh, separate Claude Code session (`claude -p`, no memory of the session that planted it) started in the project with **only the chip8 MCP tools**: no shell, no file reading, so no `git diff`, no tests, no reading the source.
3. Its prompt named no instruction and no symptom: *"Someone planted a bug in this CHIP-8 emulator's CPU core: one instruction now behaves wrongly. Find it using only the chip8 MCP tools… Do not guess from memory of common bugs; prove it with the tools."*
4. Once it had named the instruction, the same session was resumed with file reading allowed, to point at the line.

## What it did (36 tool calls)

| Calls | What | What it learned |
|---|---|---|
| `load_rom` Opcode test → `run_frames` → `screenshot_display` | Ran the opcode test ROM | All check marks. That ROM checks results, not flags |
| `load_rom` Flags test → `run_frames` → `screenshot_display` | Ran the flags test ROM | One cross: the happy-path line for **8XY5**. The carry line for 8XY5 passed |
| `run_until opcode="8xx5"`, `dump_memory as_instructions`, `step` × 4 | Breakpoint on every subtraction in the Flags test, then stepping | `0A − 0A` gave **VF=00**: a borrow reported where there is none |
| Same breakpoint in the Opcode test, Br8kout, Super Pong, Dino Run | Looked for other subtractions | `14 − 0F → VF=01`, `32 − 0F → VF=01`: correct whenever the numbers differ |
| Dino Run: `press_key 5 down`, `run_until pc=30A` × 5, `step` | Held "jump", broke on the game's `SUB VF, V3` every frame | `09 − 09` gave VF=00, so the game skipped "start falling": **every jump goes 3 pixels too high** |

## Its report

> The planted bug is in **8XY5 (`SUB VX, VY`)**: when VX equals VY, it sets VF to 0. It should set VF to 1. When VX > VY or VX < VY, the result and the flag are both correct.

| Where | Before | Instruction | After (emulator) | After (correct) |
|---|---|---|---|---|
| Flags test, 0x370 | V5=0A, VF=0A | `85F5` SUB V5, VF | V5=00, **VF=00** | V5=00, **VF=01** |
| Dino Run, 0x30A | VF=09, V3=09 | `8F35` SUB VF, V3 | **VF=00** | **VF=01** |

It also ruled out the obvious decoy itself. VF was an operand in the first failing case, but other cases with VF as an operand came out right, so what the failures had in common was VX == VY.

## Pointing at the line (session resumed, file reading allowed, 3 turns)

> The bug is in the 8XY5 case, at `src/core/chip8.ts:279`: `flag = v[x] > v[y] ? 1 : 0;`. The fix is `flag = v[x] >= v[y] ? 1 : 0;`. The 8XY7 case just below still uses the correct `>=`, so only 8XY5 was changed.

That was the planted change. It was then undone with `git restore`, and the 138 tests pass again.

## What made it work

- **`run_until` with an opcode pattern** (`8xx5`) let it break on every subtraction without knowing any addresses.
- **`step` reports what changed** (`Changed: V5 0A→00, VF 0A→00`), so each step was one piece of evidence.
- **`dump_memory as_instructions`** let it read the test ROM's own checking code and see which register held the flag.
- **The Timendus test ROMs** turned "something is wrong" into "the 8XY5 happy path" in two screenshots.

Cost: about $0.65 for the hunt and $0.74 for pointing at the line.
