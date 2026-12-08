// The CHIP-8 machine: memory, registers, stack, timers, screen and keys.
// No browser code here, so the same CPU runs in the page, in the tests and in the MCP server.
// Behaviour follows the original COSMAC VIP interpreter (the "quirks" the Timendus test ROMs check).

export const MEMORY_SIZE = 4096;
export const PROGRAM_START = 0x200;
export const FONT_START = 0x50;
export const DISPLAY_WIDTH = 64;
export const DISPLAY_HEIGHT = 32;
const STACK_SIZE = 16;

/** The 16 hex digits 0-F, 5 bytes each (4 pixels wide, 5 tall). */
const FONT = [
  0xf0, 0x90, 0x90, 0x90, 0xf0, // 0
  0x20, 0x60, 0x20, 0x20, 0x70, // 1
  0xf0, 0x10, 0xf0, 0x80, 0xf0, // 2
  0xf0, 0x10, 0xf0, 0x10, 0xf0, // 3
  0x90, 0x90, 0xf0, 0x10, 0x10, // 4
  0xf0, 0x80, 0xf0, 0x10, 0xf0, // 5
  0xf0, 0x80, 0xf0, 0x90, 0xf0, // 6
  0xf0, 0x10, 0x20, 0x40, 0x40, // 7
  0xf0, 0x90, 0xf0, 0x90, 0xf0, // 8
  0xf0, 0x90, 0xf0, 0x10, 0xf0, // 9
  0xf0, 0x90, 0xf0, 0x90, 0x90, // A
  0xe0, 0x90, 0xe0, 0x90, 0xe0, // B
  0xf0, 0x80, 0x80, 0x80, 0xf0, // C
  0xe0, 0x90, 0x90, 0x90, 0xe0, // D
  0xf0, 0x80, 0xf0, 0x80, 0xf0, // E
  0xf0, 0x80, 0xf0, 0x80, 0x80, // F
];

/** The 6 behaviours CHIP-8 interpreters disagree on. Each game expects one side of each. */
export type Quirks = {
  /** 8XY1 / 8XY2 / 8XY3 set VF to 0. */
  vfReset: boolean;
  /** FX55 / FX65 move I past the registers they store or load. */
  memoryIncrement: boolean;
  /** After a draw, the CPU waits for the next 60 Hz frame (limits drawing to 60 sprites a second). */
  displayWait: boolean;
  /** Sprites are cut off at the screen edges (otherwise they wrap around to the other side). */
  clipping: boolean;
  /** 8XY6 / 8XYE shift VY into VX (otherwise they shift VX in place). */
  shiftUsesVY: boolean;
  /** BNNN jumps to XNN + VX (otherwise NNN + V0). */
  jumpUsesVX: boolean;
};

/** The original 1977 interpreter on the COSMAC VIP. What the Timendus quirks test expects for "CHIP-8". */
export const VIP_QUIRKS: Quirks = {
  vfReset: true,
  memoryIncrement: true,
  displayWait: true,
  clipping: true,
  shiftUsesVY: true,
  jumpUsesVX: false,
};

/** Octo's defaults, which most games from the CHIP-8 Archive were written and tested with. */
export const OCTO_QUIRKS: Quirks = {
  vfReset: false,
  memoryIncrement: true,
  displayWait: false,
  clipping: false,
  shiftUsesVY: true,
  jumpUsesVX: false,
};

export type Chip8Options = {
  /** Returns a byte 0-255. Injectable so CXNN can be tested. */
  random?: () => number;
  /** Defaults to the COSMAC VIP's behaviour. */
  quirks?: Partial<Quirks>;
};

const hex = (n: number, width: number) => n.toString(16).padStart(width, "0");

export class Chip8 {
  readonly memory = new Uint8Array(MEMORY_SIZE);
  /** V0-VF. VF doubles as the flag register. */
  readonly v = new Uint8Array(16);
  readonly stack = new Uint16Array(STACK_SIZE);
  /** 1 = pixel on, row by row. */
  readonly display = new Uint8Array(DISPLAY_WIDTH * DISPLAY_HEIGHT);
  /** Which of the 16 keys (0-F) are held down. Set by the page or the debugger. */
  readonly keys: boolean[] = new Array(16).fill(false);

  i = 0;
  pc = PROGRAM_START;
  sp = 0;
  delayTimer = 0;
  soundTimer = 0;
  /** True when the screen changed since the page last drew it; the page resets it. */
  drawFlag = false;

  /** Display wait: after a draw, the CPU pauses until the next 60 Hz frame. Read it, don't set it. */
  waitingForFrame = false;
  /** FX0A: the key seen pressed, waiting for its release. */
  private keyHeld: number | null = null;
  private readonly random: () => number;
  /** Can be changed between games (setQuirks). */
  quirks: Quirks;

