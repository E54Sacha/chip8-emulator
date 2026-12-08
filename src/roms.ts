// The programs the page can load, from public/roms/. Each one is credited in the README.
// The .ts extension lets plain Node (the MCP server) load this file too.
import { OCTO_QUIRKS, VIP_QUIRKS, type Quirks } from "./core/chip8.ts";

export type Rom = {
  file: string;
  title: string;
  kind: "game" | "test";
  /** How to play, shown under the screen. */
  hint: string;
  /** Instructions per 60 Hz frame. The archive's "tickrate": what the game was tested at. */
  speed: number;
  quirks: Quirks;
  author: string;
};

// Games from the CHIP-8 Archive (github.com/JohnEarnest/chip8Archive), released under CC0.
// Speeds and quirks come from each game's entry in the archive's programs.json.
const game = (file: string, title: string, author: string, speed: number, hint: string, quirks: Quirks = OCTO_QUIRKS): Rom => ({
  file: `games/${file}`,
  title,
  kind: "game",
  hint,
  speed,
  quirks,
  author,
});

// Timendus' CHIP-8 test suite (github.com/Timendus/chip8-test-suite), GPL-3.0.
const testRom = (file: string, title: string, hint: string): Rom => ({
  file: `tests/${file}`,
  title,
  kind: "test",
  hint,
  speed: 12,
  quirks: VIP_QUIRKS,
  author: "Timendus",
});

export const ROMS: Rom[] = [
  // Hints name CHIP-8 keys in brackets: the page shows them as keyboard keys ([7] → A) or keypad keys on phones.
  game("br8kout.ch8", "Br8kout", "SharpenedSpoon", 7, "Break all the bricks. [7] and [9] move the paddle."),
  game("superpong.ch8", "Super Pong", "offstatic", 30, "[5] and [8] move the side paddle, [7] and [9] the bottom one. [6] restarts."),
  game("dinorun.ch8", "Dino Run", "Andrezinrc", 15, "Jump over the cacti with [5].", { ...VIP_QUIRKS }),
  game("flightrunner.ch8", "Flight Runner", "TodPunk", 15, "Fly through the gaps. [5] [7] [8] [9] to move."),
  game("caveexplorer.ch8", "Cave Explorer", "John Earnest", 20, "[5] [7] [8] [9] to move. In the platform levels, [7] and [9] move, [6] picks up blocks, [4] restarts."),
  game("outlaw.ch8", "Outlaw", "John Earnest", 15, "Gunfight. [5] [7] [8] [9] to move, [6] to fire. Hold [5] or [8] while firing for a shot that ricochets."),
  game("glitchGhost.ch8", "Glitch Ghost", "Jackie Kircher", 200, "Haunt the trespassers. [5] [7] [8] [9] to move, [6] to act."),
  game("piper.ch8", "Piper", "Aeris, Jordan Mecom, Lillian Wang", 200, "Collect goodies, dodge the waves. [5] [7] [8] [9] to move, [6] to hide."),
  testRom("2-ibm-logo.ch8", "IBM logo", "Draws the IBM logo. The first program every emulator runs."),
  testRom("1-chip8-logo.ch8", "CHIP-8 logo", "Draws the CHIP-8 logo."),
  testRom("3-corax+.ch8", "Opcode test", "Every opcode shows a check mark when it works."),
  testRom("4-flags.ch8", "Flags test", "Checks the VF flag after each arithmetic opcode."),
  testRom("5-quirks.ch8", "Quirks test", "Press [1] to pick CHIP-8. Checks the original COSMAC VIP behaviour."),
  testRom("6-keypad.ch8", "Keypad test", "Pick a test with [1], [2] or [3], then press keys."),
  testRom("7-beep.ch8", "Beep test", "Hold [B] to beep."),
];
