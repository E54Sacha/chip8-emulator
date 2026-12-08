// The MCP server's tools, tested without the MCP layer.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { Debugger } from "../mcp/debugger.ts";

const program = (...words: number[]) => Uint8Array.from(words.flatMap((w) => [w >> 8, w & 0xff]));

describe("load_rom", () => {
  test("finds a ROM by title, any case", () => {
    const d = new Debugger();
    expect(d.loadRom("ibm logo")).toMatch(/Loaded IBM logo .*132 bytes/);
    expect(d.machine.memory[0x200]).toBe(0x00);
    expect(d.machine.memory[0x201]).toBe(0xe0);
  });

  test("finds a ROM by file name, and uses the game's speed and quirks", () => {
    const d = new Debugger();
    expect(d.loadRom("br8kout.ch8")).toMatch(/Loaded Br8kout/);
    expect(d.speed).toBe(7);
    expect(d.machine.quirks.displayWait).toBe(false);
  });

  test("a path works only for a .ch8 file inside the project", () => {
    const d = new Debugger();
    expect(d.loadRom("public/roms/tests/2-ibm-logo.ch8")).toMatch(/Loaded 2-ibm-logo.ch8 \(132 bytes\)/);
    expect(() => d.loadRom("package.json")).toThrow(/No ROM called "package.json"/); // a bare name: never read from disk
    expect(() => d.loadRom("./package.json")).toThrow(/only \.ch8 files/);
    const outside = join(mkdtempSync(join(tmpdir(), "chip8-")), "game.ch8");
    writeFileSync(outside, program(0x1200));
    expect(() => d.loadRom(outside)).toThrow(/Refused: the \.ch8 file must be inside the project folder/);
    expect(() => d.loadRom("C:/Windows/win.ini")).toThrow(/only \.ch8 files/);
    for (const unc of ["\\\\server\\share\\game.ch8", "//server/share/game.ch8", "\\/server/share/game.ch8", "\\\\?\\C:\\game.ch8", "\\\\.\\C:\\game.ch8"]) {
      expect(() => d.loadRom(unc)).toThrow(/network or device paths/);
    }
    // Refused before the disk is touched: a path that doesn't exist outside the project still says why.
    expect(() => d.loadRom("../nowhere/missing.ch8")).toThrow(/Refused: the \.ch8 file must be inside the project folder/);
  });

  test("an unknown name lists what exists", () => {
    expect(() => new Debugger().loadRom("tetris")).toThrow(/No ROM called "tetris".*Br8kout/s);
  });

  test("every tool asks for a ROM first", () => {
    expect(() => new Debugger().step()).toThrow(/load_rom first/);
  });
});

describe("step", () => {
  test("runs one instruction and shows what it did", () => {
    const d = new Debugger();
    d.loadProgram(program(0x6a02, 0x7a03), "test");
    const out = d.step();
    expect(out).toMatch(/200  6A02  LD VA, 02/);
    expect(d.machine.v[0xa]).toBe(2);
    expect(out).toMatch(/Next: 202  7A03  ADD VA, 03/);
  });

  test("runs several, and lets a frame pass after a draw (like the page's Step)", () => {
    const d = new Debugger();
    d.loadProgram(program(0xa300, 0xd011, 0x6105), "test");
    d.step(3);
    expect(d.machine.v[1]).toBe(5);
  });

  test("a crash is reported with where it happened, and stops the machine until the next load", () => {
    const d = new Debugger();
    d.loadProgram(program(0x00ee), "test");
    expect(d.step()).toMatch(/Crashed at 200: Stack underflow/);
    expect(() => d.step()).toThrow(/crashed/);
  });
});

describe("run_frames", () => {
  test("runs at the ROM's speed with 60 Hz timers", () => {
    const d = new Debugger();
    d.loadProgram(program(0x603c, 0xf015, 0x1204), "test"); // DT = 60, then loop forever
    d.runFrames(30);
    expect(d.machine.delayTimer).toBe(30);
    expect(d.frames).toBe(30);
  });
});

test("run_frames counts only instructions that ran, not the slots spent waiting after a draw", () => {
  const d = new Debugger();
  d.loadProgram(program(0xa300, 0xd011, 0x1202), "test"); // draw, then jump back to the draw forever
  d.runFrames(10);
  // Per frame: the draw (which then waits out the frame) and, from the 2nd frame on, the jump before it.
  expect(d.instructions).toBe(1 + 1 + 9 * 2);
});