  constructor(options: Chip8Options = {}) {
    this.random = options.random ?? (() => Math.floor(Math.random() * 256));
    this.quirks = { ...VIP_QUIRKS, ...options.quirks };
    this.reset();
  }

  setQuirks(quirks: Partial<Quirks>): void {
    this.quirks = { ...VIP_QUIRKS, ...quirks };
  }

  /** Power-on state, keeping the loaded program out (use loadRom). */
  reset(): void {
    this.memory.fill(0);
    this.memory.set(FONT, FONT_START);
    this.v.fill(0);
    this.stack.fill(0);
    this.display.fill(0);
    this.keys.fill(false);
    this.i = 0;
    this.pc = PROGRAM_START;
    this.sp = 0;
    this.delayTimer = 0;
    this.soundTimer = 0;
    this.drawFlag = true;
    this.waitingForFrame = false;
    this.keyHeld = null;
  }

  /** Resets the machine and copies the program to 0x200. */
  loadRom(rom: Uint8Array): void {
    if (rom.length > MEMORY_SIZE - PROGRAM_START) {
      throw new Error(`ROM too big: ${rom.length} bytes, at most ${MEMORY_SIZE - PROGRAM_START}`);
    }
    this.reset();
    this.memory.set(rom, PROGRAM_START);
  }

  /** Called 60 times a second: counts the timers down and ends the display wait. */
  tickTimers(): void {
    if (this.delayTimer > 0) this.delayTimer--;
    if (this.soundTimer > 0) this.soundTimer--;
    this.waitingForFrame = false;
  }

  /** The opcode at PC, without running it (for the debugger). */
  peekOpcode(): number {
    return (this.memory[this.pc & 0xfff] << 8) | this.memory[(this.pc + 1) & 0xfff];
  }

  /**
   * For the debugger's Step: runs exactly one instruction. If the CPU is waiting for the next frame
   * (display wait), that frame passes first, timers included, so Step never looks stuck.
   */
  stepInstruction(): void {
    if (this.waitingForFrame) this.tickTimers();
    this.step();
  }

  /** Fetch, decode and execute one instruction. Does nothing while waiting for the next frame. */
  step(): void {
    if (this.waitingForFrame) return;

    const opcode = this.peekOpcode();
    const address = this.pc;
    this.pc = (this.pc + 2) & 0xfff;

    const x = (opcode >> 8) & 0xf;
    const y = (opcode >> 4) & 0xf;
    const n = opcode & 0xf;
    const nn = opcode & 0xff;
    const nnn = opcode & 0xfff;
    const v = this.v;
    const unknown = () => new Error(`Unknown opcode ${hex(opcode, 4)} at 0x${hex(address, 3)}`);

    switch (opcode >> 12) {
      case 0x0:
        if (opcode === 0x00e0) {
          this.display.fill(0);
          this.drawFlag = true;
        } else if (opcode === 0x00ee) {
          if (this.sp === 0) throw new Error(`Stack underflow: return with an empty stack at 0x${hex(address, 3)}`);
          this.pc = this.stack[--this.sp];
        }
        // 0NNN: call to machine code on the original computer; ignored by modern interpreters.
        break;
      case 0x1:
        this.pc = nnn;
        break;
      case 0x2:
        if (this.sp === STACK_SIZE) throw new Error(`Stack overflow: more than ${STACK_SIZE} nested calls at 0x${hex(address, 3)}`);
        this.stack[this.sp++] = this.pc;
        this.pc = nnn;
        break;
      case 0x3:
        if (v[x] === nn) this.skip();
        break;
      case 0x4:
        if (v[x] !== nn) this.skip();
        break;
      case 0x5:
        if (n !== 0) throw unknown();
        if (v[x] === v[y]) this.skip();
        break;
      case 0x6:
        v[x] = nn;
        break;
      case 0x7:
        v[x] = (v[x] + nn) & 0xff;
        break;
      case 0x8:
        this.arithmetic(x, y, n, unknown);
        break;
      case 0x9:
        if (n !== 0) throw unknown();
        if (v[x] !== v[y]) this.skip();
        break;
      case 0xa:
        this.i = nnn;
        break;
      case 0xb:
        this.pc = (nnn + v[this.quirks.jumpUsesVX ? x : 0]) & 0xfff;
        break;
      case 0xc:
        v[x] = this.random() & nn;
        break;
      case 0xd:
        this.draw(v[x], v[y], n);
        break;
      case 0xe:
        if (nn === 0x9e) {
          if (this.keys[v[x] & 0xf]) this.skip();
        } else if (nn === 0xa1) {
          if (!this.keys[v[x] & 0xf]) this.skip();
        } else throw unknown();
        break;
      case 0xf:
        this.misc(x, nn, address, unknown);
        break;
    }
  }

