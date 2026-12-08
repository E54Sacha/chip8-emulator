// What the MCP tools do, on the same CPU core as the page. Every method returns plain text for Claude
// (or throws an Error whose message says what to do instead). server.ts only wires these to MCP.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, extname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Chip8, DISPLAY_HEIGHT, DISPLAY_WIDTH, MEMORY_SIZE } from "../src/core/chip8.ts";
import { disassemble } from "../src/core/disasm.ts";
import { ROMS } from "../src/roms.ts";
import { screenToPng } from "./png.ts";

const ROMS_DIR = fileURLToPath(new URL("../public/roms/", import.meta.url));
const PROJECT_DIR = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
const DEFAULT_SPEED = 12;
const TAP_FRAMES = 4;

const hex = (n: number, width: number) => n.toString(16).toUpperCase().padStart(width, "0");

export type RunUntil = { pc?: number; opcode?: string; maxInstructions?: number };
export type KeyAction = "down" | "up" | "tap";

export class Debugger {
  machine = new Chip8();
  /** Instructions per 60 Hz frame, from the ROM list (12 for anything else). */
  speed = DEFAULT_SPEED;
  frames = 0;
  instructions = 0;
  private loaded: string | null = null;
  private crashed: string | null = null;

  /** Loads a bundled ROM by title or file name (any case), or a .ch8 file by path. Restarts the machine. */
  loadRom(name: string): string {
    const wanted = name.trim().toLowerCase();
    const rom = ROMS.find((r) => r.title.toLowerCase() === wanted || basename(r.file).toLowerCase() === wanted);
    if (rom) {
      const bytes = readFileSync(ROMS_DIR + rom.file);
      this.loadProgram(bytes, rom.title, rom.speed);
      this.machine.setQuirks(rom.quirks);
      const quirks = Object.entries(rom.quirks).map(([k, v]) => `${k}=${v ? "on" : "off"}`).join(", ");
      return `Loaded ${rom.title} (${bytes.length} bytes) at 0x200. Speed: ${rom.speed} instructions per frame. Quirks: ${quirks}.\n${this.next()}`;
    }
    const file = safeRomPath(name);
    if (file) {
      const bytes = readFileSync(file);
      this.loadProgram(bytes, basename(file));
      return `Loaded ${basename(file)} (${bytes.length} bytes) at 0x200. Speed: ${DEFAULT_SPEED} instructions per frame, COSMAC VIP quirks.\n${this.next()}`;
    }
    const names = ROMS.map((r) => `${r.title} (${r.kind})`).join(", ");
    throw new Error(`No ROM called "${name}". Available: ${names}. A path to a .ch8 file inside the project also works.`);
  }

  /** Loads raw bytes (for tests, and used by loadRom). */
  loadProgram(bytes: Uint8Array, name: string, speed = DEFAULT_SPEED): void {
    this.machine = new Chip8();
    this.machine.loadRom(bytes);
    this.speed = speed;
    this.frames = 0;
    this.instructions = 0;
    this.loaded = name;
    this.crashed = null;
  }

  /** Runs `count` instructions one at a time, like the page's Step button. */
  step(count = 1): string {
    this.ready();
    const before = this.snapshot();
    const first = this.machine.pc;
    let ran = 0;
    while (ran < count && !this.crashed) {
      this.guarded(() => this.machine.stepInstruction());
      ran++;
    }
    const what = count === 1 ? `Ran: ${this.describeAt(first)}` : `Ran ${ran} instructions.`;
    return [what, this.crashed ?? "", this.changes(before), this.next()].filter(Boolean).join("\n");
  }

  /** Runs `count` frames at game speed: `speed` instructions, then a 60 Hz timer tick, per frame. */
  runFrames(count: number): string {
    this.ready();
    const before = this.snapshot();
    let done = 0;
    while (done < count && !this.crashed) {
      this.frame();
      done++;
    }
    return [`Ran ${done} frames (${(done / 60).toFixed(2)} s of game time).`, this.crashed ?? "", this.changes(before), this.next()]
      .filter(Boolean)
      .join("\n");
  }

