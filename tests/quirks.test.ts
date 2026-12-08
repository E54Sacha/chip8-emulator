// CHIP-8 interpreters disagree on 6 behaviours ("quirks"). The default is the original COSMAC VIP
// (tested in opcodes.test.ts); games written later in Octo expect the other side of each one.
import { describe, expect, test } from "vitest";
import { Chip8, DISPLAY_WIDTH, OCTO_QUIRKS, type Quirks } from "../src/core/chip8";

function run(words: number[], quirks: Partial<Quirks>, steps = words.length, setup?: (c: Chip8) => void): Chip8 {
  const c = new Chip8({ quirks });
  c.loadRom(Uint8Array.from(words.flatMap((w) => [w >> 8, w & 0xff])));
  setup?.(c);
  for (let s = 0; s < steps; s++) c.step();
  return c;
}

describe("each quirk turned to the non-VIP side", () => {
  test("vfReset off: OR keeps VF", () => {
    expect(run([0x6f05, 0x8121], { vfReset: false }).v[0xf]).toBe(5);
  });

  test("memoryIncrement off: FX55 / FX65 leave I alone", () => {
    expect(run([0xa300, 0xf255], { memoryIncrement: false }).i).toBe(0x300);
    expect(run([0xa300, 0xf265], { memoryIncrement: false }).i).toBe(0x300);
  });

  test("displayWait off: the CPU keeps running after a draw", () => {
    expect(run([0xa300, 0xd011, 0x6105], { displayWait: false }).v[1]).toBe(5);
  });

  test("clipping off: sprites wrap around the edges", () => {
    const c = run([0x603f, 0x611f, 0xa300, 0xd012], { clipping: false }, 4, (c) => c.memory.set([0xc0, 0xc0], 0x300));
    const px = (x: number, y: number) => c.display[y * DISPLAY_WIDTH + x];
    expect(px(63, 31)).toBe(1);
    expect(px(0, 31)).toBe(1); // wrapped right → left
    expect(px(63, 0)).toBe(1); // wrapped bottom → top
    expect(px(0, 0)).toBe(1);
  });

  test("shiftUsesVY off: 8XY6 / 8XYE shift VX in place", () => {
    expect(run([0x6206, 0x6101, 0x8216], { shiftUsesVY: false }).v[2]).toBe(0x03);
    expect(run([0x6206, 0x6101, 0x821e], { shiftUsesVY: false }).v[2]).toBe(0x0c);
  });

  test("jumpUsesVX on: BXNN jumps to XNN + VX", () => {
    expect(run([0x6310, 0x6000, 0xb300], { jumpUsesVX: true }).pc).toBe(0x310);
  });
});

test("Octo's defaults: no VF reset, I moves, no display wait, sprites wrap, shifts read VY", () => {
  expect(OCTO_QUIRKS).toEqual({
    vfReset: false,
    memoryIncrement: true,
    displayWait: false,
    clipping: false,
    shiftUsesVY: true,
    jumpUsesVX: false,
  });
});

describe("stepInstruction (the debugger's Step)", () => {
  const load = (words: number[]) => {
    const c = new Chip8();
    c.loadRom(Uint8Array.from(words.flatMap((w) => [w >> 8, w & 0xff])));
    return c;
  };

  test("after a draw, step() waits for the next frame but stepInstruction() lets it pass and runs the next instruction", () => {
    const c = load([0xa300, 0xd011, 0x6105]);
    c.step();
    c.step(); // the draw: the CPU now waits for the next frame
    c.step();
    expect(c.v[1]).toBe(0); // plain step: nothing ran
    expect(c.waitingForFrame).toBe(true);
    c.stepInstruction();
    expect(c.v[1]).toBe(5);
    expect(c.waitingForFrame).toBe(false);
  });

  test("letting the frame pass also counts the timers down once", () => {
    const c = load([0x6005, 0xf015, 0xa300, 0xd011, 0x6105]);
    for (let s = 0; s < 4; s++) c.stepInstruction(); // ends on the draw
    c.stepInstruction();
    expect(c.delayTimer).toBe(4);
  });

  test("with no wait, stepInstruction() is exactly one step()", () => {
    const c = load([0x6105, 0x6206]);
    c.stepInstruction();
    expect([c.v[1], c.v[2], c.pc]).toEqual([5, 0, 0x202]);
  });
});
