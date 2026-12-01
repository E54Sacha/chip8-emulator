// One test (or more) per CHIP-8 opcode, written before the CPU.
// Programs are written as 16-bit words and loaded at 0x200, like a real ROM.
import { describe, expect, test } from "vitest";
import { Chip8, DISPLAY_WIDTH, FONT_START, PROGRAM_START } from "../src/core/chip8";

/** A machine with `words` loaded at 0x200, after `setup` and `steps` instructions. */
function run(words: number[], steps = words.length, setup?: (c: Chip8) => void): Chip8 {
  const c = new Chip8();
  c.loadRom(Uint8Array.from(words.flatMap((w) => [w >> 8, w & 0xff])));
  setup?.(c);
  for (let s = 0; s < steps; s++) c.step();
  return c;
}

const pixel = (c: Chip8, x: number, y: number) => c.display[y * DISPLAY_WIDTH + x];

describe("machine at power-on", () => {
  test("program loaded at 0x200, PC there, font in memory", () => {
    const c = run([0x1234], 0);
    expect(c.pc).toBe(PROGRAM_START);
    expect(c.memory[0x200]).toBe(0x12);
    expect(c.memory[0x201]).toBe(0x34);
    expect([...c.memory.slice(FONT_START, FONT_START + 5)]).toEqual([0xf0, 0x90, 0x90, 0x90, 0xf0]); // "0"
  });

  test("a ROM too big for memory is refused", () => {
    expect(() => new Chip8().loadRom(new Uint8Array(4096 - 0x200 + 1))).toThrow();
  });
});

describe("flow", () => {
  test("00E0 clears the screen", () => {
    const c = run([0x00e0], 1, (c) => c.display.fill(1));
    expect(c.display.every((p) => p === 0)).toBe(true);
  });

  test("1NNN jumps", () => {
    expect(run([0x1abc]).pc).toBe(0xabc);
  });

  test("2NNN calls and 00EE returns", () => {
    // 0x200: call 0x206 / 0x202: (return lands here) / 0x206: return
    const c = run([0x2206, 0x0000, 0x0000, 0x00ee], 1);
    expect(c.pc).toBe(0x206);
    expect(c.sp).toBe(1);
    expect(c.stack[0]).toBe(0x202);
    c.step();
    expect(c.pc).toBe(0x202);
    expect(c.sp).toBe(0);
  });

  test("stack overflow and underflow throw instead of corrupting memory", () => {
    expect(() => run([0x2200], 17)).toThrow(/stack overflow/i);
    expect(() => run([0x00ee])).toThrow(/stack underflow/i);
  });

  test("0NNN (machine-code call) is ignored", () => {
    expect(run([0x0123]).pc).toBe(0x202);
  });

  test("BNNN jumps to NNN + V0", () => {
    expect(run([0x6010, 0xb300]).pc).toBe(0x310);
  });
});

describe("skips", () => {
  test("3XNN skips if VX == NN", () => {
    expect(run([0x6542, 0x3542]).pc).toBe(0x206);
    expect(run([0x6542, 0x3541]).pc).toBe(0x204);
  });

  test("4XNN skips if VX != NN", () => {
    expect(run([0x6542, 0x4541]).pc).toBe(0x206);
    expect(run([0x6542, 0x4542]).pc).toBe(0x204);
  });

  test("5XY0 skips if VX == VY", () => {
    expect(run([0x6107, 0x6207, 0x5120]).pc).toBe(0x208);
    expect(run([0x6107, 0x6208, 0x5120]).pc).toBe(0x206);
  });

  test("9XY0 skips if VX != VY", () => {
    expect(run([0x6107, 0x6208, 0x9120]).pc).toBe(0x208);
    expect(run([0x6107, 0x6207, 0x9120]).pc).toBe(0x206);
  });

  test("EX9E skips if the key in VX is pressed", () => {
    expect(run([0x6a05, 0xea9e], 2, (c) => (c.keys[5] = true)).pc).toBe(0x206);
    expect(run([0x6a05, 0xea9e]).pc).toBe(0x204);
  });

  test("EXA1 skips if the key in VX is not pressed", () => {
    expect(run([0x6a05, 0xeaa1]).pc).toBe(0x206);
    expect(run([0x6a05, 0xeaa1], 2, (c) => (c.keys[5] = true)).pc).toBe(0x204);
  });
});