  /**
   * Runs at game speed until the next instruction is at `pc`, or matches `opcode` (4 hex digits, x = any digit,
   * e.g. "8xx5"). Stops before running it. The instruction it starts on never counts, so calling it again
   * finds the next match.
   */
  runUntil({ pc, opcode, maxInstructions = 100_000 }: RunUntil): string {
    this.ready();
    if (pc === undefined && opcode === undefined) throw new Error("Give pc or opcode (or both).");
    const pattern = opcode === undefined ? null : parsePattern(opcode);
    const before = this.snapshot();
    let executed = 0;
    let slot = 0;
    while (!this.crashed) {
      const m = this.machine;
      if (!m.waitingForFrame) {
        if (executed > 0 && (m.pc === pc || (pattern && pattern.test(m.peekOpcode())))) {
          return [`Stopped at ${this.describeAt(m.pc)} after ${executed} instructions.`, this.changes(before)].filter(Boolean).join("\n");
        }
        if (executed === maxInstructions) {
          return [`Not reached after ${maxInstructions} instructions.`, this.changes(before), this.next()].filter(Boolean).join("\n");
        }
        executed++;
        this.instructions++;
      }
      this.guarded(() => m.step(), false);
      if (++slot === this.speed) {
        slot = 0;
        m.tickTimers();
        this.frames++;
      }
    }
    return [this.crashed, this.changes(before)].filter(Boolean).join("\n");
  }

  /** down / up hold or release a key. tap holds it for 4 frames, releases it, then runs 4 more frames. */
  pressKey(key: number, action: KeyAction): string {
    this.ready();
    if (!Number.isInteger(key) || key < 0 || key > 0xf) throw new Error("key is a CHIP-8 key, 0 to F.");
    const name = hex(key, 1);
    if (action === "tap") {
      this.machine.keys[key] = true;
      for (let f = 0; f < TAP_FRAMES && !this.crashed; f++) this.frame();
      this.machine.keys[key] = false;
      for (let f = 0; f < TAP_FRAMES && !this.crashed; f++) this.frame();
      return [`Tapped key ${name} (held ${TAP_FRAMES} frames, then ${TAP_FRAMES} frames after).`, this.crashed ?? "", this.next()].filter(Boolean).join("\n");
    }
    this.machine.keys[key] = action === "down";
    return `Key ${name} is now ${action === "down" ? "held down" : "released"}. Nothing ran: use step, run_frames or run_until.`;
  }