  private skip(): void {
    this.pc = (this.pc + 2) & 0xfff;
  }

  /** 8XYN. The flag is written after the result, so VF as the target keeps the flag. */
  private arithmetic(x: number, y: number, n: number, unknown: () => Error): void {
    const v = this.v;
    const vfReset = this.quirks.vfReset;
    // Shifts read VY on the COSMAC VIP; later interpreters shift VX in place.
    const shiftSource = this.quirks.shiftUsesVY ? v[y] : v[x];
    let flag: number;
    switch (n) {
      case 0x0:
        v[x] = v[y];
        return;
      // OR / AND / XOR reset VF on the COSMAC VIP.
      case 0x1:
        v[x] |= v[y];
        if (vfReset) v[0xf] = 0;
        return;
      case 0x2:
        v[x] &= v[y];
        if (vfReset) v[0xf] = 0;
        return;
      case 0x3:
        v[x] ^= v[y];
        if (vfReset) v[0xf] = 0;
        return;
      case 0x4: {
        const sum = v[x] + v[y];
        v[x] = sum & 0xff;
        flag = sum > 0xff ? 1 : 0;
        break;
      }
      case 0x5:
        flag = v[x] >= v[y] ? 1 : 0;
        v[x] = (v[x] - v[y]) & 0xff;
        break;
      case 0x7:
        flag = v[y] >= v[x] ? 1 : 0;
        v[x] = (v[y] - v[x]) & 0xff;
        break;
      case 0x6:
        flag = shiftSource & 1;
        v[x] = shiftSource >> 1;
        break;
      case 0xe:
        flag = (shiftSource >> 7) & 1;
        v[x] = (shiftSource << 1) & 0xff;
        break;
      default:
        throw unknown();
    }
    v[0xf] = flag;
  }

  /** DXYN: XOR an N-row sprite from I at (vx, vy). The start always wraps; the rest is clipped or wraps (quirk). */
  private draw(vx: number, vy: number, rows: number): void {
    const startX = vx % DISPLAY_WIDTH;
    const startY = vy % DISPLAY_HEIGHT;
    const clip = this.quirks.clipping;
    let collision = 0;
    for (let row = 0; row < rows; row++) {
      let y = startY + row;
      if (y >= DISPLAY_HEIGHT) {
        if (clip) break;
        y %= DISPLAY_HEIGHT;
      }
      const bits = this.memory[(this.i + row) & 0xfff];
      for (let col = 0; col < 8; col++) {
        let x = startX + col;
        if (x >= DISPLAY_WIDTH) {
          if (clip) break;
          x %= DISPLAY_WIDTH;
        }
        if ((bits >> (7 - col)) & 1) {
          const index = y * DISPLAY_WIDTH + x;
          if (this.display[index]) collision = 1;
          this.display[index] ^= 1;
        }
      }
    }
    this.v[0xf] = collision;
    this.drawFlag = true;
    if (this.quirks.displayWait) this.waitingForFrame = true;
  }

  private misc(x: number, nn: number, address: number, unknown: () => Error): void {
    const v = this.v;
    switch (nn) {
      case 0x07:
        v[x] = this.delayTimer;
        break;
      case 0x0a:
        // Wait for a key press AND its release, like the COSMAC VIP. Re-run this instruction until then.
        if (this.keyHeld === null) {
          const pressed = this.keys.indexOf(true);
          if (pressed !== -1) this.keyHeld = pressed;
          this.pc = address;
        } else if (this.keys[this.keyHeld]) {
          this.pc = address;
        } else {
          v[x] = this.keyHeld;
          this.keyHeld = null;
        }
        break;
      case 0x15:
        this.delayTimer = v[x];
        break;
      case 0x18:
        this.soundTimer = v[x];
        break;
      case 0x1e:
        this.i = (this.i + v[x]) & 0xfff;
        break;
      case 0x29:
        this.i = FONT_START + (v[x] & 0xf) * 5;
        break;
      case 0x33:
        this.memory[this.i & 0xfff] = Math.floor(v[x] / 100);
        this.memory[(this.i + 1) & 0xfff] = Math.floor(v[x] / 10) % 10;
        this.memory[(this.i + 2) & 0xfff] = v[x] % 10;
        break;
      // Store / load V0..VX; I moves past them on the COSMAC VIP.
      case 0x55:
        for (let r = 0; r <= x; r++) this.memory[(this.i + r) & 0xfff] = v[r];
        if (this.quirks.memoryIncrement) this.i = (this.i + x + 1) & 0xfff;
        break;
      case 0x65:
        for (let r = 0; r <= x; r++) v[r] = this.memory[(this.i + r) & 0xfff];
        if (this.quirks.memoryIncrement) this.i = (this.i + x + 1) & 0xfff;
        break;
      default:
        throw unknown();
    }
  }
}