describe("registers and arithmetic", () => {
  test("6XNN sets VX", () => {
    expect(run([0x6a2b]).v[0xa]).toBe(0x2b);
  });

  test("7XNN adds without carry flag, wrapping at 256", () => {
    const c = run([0x6aff, 0x6f00, 0x7a02]);
    expect(c.v[0xa]).toBe(0x01);
    expect(c.v[0xf]).toBe(0);
  });

  test("8XY0 copies VY", () => {
    expect(run([0x6233, 0x8120]).v[1]).toBe(0x33);
  });

  test("8XY1 / 8XY2 / 8XY3: OR, AND, XOR (and VF reset, like the COSMAC VIP)", () => {
    const base = [0x610c, 0x620a, 0x6f05];
    expect(run([...base, 0x8121]).v[1]).toBe(0x0e);
    expect(run([...base, 0x8122]).v[1]).toBe(0x08);
    expect(run([...base, 0x8123]).v[1]).toBe(0x06);
    for (const op of [0x8121, 0x8122, 0x8123]) expect(run([...base, op]).v[0xf]).toBe(0);
  });

  test("8XY4 adds with carry in VF", () => {
    let c = run([0x61f0, 0x6220, 0x8124]);
    expect(c.v[1]).toBe(0x10);
    expect(c.v[0xf]).toBe(1);
    c = run([0x6110, 0x6220, 0x8124]);
    expect(c.v[1]).toBe(0x30);
    expect(c.v[0xf]).toBe(0);
  });

  test("8XY5 subtracts VY, VF = 1 when there is no borrow", () => {
    let c = run([0x6130, 0x6210, 0x8125]);
    expect(c.v[1]).toBe(0x20);
    expect(c.v[0xf]).toBe(1);
    c = run([0x6110, 0x6230, 0x8125]);
    expect(c.v[1]).toBe(0xe0);
    expect(c.v[0xf]).toBe(0);
    expect(run([0x6110, 0x6210, 0x8125]).v[0xf]).toBe(1); // equal: no borrow
  });

  test("8XY7 sets VX = VY - VX, VF = 1 when there is no borrow", () => {
    let c = run([0x6110, 0x6230, 0x8127]);
    expect(c.v[1]).toBe(0x20);
    expect(c.v[0xf]).toBe(1);
    c = run([0x6130, 0x6210, 0x8127]);
    expect(c.v[1]).toBe(0xe0);
    expect(c.v[0xf]).toBe(0);
  });

  test("8XY6 shifts VY right into VX, VF = the bit shifted out (COSMAC VIP)", () => {
    let c = run([0x6105, 0x8216]); // X = 2, Y = 1: V2 = V1 >> 1
    expect(c.v[2]).toBe(0x02);
    expect(c.v[0xf]).toBe(1);
    c = run([0x6104, 0x8216]);
    expect(c.v[2]).toBe(0x02);
    expect(c.v[0xf]).toBe(0);
  });

  test("8XYE shifts VY left into VX, VF = the bit shifted out (COSMAC VIP)", () => {
    let c = run([0x6181, 0x821e]);
    expect(c.v[2]).toBe(0x02);
    expect(c.v[0xf]).toBe(1);
    c = run([0x6101, 0x821e]);
    expect(c.v[2]).toBe(0x02);
    expect(c.v[0xf]).toBe(0);
  });

  test("the flag is written last: VF as the target ends up holding the flag", () => {
    expect(run([0x6fff, 0x6101, 0x8f14]).v[0xf]).toBe(1); // 0xff + 1: carry
    expect(run([0x6f10, 0x6120, 0x8f15]).v[0xf]).toBe(0); // 0x10 - 0x20: borrow
  });

  test("CXNN sets VX to a random byte AND NN", () => {
    const c = new Chip8({ random: () => 0xff });
    c.loadRom(Uint8Array.from([0xc3, 0x0f]));
    c.step();
    expect(c.v[3]).toBe(0x0f);
  });
});

describe("index register and memory", () => {
  test("ANNN sets I", () => {
    expect(run([0xa123]).i).toBe(0x123);
  });

  test("FX1E adds VX to I", () => {
    expect(run([0xa100, 0x6510, 0xf51e]).i).toBe(0x110);
  });

  test("FX29 points I at the font sprite for the digit in VX", () => {
    expect(run([0x630a, 0xf329]).i).toBe(FONT_START + 0xa * 5);
  });

  test("FX33 stores VX as 3 decimal digits at I", () => {
    const c = run([0x61fe, 0xa300, 0xf133]);
    expect([...c.memory.slice(0x300, 0x303)]).toEqual([2, 5, 4]);
  });

  test("FX55 stores V0..VX at I, and I moves past them (COSMAC VIP)", () => {
    const c = run([0x6001, 0x6102, 0x6203, 0xa300, 0xf255]);
    expect([...c.memory.slice(0x300, 0x304)]).toEqual([1, 2, 3, 0]);
    expect(c.i).toBe(0x303);
  });

  test("FX65 loads V0..VX from I, and I moves past them (COSMAC VIP)", () => {
    const c = run([0xa300, 0xf265], 2, (c) => c.memory.set([7, 8, 9, 10], 0x300));
    expect([...c.v.slice(0, 4)]).toEqual([7, 8, 9, 0]);
    expect(c.i).toBe(0x303);
  });
});