describe("run_until", () => {
  test("stops before the instruction at an address", () => {
    const d = new Debugger();
    d.loadRom("IBM logo");
    expect(d.runUntil({ pc: 0x228 })).toMatch(/Stopped at 228/);
    expect(d.machine.pc).toBe(0x228);
  });

  test("stops before the next instruction matching a pattern (x = any digit)", () => {
    const d = new Debugger();
    d.loadProgram(program(0x6005, 0x6103, 0x8015, 0x1206), "test");
    expect(d.runUntil({ opcode: "8xx5" })).toMatch(/Stopped at 204  8015  SUB V0, V1/);
  });

  test("starting on a match runs past it, so calling it again finds the next one", () => {
    const d = new Debugger();
    d.loadProgram(program(0x7001, 0x7001, 0x1200), "test");
    d.runUntil({ opcode: "7001" });
    expect(d.machine.pc).toBe(0x202);
  });

  test("gives up after max_instructions", () => {
    const d = new Debugger();
    d.loadProgram(program(0x1200), "test");
    expect(d.runUntil({ pc: 0x300, maxInstructions: 50 })).toMatch(/Not reached after 50 instructions/);
  });

  test("a bad pattern is refused", () => {
    const d = new Debugger();
    d.loadProgram(program(0x1200), "test");
    expect(() => d.runUntil({ opcode: "8G" })).toThrow(/4 hex digits/);
    expect(() => d.runUntil({})).toThrow(/pc or opcode/);
  });
});

describe("press_key", () => {
  test("down / up hold and release a key; tap presses and releases it over a few frames", () => {
    const d = new Debugger();
    d.loadProgram(program(0xf00a, 0x1202), "test"); // wait for a key, store it in V0
    d.pressKey(0x7, "down");
    expect(d.machine.keys[7]).toBe(true);
    d.pressKey(0x7, "up");
    d.loadProgram(program(0xf00a, 0x1202), "test");
    d.pressKey(0xb, "tap");
    expect(d.machine.keys[0xb]).toBe(false);
    expect(d.machine.v[0]).toBe(0xb);
  });
});

describe("read_registers and dump_memory", () => {
  test("registers, timers, stack and the next instruction as text", () => {
    const d = new Debugger();
    d.loadProgram(program(0x6a2b, 0x2206, 0x0000, 0xa123), "test");
    d.step(2);
    const out = d.registers();
    expect(out).toMatch(/VA=2B/);
    expect(out).toMatch(/PC=206 {2}I=000 {2}SP=1/);
    expect(out).toMatch(/Stack \(newest first\): 204/);
    expect(out).toMatch(/Next: 206  A123  LD I, 123/);
  });

  test("hex rows of 16 bytes", () => {
    const d = new Debugger();
    d.loadProgram(program(0x1234, 0xabcd), "test");
    expect(d.dumpMemory(0x200, 4)).toBe("200: 12 34 AB CD");
  });

  test("or decoded as instructions", () => {
    const d = new Debugger();
    d.loadProgram(program(0x6a02, 0x1200), "test");
    expect(d.dumpMemory(0x200, 4, true)).toBe("200  6A02  LD VA, 02  (Set VA to 0x02)\n202  1200  JP 200  (Jump to 0x200)");
  });

  test("refuses to read past the end of memory", () => {
    const d = new Debugger();
    d.loadProgram(program(0x1200), "test");
    expect(() => d.dumpMemory(0xffe, 4)).toThrow(/past the end/);
  });
});

describe("screenshot_display", () => {
  test("text: # for a lit pixel", () => {
    const d = new Debugger();
    d.loadRom("IBM logo");
    d.runFrames(60);
    const rows = d.screenText().split("\n");
    expect(rows).toHaveLength(32);
    expect(rows[0]).toHaveLength(64);
    expect(rows.join("")).toContain("########");
  });

  test("PNG: a real 512 × 256 image of the screen", () => {
    const d = new Debugger();
    d.loadRom("IBM logo");
    d.runFrames(60);
    const png = d.screenPng();
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.readUInt32BE(16)).toBe(512);
    expect(png.readUInt32BE(20)).toBe(256);
    // The pixels decompress to one filter byte plus 512 RGB pixels per row.
    const idatAt = png.indexOf("IDAT");
    const raw = inflateSync(png.subarray(idatAt + 4, idatAt + 4 + png.readUInt32BE(idatAt - 4)));
    expect(raw.length).toBe(256 * (1 + 512 * 3));
  });
});
