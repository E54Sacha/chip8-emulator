# CHIP-8 emulator: Requirements

> A CHIP-8 emulator that runs 1970s games in the browser, with a live view of the CPU and an MCP server that lets Claude debug it.

**Time budget:** 4 days × 6 hours/day = 24 hours total · **Written:** 2026-12-01

## Goal and audience

- **Problem:** show, in a way anyone can play with, that I understand how a CPU works (registers, memory, stack, fetch-decode-execute, bitwise operations).
- **For whom:** recruiters and developers visiting my portfolio; myself, as a learning project.
- **Why build it:** portfolio piece and learning goal (computer architecture, test-driven development, my first MCP server).

## Must-have (v1)

| # | Feature | Estimate |
|---|---|---|
| 1 | A player can load a CHIP-8 program and see it run correctly: all 35 opcodes, 60 Hz timers, each opcode covered by a test written first | 4 h |
| 2 | Anyone can run the community test ROMs (Timendus suite: IBM logo, opcodes, flags, quirks, keypad) and see them all pass | 1.5 h |
| 3 | A visitor can pick a game from a list of 5–8 free ROMs and play it in the browser with the keyboard, on a pixel canvas, with a beep | 3 h |
| 4 | A visitor can watch the registers, PC, stack, timers and memory change next to the screen, and pause and step one instruction at a time | 2.5 h |
| 5 | Claude can debug the emulator through an MCP server (`step`, `read_registers`, `dump_memory`, `screenshot_display`) | 3 h |
| 6 | A visitor can play on a phone with an on-screen 16-key touch keypad, in a layout that fits a phone | 1.5 h |
| | Setup, Vercel deploy, README, demo GIF, MCP clip (+20%) | 3.1 h |
| | Polish slot (~15%) | 3.6 h |
| | Small player embedded in the portfolio card | 0.5 h |
| | **Total** | **22.7 h** / 24 h budget |

## Nice-to-have (v1.1+)

- Speed slider (instructions per frame): easy, but not needed to play.
- Loading your own ROM file from your computer: only the bundled games are needed for the demo.
- Breakpoints in the viewer (stop at an address): pausing and stepping are enough for v1.
- Disassembly view (opcodes shown as readable instructions): adds a lot to the viewer, but the raw memory view comes first.

## Out of scope

Things you'll be tempted to add, but won't in this version:

- SUPER-CHIP and XO-CHIP (bigger screen, extra opcodes): different behaviours, more test ROMs, more days.
- Game Boy or NES: they take weeks.
- Save states and rewinding: not part of what the project shows.
- Games with unclear licences: only public-domain or clearly licensed ROMs, each credited.

## Tech stack

| Part | Choice | Why |
|---|---|---|
| Language | TypeScript | One CPU core shared by the browser and the MCP server |
| Front end | Vite + plain TypeScript, Canvas 2D, Web Audio | No framework needed for one screen; tiny and fast to load |
| CPU core | A browser-free TypeScript module (`src/core/`) | Runs the same in the page, in tests and in the MCP server |
| Tests | Vitest | Fast, works with TypeScript and Vite, one test per opcode |
| MCP server | Official MCP TypeScript SDK, run over stdio with Node | The standard way to give Claude tools; runs locally |
| Hosting | Vercel (free), static site | Same as Recall; the portfolio card embeds it in an iframe |
| CI | GitHub Actions | Runs the tests on every push |

## Day-by-day plan

Each day ends on something you can demo.

### Day 1: The CPU, test-first
- [x] Set up Vite, TypeScript, Vitest and CI
- [x] Memory, registers, stack, the font, loading a ROM at 0x200
- [x] All 35 opcodes, each with a test written first (red, then green)
- [x] 60 Hz delay and sound timers
- [x] Canvas screen (64 × 32 pixels, scaled up) and keyboard mapping (1234 / QWER / ASDF / ZXCV)
- [x] Run the IBM logo test ROM
- [ ] Try it in your own browser, even if it does little
- **Demo at the end of the day:** the IBM logo is drawn on screen, and the opcode tests are green

### Day 2: Real games, on your phone
- [x] Run the Timendus test ROMs (opcodes, flags, quirks, keypad) and fix them until all pass
- [x] Beep with Web Audio while the sound timer runs
- [x] Pick 5–8 public-domain or clearly licensed games, check and note each licence
- [x] Game picker, plus the keys for each game shown under the screen
- [x] On-screen 16-key touch keypad and a layout that works on a phone
- [x] First deploy on Vercel
- [x] Play a game on your phone
- **Demo at the end of the day:** a live URL where you pick a game and play it on a computer or a phone

### Day 3: See inside the CPU, and let Claude debug it
- [x] Viewer next to the screen: registers V0–VF, I, PC, stack, timers, memory around the PC
- [x] Pause, step one instruction, resume
- [x] MCP server using the same core: `load_rom`, `step`, `read_registers`, `dump_memory`, `screenshot_display`
- [x] Register it in Claude Code and use it to find a bug that was planted on purpose
- [x] Record the clip of Claude finding that bug
- **Demo at the end of the day:** pause a game and step through it in the browser; Claude finds the planted bug through the MCP server

### Day 4: Polish, then ship
**Morning, polish slot (~3.5 h)**
- [x] Fixes and upgrades found by using it for real, added here as you find them
  - [x] Beep kept playing in a hidden tab (the animation loop that turns it off is paused there)
  - [x] Switching games fast on a slow connection could run the wrong ROM with the other game's settings
  - [x] MCP: `run_frames` counted frame-wait slots as instructions
  - [x] MCP: addresses must be hex strings (Claude sent `330` meaning hex during the bug hunt)
  - [x] Sound on iPhone (unlock on the end of a tap, play through the silent switch)
- **Demo at the end of the morning:** the same features, nicer to use

**Afternoon, ship**
- [x] README with the demo GIF, the MCP clip, how to run it, and ROM credits
- [ ] Portfolio card with the embedded player (add-project-to-portfolio)
- [ ] Make the repo public (go-public)
- **Demo at the end of the day:** the emulator is playable from the portfolio, and the repo is public

## Definition of done

Every item must be testable by someone else.

- [ ] Every test ROM from the Timendus suite (IBM logo, opcodes, flags, quirks, keypad) shows a pass
- [ ] Each of the 35 opcodes has at least one automated test, and CI is green
- [ ] At least 5 games can be picked and played correctly in the browser, with the keyboard and with the touch keypad on a phone
- [ ] Registers, stack and memory update live; pause and step work
- [ ] The MCP server can be added to Claude Code with one command from the README, and its 4 debugging tools work
- [ ] A GIF in the README shows Claude finding a bug through the MCP server
- [ ] README with a demo GIF, how to run it, and a licence credit for each ROM
- [ ] Deployed on Vercel, and playable from the portfolio card
- [ ] The repo is public

## Risks

| Risk | What to do if it happens |
|---|---|
| First MCP server takes longer than 3 h | Ship `step` and `read_registers` first; add `dump_memory` and `screenshot_display` during the polish slot |
| A quirk test fails and is hard to fix (shift, load/store, jump behaviours) | Follow the original COSMAC VIP behaviour, write down any remaining failure in the README instead of guessing |
| Not enough clearly licensed games | Use the games bundled with the Timendus suite and other public-domain ROMs; 5 games is the minimum |
| Games run too fast or too slow | Use a fixed number of instructions per frame (about 10–15 at 60 Hz) and adjust it per game if needed |
| The iframe hurts the portfolio's Lighthouse score | Load the player only when it's clicked, behind a picture of it |
