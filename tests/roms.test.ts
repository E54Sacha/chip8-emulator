// Runs real ROMs headless, the way the page does (12 instructions, then a 60 Hz tick, per frame).
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { Chip8, DISPLAY_HEIGHT, DISPLAY_WIDTH } from "../src/core/chip8";

function runRom(file: string, frames: number): Chip8 {
  const c = new Chip8();
  c.loadRom(readFileSync(new URL(`../public/roms/${file}`, import.meta.url)));
  for (let f = 0; f < frames; f++) {
    for (let s = 0; s < 12; s++) c.step();
    c.tickTimers();
  }
  return c;
}

/** The screen as text, # = pixel on. */
function ascii(c: Chip8): string {
  const rows: string[] = [];
  for (let y = 0; y < DISPLAY_HEIGHT; y++) {
    let row = "";
    for (let x = 0; x < DISPLAY_WIDTH; x++) row += c.display[y * DISPLAY_WIDTH + x] ? "#" : ".";
    rows.push(row);
  }
  return rows.join("\n");
}

test("IBM logo draws exactly the logo", () => {
  expect(ascii(runRom("tests/2-ibm-logo.ch8", 120))).toMatchSnapshot();
});
