# What I learned building chip8-emulator

## 2026-12-08

- **Bug:** no beep on iPhone → Safari only lets sound start inside a finished tap (`pointerup` / `touchend` / `click`, not `pointerdown`), and the silent switch mutes Web Audio → create the AudioContext inside the tap, play a silent looping `<audio>`, and set the audio session to "playback".
- **Concept:** MCP server: a small program that gives Claude new tools (here `step`, `read_registers`, `dump_memory`, `screenshot_display`…). Claude talks to it over stdio, and each tool's inputs are checked with zod.
- **Bug:** `load_rom` could read any file on the computer, and a network path like `\\server\share` could leak the Windows login hash → any path that comes from the AI is untrusted → accept only `.ch8`, resolve it against the project folder, refuse network paths, and check it's still inside the project after following links.
- **Concept:** testing a debugger with a planted bug: I hid a one-character bug (`>=` → `>` in 8XY5), and a fresh Claude with only the MCP tools found it in 101 s and 36 tool calls. That proves the tools are enough to debug with.
- **Decision:** addresses are hex strings (`"0x330"`), never plain numbers, because Claude sent `330` and the server read it as decimal.
- **Concept:** going public safely: before switching a repo to public, check every commit's author email, not just the files. My first commit had my personal Gmail; `git filter-branch` rewrote it to GitHub's no-reply address, then a force-push.
