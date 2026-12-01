// The page: loads a ROM, runs the CPU at a steady speed, draws the screen.
import "./style.css";
import { Chip8 } from "./core/chip8";
import { ROMS } from "./roms";
import { bindKeyboard, KEYPAD_ROWS, keyboardLabel } from "./ui/keyboard";
import { Screen } from "./ui/screen";

/** Instructions run per 60 Hz frame (about 700 per second, close to the original speed for most games). */
const STEPS_PER_FRAME = 12;
const FRAME_MS = 1000 / 60;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("screen");
const picker = $<HTMLSelectElement>("rom");
const hint = $("hint");
const status = $("status");
const pauseButton = $<HTMLButtonElement>("pause");
const resetButton = $<HTMLButtonElement>("reset");

const chip8 = new Chip8();
const screen = new Screen(canvas);
let rom: Uint8Array | null = null;
let paused = false;
let crashed = false;

bindKeyboard(chip8.keys);

// In development, `chip8` in the browser console is the running machine.
if (import.meta.env.DEV) Object.assign(window, { chip8 });

for (const [index, r] of ROMS.entries()) picker.add(new Option(r.title, String(index)));

// Keypad help: the CHIP-8 key, and the keyboard key that presses it.
$("keys").innerHTML = KEYPAD_ROWS.flat()
  .map((k) => `<span><b>${k.toString(16).toUpperCase()}</b>${keyboardLabel(k)}</span>`)
  .join("");

async function load(index: number) {
  const entry = ROMS[index];
  hint.textContent = entry.hint;
  setStatus(`Loading ${entry.title}…`);
  const response = await fetch(`${import.meta.env.BASE_URL}roms/${entry.file}`);
  if (!response.ok) return setStatus(`Couldn't load ${entry.title} (${response.status}).`, true);
  rom = new Uint8Array(await response.arrayBuffer());
  start();
}

function start() {
  if (!rom) return;
  chip8.loadRom(rom);
  screen.clear();
  crashed = false;
  setPaused(false);
  setStatus("");
}

function setPaused(value: boolean) {
  paused = value;
  pauseButton.textContent = paused ? "Resume" : "Pause";
  pauseButton.setAttribute("aria-pressed", String(paused));
}

function setStatus(text: string, error = false) {
  status.textContent = text;
  status.classList.toggle("error", error);
}

function runFrame() {
  if (paused || crashed || !rom) return;
  try {
    for (let s = 0; s < STEPS_PER_FRAME; s++) chip8.step();
  } catch (e) {
    crashed = true;
    setStatus(`The program stopped: ${(e as Error).message}`, true);
  }
  chip8.tickTimers();
}

// Fixed 60 Hz steps, whatever the monitor's refresh rate (60, 120, 144 Hz…).
let last = performance.now();
let behind = 0;
function loop(now: number) {
  behind = Math.min(behind + (now - last), FRAME_MS * 5); // don't race to catch up after a background tab
  last = now;
  while (behind >= FRAME_MS) {
    runFrame();
    behind -= FRAME_MS;
  }
  screen.render(chip8.display);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

picker.addEventListener("change", () => {
  load(Number(picker.value));
  picker.blur(); // give the keys back to the game
});
pauseButton.addEventListener("click", () => setPaused(!paused));
resetButton.addEventListener("click", start);

load(0);
