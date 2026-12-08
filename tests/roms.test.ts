// Runs real ROMs headless, the way the page does (12 instructions, then a 60 Hz tick, per frame).
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { Chip8, DISPLAY_HEIGHT, DISPLAY_WIDTH } from "../src/core/chip8";
import { ROMS } from "../src/roms";

function runFrames(c: Chip8, frames: number) {
  for (let f = 0; f < frames; f++) {
    for (let s = 0; s < 12; s++) c.step();
    c.tickTimers();
  }
}

function runRom(file: string, frames: number): Chip8 {
  const c = new Chip8();
  c.loadRom(readFileSync(new URL(`../public/roms/${file}`, import.meta.url)));
  runFrames(c, frames);
  return c;
}

/** Holds a key for a few frames, then releases it, like a person pressing it. */
function press(c: Chip8, key: number) {
  c.keys[key] = true;
  runFrames(c, 4);
  c.keys[key] = false;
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

describe("every game in the picker", () => {
  for (const rom of ROMS.filter((r) => r.kind === "game")) {
    test(`${rom.title} runs 30 seconds with random key presses and draws something`, () => {
      const c = new Chip8({ quirks: rom.quirks, random: seeded(1) });
      c.loadRom(readFileSync(new URL(`../public/roms/${rom.file}`, import.meta.url)));
      const keyRandom = seeded(2);
      let lit = 0;
      for (let f = 0; f < 60 * 30; f++) {
        if (f % 10 === 0) c.keys.fill(false), (c.keys[Math.floor(keyRandom() / 16)] = true);
        for (let s = 0; s < rom.speed; s++) c.step();
        c.tickTimers();
        lit = Math.max(lit, c.display.reduce((a, p) => a + p, 0));
      }
      expect(lit).toBeGreaterThan(0);
    });
  }
});

/** Same "random" bytes every run, so the test never flakes. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s >> 23;
  };
}

// Timendus test suite. Each snapshot was checked by eye to show only check marks (no crosses) before being saved.
test("IBM logo draws exactly the logo", () => {
  expect(ascii(runRom("tests/2-ibm-logo.ch8", 120))).toMatchSnapshot();
});

test("opcode test (corax+): every opcode gets a check mark", () => {
  expect(ascii(runRom("tests/3-corax+.ch8", 300))).toMatchSnapshot();
});

test("flags test: every flag check passes", () => {
  expect(ascii(runRom("tests/4-flags.ch8", 300))).toMatchSnapshot();
});

test("quirks test, CHIP-8 mode: all 6 quirks match the COSMAC VIP", () => {
  const c = runRom("tests/5-quirks.ch8", 200);
  press(c, 1); // menu: 1 = CHIP-8
  runFrames(c, 600);
  expect(ascii(c)).toMatchSnapshot();
});

describe("keypad test", () => {
  /** Loads the keypad ROM and picks a mode in its menu: 1 = EX9E, 2 = EXA1, 3 = FX0A. */
  function keypadMode(mode: number): Chip8 {
    const c = runRom("tests/6-keypad.ch8", 100);
    press(c, mode);
    runFrames(c, 30);
    return c;
  }

  test("EX9E (skip if key down): holding 5 and A lights up exactly those two keys", () => {
    const c = keypadMode(1);
    c.keys[0x5] = c.keys[0xa] = true;
    runFrames(c, 30);
    expect(ascii(c)).toMatchSnapshot();
  });

  test("EXA1 (skip if key up): holding 5 lights up every key except 5", () => {
    const c = keypadMode(2);
    c.keys[0x5] = true;
    runFrames(c, 30);
    expect(ascii(c)).toMatchSnapshot();
  });

  test("FX0A (wait for key): waits for the release, like the COSMAC VIP, then says ALL GOOD", () => {
    const c = keypadMode(3);
    const waiting = ascii(c);
    c.keys[0x7] = true;
    runFrames(c, 30);
    expect(ascii(c)).toBe(waiting); // still waiting while the key is held
    c.keys[0x7] = false;
    runFrames(c, 60);
    expect(ascii(c)).toMatchSnapshot();
  });
});