describe("timers", () => {
  test("FX15 / FX07: set and read the delay timer", () => {
    const c = run([0x6130, 0xf115, 0xf207]);
    expect(c.delayTimer).toBe(0x30);
    expect(c.v[2]).toBe(0x30);
  });

  test("FX18 sets the sound timer", () => {
    expect(run([0x6130, 0xf118]).soundTimer).toBe(0x30);
  });

  test("timers count down by 1 per tick and stop at 0", () => {
    const c = run([0x6102, 0xf115, 0xf118]);
    c.tickTimers();
    expect([c.delayTimer, c.soundTimer]).toEqual([1, 1]);
    c.tickTimers();
    c.tickTimers();
    expect([c.delayTimer, c.soundTimer]).toEqual([0, 0]);
  });
});

describe("keyboard wait", () => {
  test("FX0A waits for a key to be pressed and released, then stores it in VX", () => {
    const c = run([0xf30a], 3);
    expect(c.pc).toBe(0x200); // nothing pressed: still waiting
    c.keys[7] = true;
    c.step();
    expect(c.pc).toBe(0x200); // pressed, not yet released
    c.keys[7] = false;
    c.step();
    expect(c.v[3]).toBe(7);
    expect(c.pc).toBe(0x202);
  });

  test("timers keep running while FX0A waits", () => {
    const c = run([0x6105, 0xf115, 0xf20a], 3);
    c.tickTimers();
    expect(c.delayTimer).toBe(4);
  });
});

describe("display", () => {
  test("DXYN draws an N-row sprite from I at (VX, VY), XOR, VF = 0 without collision", () => {
    // Sprite at 0x300: one row 0b11000000
    const c = run([0x6002, 0x6103, 0xa300, 0xd011], 4, (c) => (c.memory[0x300] = 0xc0));
    expect(pixel(c, 2, 3)).toBe(1);
    expect(pixel(c, 3, 3)).toBe(1);
    expect(pixel(c, 4, 3)).toBe(0);
    expect(c.v[0xf]).toBe(0);
  });

  test("drawing the same sprite twice erases it and sets VF = 1 (collision)", () => {
    const c = run([0xa300, 0xd011, 0xd011], 2, (c) => (c.memory[0x300] = 0x80));
    c.tickTimers(); // let the next frame start (display wait)
    c.step();
    expect(pixel(c, 0, 0)).toBe(0);
    expect(c.v[0xf]).toBe(1);
  });

  test("the start position wraps around the screen", () => {
    const c = run([0x6044, 0x6123, 0xa300, 0xd011], 4, (c) => (c.memory[0x300] = 0x80)); // x = 68 → 4, y = 35 → 3
    expect(pixel(c, 4, 3)).toBe(1);
  });

  test("sprites are clipped at the right and bottom edges, not wrapped (COSMAC VIP)", () => {
    const c = run([0x603e, 0x611f, 0xa300, 0xd012], 4, (c) => c.memory.set([0xff, 0xff], 0x300));
    expect(pixel(c, 62, 31)).toBe(1);
    expect(pixel(c, 63, 31)).toBe(1);
    expect(pixel(c, 0, 31)).toBe(0); // no wrap to the left
    expect(pixel(c, 62, 0)).toBe(0); // no wrap to the top
  });

  test("after a draw, the CPU waits for the next frame (display wait, COSMAC VIP)", () => {
    const c = run([0xa300, 0xd011, 0x6105], 3);
    expect(c.v[1]).toBe(0); // the instruction after DXYN didn't run yet
    c.tickTimers();
    c.step();
    expect(c.v[1]).toBe(5);
  });

  test("drawing sets the 'screen changed' flag", () => {
    const c = run([0xa300, 0xd011], 2);
    expect(c.drawFlag).toBe(true);
  });
});

describe("bad input", () => {
  test("an unknown opcode throws with its address", () => {
    expect(() => run([0xffff])).toThrow(/ffff.*0x200/i);
  });
});