  registers(): string {
    this.ready(false);
    const m = this.machine;
    const vs = Array.from(m.v, (value, r) => `V${hex(r, 1)}=${hex(value, 2)}`);
    const stack = Array.from(m.stack.subarray(0, m.sp)).reverse().map((a) => hex(a, 3));
    const keys = m.keys.flatMap((down, k) => (down ? [hex(k, 1)] : []));
    return [
      vs.slice(0, 8).join(" "),
      vs.slice(8).join(" "),
      `PC=${hex(m.pc, 3)}  I=${hex(m.i, 3)}  SP=${m.sp}`,
      `DT=${hex(m.delayTimer, 2)}  ST=${hex(m.soundTimer, 2)}`,
      `Stack (newest first): ${stack.join(" ") || "empty"}`,
      `Keys held: ${keys.join(" ") || "none"}`,
      `Waiting for the next frame (display wait): ${m.waitingForFrame ? "yes" : "no"}`,
      this.crashed ?? "",
      this.next(),
      `So far: ${this.instructions} instructions, ${this.frames} frames, ROM ${this.loaded}.`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  /** `length` bytes from `address`, as hex rows of 16, or decoded two bytes at a time. */
  dumpMemory(address: number, length = 64, asInstructions = false): string {
    this.ready(false);
    if (address < 0 || length < 1 || length > 1024) throw new Error("address must be 0 or more, and length 1 to 1024.");
    if (address + length > MEMORY_SIZE) throw new Error(`That reads past the end of memory (FFF).`);
    const mem = this.machine.memory;
    const lines: string[] = [];
    if (asInstructions) {
      for (let a = address; a + 1 < address + length; a += 2) {
        const { asm, explain } = disassemble((mem[a] << 8) | mem[a + 1]);
        lines.push(`${hex(a, 3)}  ${hex((mem[a] << 8) | mem[a + 1], 4)}  ${asm}  (${explain})`);
      }
    } else {
      for (let a = address; a < address + length; a += 16) {
        const bytes = Array.from(mem.subarray(a, Math.min(a + 16, address + length)), (b) => hex(b, 2));
        lines.push(`${hex(a, 3)}: ${bytes.join(" ")}`);
      }
    }
    return lines.join("\n");
  }

  /** The 64 × 32 screen, # = lit pixel. */
  screenText(): string {
    this.ready(false);
    const rows: string[] = [];
    for (let y = 0; y < DISPLAY_HEIGHT; y++) {
      let row = "";
      for (let x = 0; x < DISPLAY_WIDTH; x++) row += this.machine.display[y * DISPLAY_WIDTH + x] ? "#" : ".";
      rows.push(row);
    }
    return rows.join("\n");
  }

  screenPng(): Buffer {
    this.ready(false);
    return screenToPng(this.machine.display, DISPLAY_WIDTH, DISPLAY_HEIGHT);
  }

  // --- helpers ---

  /**
   * Throws if there's no ROM. `mustRun`: the call runs the CPU, so it's refused after a crash. Reading
   * (registers, memory, screen) still works then: that's when it's most useful.
   */
  private ready(mustRun = true): void {
    if (!this.loaded) throw new Error("No ROM loaded: call load_rom first.");
    if (mustRun && this.crashed) throw new Error(`The program crashed (${this.crashed}). Call load_rom to restart it.`);
  }

  private frame(): void {
    for (let s = 0; s < this.speed && !this.crashed; s++) {
      // A slot spent waiting for the next frame (display wait) runs nothing, so it isn't counted.
      this.guarded(() => this.machine.step(), !this.machine.waitingForFrame);
    }
    this.machine.tickTimers();
    this.frames++;
  }

  /** Runs one CPU call; a thrown error becomes the crash message. */
  private guarded(run: () => void, count = true): void {
    const at = this.machine.pc;
    try {
      run();
      if (count) this.instructions++;
    } catch (e) {
      this.crashed = `Crashed at ${hex(at, 3)}: ${(e as Error).message}`;
    }
  }

  private describeAt(address: number): string {
    const m = this.machine.memory;
    const opcode = (m[address & 0xfff] << 8) | m[(address + 1) & 0xfff];
    const { asm, explain } = disassemble(opcode);
    return `${hex(address, 3)}  ${hex(opcode, 4)}  ${asm}  (${explain})`;
  }

  private next(): string {
    return `Next: ${this.describeAt(this.machine.pc)}`;
  }

  private snapshot(): Record<string, string> {
    const m = this.machine;
    const s: Record<string, string> = {};
    m.v.forEach((value, r) => (s[`V${hex(r, 1)}`] = hex(value, 2)));
    s.I = hex(m.i, 3);
    s.SP = String(m.sp);
    s.DT = hex(m.delayTimer, 2);
    s.ST = hex(m.soundTimer, 2);
    return s;
  }

  /** "Changed: VA 00→02, I 000→2F0", or nothing. */
  private changes(before: Record<string, string>): string {
    const after = this.snapshot();
    const diff = Object.keys(after).filter((k) => after[k] !== before[k]).map((k) => `${k} ${before[k]}→${after[k]}`);
    return diff.length ? `Changed: ${diff.join(", ")}` : "";
  }
}

/**
 * A path load_rom may read, or null if nothing is there. Only .ch8 files inside the project, so a confused
 * or injected tool call can't read other files (dump_memory would hand their bytes back). Throws on a
 * path that is refused.
 */
function safeRomPath(name: string): string | null {
  // Every check below happens before the disk is touched: on Windows, merely checking a network path
  // (\\server\share) can send the user's login hash to that server.
  if (/^[\\/]{2}/.test(name)) throw new Error("Refused: network or device paths can't be loaded.");
  const looksLikePath = /[\\/:]/.test(name);
  if (extname(name).toLowerCase() !== ".ch8") {
    if (looksLikePath) throw new Error("Refused: load_rom reads only .ch8 files.");
    return null; // a plain name that isn't a ROM title: the caller lists the titles
  }
  const resolved = resolve(PROJECT_DIR, name);
  if (!isInside(resolved)) throw new Error("Refused: the .ch8 file must be inside the project folder.");
  if (!existsSync(resolved)) return null;
  // Checked again after following links, in case one inside the project points outside it.
  const real = realpathSync(resolved);
  if (!isInside(real)) throw new Error("Refused: the .ch8 file must be inside the project folder.");
  return real;
}

function isInside(path: string): boolean {
  const inside = relative(PROJECT_DIR, path);
  return inside !== "" && !inside.startsWith("..") && !isAbsolute(inside);
}

/** "8xx5" → a test on opcodes. */
function parsePattern(text: string): { test: (opcode: number) => boolean } {
  const clean = text.trim().replace(/^0x/i, "").toUpperCase();
  if (!/^[0-9A-FX]{4}$/.test(clean)) throw new Error(`opcode must be 4 hex digits, with x for any digit (like "8xx5"), not "${text}".`);
  return { test: (opcode) => [...hex(opcode, 4)].every((digit, n) => clean[n] === "X" || clean[n] === digit) };
}
