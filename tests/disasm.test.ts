import { describe, expect, test } from "vitest";
import { disassemble } from "../src/core/disasm";

// One row per opcode: [opcode, assembly (Cowgod's names), plain-English explanation].
const CASES: [number, string, string][] = [
  [0x00e0, "CLS", "Clear the screen"],
  [0x00ee, "RET", "Return from a subroutine"],
  [0x0123, "SYS 123", "Machine-code call (ignored)"],
  [0x1228, "JP 228", "Jump to 0x228"],
  [0x2abc, "CALL ABC", "Call the subroutine at 0xABC"],
  [0x3a02, "SE VA, 02", "Skip the next instruction if VA = 0x02"],
  [0x4a02, "SNE VA, 02", "Skip the next instruction if VA ≠ 0x02"],
  [0x5ab0, "SE VA, VB", "Skip the next instruction if VA = VB"],
  [0x6a02, "LD VA, 02", "Set VA to 0x02"],
  [0x7a02, "ADD VA, 02", "Add 0x02 to VA (no carry flag)"],
  [0x8ab0, "LD VA, VB", "Set VA to VB"],
  [0x8ab1, "OR VA, VB", "VA = VA OR VB"],
  [0x8ab2, "AND VA, VB", "VA = VA AND VB"],
  [0x8ab3, "XOR VA, VB", "VA = VA XOR VB"],
  [0x8ab4, "ADD VA, VB", "VA = VA + VB, VF = 1 on carry"],
  [0x8ab5, "SUB VA, VB", "VA = VA − VB, VF = 0 on borrow"],
  [0x8ab6, "SHR VA, VB", "Shift right by 1, VF = the bit shifted out"],
  [0x8ab7, "SUBN VA, VB", "VA = VB − VA, VF = 0 on borrow"],
  [0x8abe, "SHL VA, VB", "Shift left by 1, VF = the bit shifted out"],
  [0x9ab0, "SNE VA, VB", "Skip the next instruction if VA ≠ VB"],
  [0xa2f0, "LD I, 2F0", "Set I to 0x2F0"],
  [0xb300, "JP V0, 300", "Jump to 0x300 + V0"],
  [0xca0f, "RND VA, 0F", "Set VA to a random byte AND 0x0F"],
  [0xdab5, "DRW VA, VB, 5", "Draw a 5-row sprite from I at (VA, VB), VF = 1 on collision"],
  [0xea9e, "SKP VA", "Skip the next instruction if the key in VA is down"],
  [0xeaa1, "SKNP VA", "Skip the next instruction if the key in VA is up"],
  [0xfa07, "LD VA, DT", "Set VA to the delay timer"],
  [0xfa0a, "LD VA, K", "Wait for a key press and release, store it in VA"],
  [0xfa15, "LD DT, VA", "Set the delay timer to VA"],
  [0xfa18, "LD ST, VA", "Set the sound timer to VA (beeps while above 0)"],
  [0xfa1e, "ADD I, VA", "Add VA to I"],
  [0xfa29, "LD F, VA", "Point I at the font digit in VA"],
  [0xfa33, "LD B, VA", "Store VA as 3 decimal digits at I, I+1, I+2"],
  [0xfa55, "LD [I], VA", "Store V0 to VA in memory from I"],
  [0xfa65, "LD VA, [I]", "Load V0 to VA from memory at I"],
];

describe("disassemble", () => {
  for (const [opcode, asm, explain] of CASES) {
    test(`${opcode.toString(16).toUpperCase().padStart(4, "0")} is ${asm}`, () => {
      expect(disassemble(opcode)).toEqual({ asm, explain });
    });
  }

  test.each([0x5ab1, 0x8ab8, 0x9ab1, 0xea00, 0xfa00, 0xffff])("%s is not a valid instruction", (opcode) => {
    expect(disassemble(opcode)).toEqual({ asm: "???", explain: "Not a CHIP-8 instruction (data, or a bug)" });
  });
});
