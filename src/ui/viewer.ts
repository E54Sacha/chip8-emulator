// The CPU viewer: the instruction about to run, the registers, the stack and the memory around the PC.
// It only reads the machine. While paused, values changed by the last step light up.
import { MEMORY_SIZE, type Chip8 } from "../core/chip8";
import { disassemble } from "../core/disasm";

const MEMORY_ROWS = 8;
const ROW_BYTES = 8;
const STACK_SLOTS = 16;

const hex = (n: number, width: number) => n.toString(16).toUpperCase().padStart(width, "0");

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

/** A labelled value whose text is only touched when it changes. */
class Cell {
  readonly root: HTMLElement;
  private readonly value: HTMLElement;
  private shown = "";
  /** The value just before the last Step; null when not stepping. */
  private before: string | null = null;

  constructor(label: string, title: string) {
    this.root = el("div", "cell");
    this.root.title = title;
    this.root.append(el("span", "cell-label", label));
    this.value = el("span", "cell-value");
    this.root.append(this.value);
  }

  set(text: string): void {
    if (text !== this.shown) this.value.textContent = this.shown = text;
    this.root.classList.toggle("changed", this.before !== null && text !== this.before);
  }

  /** Remember the current value, so the next set() can light up if the step changed it. */
  remember(): void {
    this.before = this.shown;
  }

  forget(): void {
    this.before = null;
  }
}

export class Viewer {
  private readonly asm = el("p", "now-asm");
  private readonly explain = el("p", "now-explain");
  private readonly registers: Cell[] = [];
  private readonly special: Record<"i" | "pc" | "sp" | "dt" | "st", Cell>;
  private readonly stack = el("ol", "stack");
  private readonly memory = el("div", "memory");
  private shownStack = "";
  private shownMemory = "";

  constructor(container: HTMLElement) {
    const now = el("section", "now");
    now.setAttribute("aria-live", "off");
    now.append(el("h3", "", "Next instruction"), this.asm, this.explain);

    const regs = el("section");
    regs.append(el("h3", "", "Registers"));
    const grid = el("div", "regs");
    for (let r = 0; r < 16; r++) {
      const cell = new Cell(`V${hex(r, 1)}`, r === 15 ? "VF: also the flag (carry, borrow, collision)" : `Register V${hex(r, 1)}`);
      this.registers.push(cell);
      grid.append(cell.root);
    }
    regs.append(grid);

    this.special = {
      pc: new Cell("PC", "Program counter: address of the next instruction"),
      i: new Cell("I", "Index register: points at memory (sprites, BCD, load/store)"),
      sp: new Cell("SP", "Stack pointer: how many return addresses are on the stack"),
      dt: new Cell("DT", "Delay timer: counts down 60 times a second"),
      st: new Cell("ST", "Sound timer: beeps while above 0"),
    };
    const specials = el("div", "regs specials");
    for (const cell of Object.values(this.special)) specials.append(cell.root);
    regs.append(specials);

    const stack = el("section");
    stack.append(el("h3", "", "Stack"), this.stack);

    const memory = el("section");
    memory.append(el("h3", "", "Memory around PC"), this.memory);

    container.append(now, regs, stack, memory);
  }

  /** Call right before a Step: what the step changes will light up until the next Step or Resume. */
  beforeStep(): void {
    for (const cell of this.highlighted()) cell.remember();
  }

  /** Call on Resume, Pause or Restart: nothing is lit up. */
  clearHighlights(): void {
    for (const cell of this.highlighted()) cell.forget();
  }

  /** PC is left out: it changes on every step, so lighting it up says nothing. */
  private highlighted(): Cell[] {
    const { i, sp, dt, st } = this.special;
    return [...this.registers, i, sp, dt, st];
  }

  /** Call once per animation frame. */
  update(c: Chip8): void {
    const opcode = c.peekOpcode();
    const { asm, explain } = disassemble(opcode);
    const asmText = `${hex(c.pc, 3)}  ${hex(opcode, 4)}  ${asm}`;
    if (this.asm.textContent !== asmText) this.asm.textContent = asmText;
    if (this.explain.textContent !== explain) this.explain.textContent = explain;

    for (let r = 0; r < 16; r++) this.registers[r].set(hex(c.v[r], 2));
    this.special.pc.set(hex(c.pc, 3));
    this.special.i.set(hex(c.i, 3));
    this.special.sp.set(String(c.sp));
    this.special.dt.set(hex(c.delayTimer, 2));
    this.special.st.set(hex(c.soundTimer, 2));

    this.renderStack(c);
    this.renderMemory(c);
  }

  /** Return addresses, newest first. */
  private renderStack(c: Chip8): void {
    const entries = Array.from(c.stack.subarray(0, c.sp)).reverse();
    const key = entries.join(",");
    if (key === this.shownStack) return;
    this.shownStack = key;
    this.stack.replaceChildren();
    if (entries.length === 0) {
      this.stack.append(el("li", "empty", "empty"));
      return;
    }
    entries.forEach((address, n) => {
      const li = el("li", "", hex(address, 3));
      li.title = n === 0 ? "Next RET returns here" : `Return address ${n + 1} from the top`;
      this.stack.append(li);
    });
    if (entries.length === STACK_SLOTS) this.stack.append(el("li", "empty", "full"));
  }

  /** 8 rows of 8 bytes, the PC's row third from the top. PC bytes and the byte at I are marked. */
  private renderMemory(c: Chip8): void {
    const pcRow = Math.floor(c.pc / ROW_BYTES) * ROW_BYTES;
    const lastStart = MEMORY_SIZE - MEMORY_ROWS * ROW_BYTES;
    const start = Math.max(0, Math.min(lastStart, pcRow - 2 * ROW_BYTES));
    let key = `${c.pc},${c.i},`;
    for (let a = start; a < start + MEMORY_ROWS * ROW_BYTES; a++) key += c.memory[a] + ",";
    if (key === this.shownMemory) return;
    this.shownMemory = key;

    const rows: HTMLElement[] = [];
    for (let row = 0; row < MEMORY_ROWS; row++) {
      const base = start + row * ROW_BYTES;
      const line = el("div", "mem-row");
      line.append(el("span", "mem-addr", hex(base, 3)));
      for (let b = 0; b < ROW_BYTES; b++) {
        const a = base + b;
        const byte = el("span", "mem-byte", hex(c.memory[a], 2));
        if (a === c.pc || a === c.pc + 1) byte.classList.add("at-pc");
        if (a === c.i) byte.classList.add("at-i");
        line.append(byte);
      }
      rows.push(line);
    }
    this.memory.replaceChildren(...rows);
  }
}
