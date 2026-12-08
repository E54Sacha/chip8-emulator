// Turns an opcode into assembly (Cowgod's names) and a plain-English line, for the CPU viewer and the MCP server.
// The CPU never uses this: it decodes on its own in chip8.ts.

export type Instruction = { asm: string; explain: string };

const UNKNOWN: Instruction = { asm: "???", explain: "Not a CHIP-8 instruction (data, or a bug)" };
const h = (n: number, width: number) => n.toString(16).toUpperCase().padStart(width, "0");

export function disassemble(opcode: number): Instruction {
  const X = `V${h((opcode >> 8) & 0xf, 1)}`;
  const Y = `V${h((opcode >> 4) & 0xf, 1)}`;
  const n = opcode & 0xf;
  const NN = h(opcode & 0xff, 2);
  const NNN = h(opcode & 0xfff, 3);
  const is = (asm: string, explain: string): Instruction => ({ asm, explain });

  switch (opcode >> 12) {
    case 0x0:
      if (opcode === 0x00e0) return is("CLS", "Clear the screen");
      if (opcode === 0x00ee) return is("RET", "Return from a subroutine");
      return is(`SYS ${NNN}`, "Machine-code call (ignored)");
    case 0x1:
      return is(`JP ${NNN}`, `Jump to 0x${NNN}`);
    case 0x2:
      return is(`CALL ${NNN}`, `Call the subroutine at 0x${NNN}`);
    case 0x3:
      return is(`SE ${X}, ${NN}`, `Skip the next instruction if ${X} = 0x${NN}`);
    case 0x4:
      return is(`SNE ${X}, ${NN}`, `Skip the next instruction if ${X} ≠ 0x${NN}`);
    case 0x5:
      return n === 0 ? is(`SE ${X}, ${Y}`, `Skip the next instruction if ${X} = ${Y}`) : UNKNOWN;
    case 0x6:
      return is(`LD ${X}, ${NN}`, `Set ${X} to 0x${NN}`);
    case 0x7:
      return is(`ADD ${X}, ${NN}`, `Add 0x${NN} to ${X} (no carry flag)`);
    case 0x8:
      return arithmetic(n, X, Y);
    case 0x9:
      return n === 0 ? is(`SNE ${X}, ${Y}`, `Skip the next instruction if ${X} ≠ ${Y}`) : UNKNOWN;
    case 0xa:
      return is(`LD I, ${NNN}`, `Set I to 0x${NNN}`);
    case 0xb:
      return is(`JP V0, ${NNN}`, `Jump to 0x${NNN} + V0`);
    case 0xc:
      return is(`RND ${X}, ${NN}`, `Set ${X} to a random byte AND 0x${NN}`);
    case 0xd:
      return is(`DRW ${X}, ${Y}, ${h(n, 1)}`, `Draw a ${n}-row sprite from I at (${X}, ${Y}), VF = 1 on collision`);
    case 0xe:
      if (NN === "9E") return is(`SKP ${X}`, `Skip the next instruction if the key in ${X} is down`);
      if (NN === "A1") return is(`SKNP ${X}`, `Skip the next instruction if the key in ${X} is up`);
      return UNKNOWN;
    default:
      return misc(NN, X);
  }
}

function arithmetic(n: number, X: string, Y: string): Instruction {
  const is = (asm: string, explain: string): Instruction => ({ asm: `${asm} ${X}, ${Y}`, explain });
  switch (n) {
    case 0x0: return is("LD", `Set ${X} to ${Y}`);
    case 0x1: return is("OR", `${X} = ${X} OR ${Y}`);
    case 0x2: return is("AND", `${X} = ${X} AND ${Y}`);
    case 0x3: return is("XOR", `${X} = ${X} XOR ${Y}`);
    case 0x4: return is("ADD", `${X} = ${X} + ${Y}, VF = 1 on carry`);
    case 0x5: return is("SUB", `${X} = ${X} − ${Y}, VF = 0 on borrow`);
    case 0x6: return is("SHR", "Shift right by 1, VF = the bit shifted out");
    case 0x7: return is("SUBN", `${X} = ${Y} − ${X}, VF = 0 on borrow`);
    case 0xe: return is("SHL", "Shift left by 1, VF = the bit shifted out");
    default: return UNKNOWN;
  }
}

function misc(NN: string, X: string): Instruction {
  const is = (asm: string, explain: string): Instruction => ({ asm, explain });
  switch (NN) {
    case "07": return is(`LD ${X}, DT`, `Set ${X} to the delay timer`);
    case "0A": return is(`LD ${X}, K`, `Wait for a key press and release, store it in ${X}`);
    case "15": return is(`LD DT, ${X}`, `Set the delay timer to ${X}`);
    case "18": return is(`LD ST, ${X}`, `Set the sound timer to ${X} (beeps while above 0)`);
    case "1E": return is(`ADD I, ${X}`, `Add ${X} to I`);
    case "29": return is(`LD F, ${X}`, `Point I at the font digit in ${X}`);
    case "33": return is(`LD B, ${X}`, `Store ${X} as 3 decimal digits at I, I+1, I+2`);
    case "55": return is(`LD [I], ${X}`, `Store V0 to ${X} in memory from I`);
    case "65": return is(`LD ${X}, [I]`, `Load V0 to ${X} from memory at I`);
    default: return UNKNOWN;
  }
}
