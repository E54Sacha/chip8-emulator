# Retrospectives

## Retro 2026-12-08: chip8-emulator

### What happened
- **Making the demo media took many rounds.** The bug-hunt replay and the gameplay GIF needed: a workaround for the preview's 15 s script limit (a script that doesn't wait, plus a data attribute to wait on), ffmpeg settings, and a second take after the red turned amber in the GIF. Nothing in the toolkit describes how to do this, and every project needs a GIF (ad2b5fb, f698466).
- **MCP server security was fixed only after a review.** `load_rom` could read any file on disk, and the network-path check could be bypassed, which could leak the Windows login hash (74b9586, 0e3665b). The address `330` was read as decimal instead of hex (8710876). Project 9 builds another MCP server.
- **The iPhone sound took 3 rounds, each needing a test on a real phone** (f950528, cf7e1b8, aa794d3). Causes: `pointerdown` isn't an accepted gesture for starting audio, the AudioContext was created at the wrong moment, and the silent switch. Not chosen as a toolkit change this time.
- **`go-public` is a user-only skill**, so Claude repeated its checks by hand: author emails, secrets, filter-branch. It still worked: the personal email was removed from the first commit before the repo went public. Not chosen this time.
- **The hooks did their job.** test-gate blocked a commit while a test was stale. edit-guard forced the Edit tool; its false positive on mentioned paths was already fixed in v0.5.1.
- Nothing had to be repeated to Claude in this project.

### Toolkit changes
- [ ] `demo-gif` skill: record a scripted demo (preview recorder or Playwright), get around the 15 s script limit, encode MP4 + GIF with ffmpeg (palette settings that keep saturated colours, under 5 MB), add to the README (`skills/demo-gif/SKILL.md` · M · minor)
- [ ] `mcp-server` skill: checklist for MCP servers you build: file paths stay inside the project (resolve + realpath, refuse network and device paths), addresses as hex strings, zod schemas, reading tools still work after a crash, end-to-end stdio test, one-command `claude mcp add` in the README (`skills/mcp-server/SKILL.md` · M · minor)
