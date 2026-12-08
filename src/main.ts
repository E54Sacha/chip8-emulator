// The page: loads a ROM, runs the CPU at the game's speed, draws the screen, plays the beep.
import "./style.css";
import { Chip8 } from "./core/chip8";
import { ROMS, type Rom } from "./roms";
import { Beeper } from "./ui/audio";
import { bindKeyboard, keyboardLabel } from "./ui/keyboard";
import { Keypad } from "./ui/keypad";
import { Screen } from "./ui/screen";

const FRAME_MS = 1000 / 60;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const picker = $<HTMLSelectElement>("rom");
const hint = $("hint");
const credit = $("credit");
const status = $("status");
const pauseButton = $<HTMLButtonElement>("pause");
const resetButton = $<HTMLButtonElement>("reset");
const soundButton = $<HTMLButtonElement>("sound");

const chip8 = new Chip8();
const screen = new Screen($<HTMLCanvasElement>("screen"));
const beeper = new Beeper();
const keypad = new Keypad($("keypad"), chip8.keys, () => beeper.unlock());
let current: Rom = ROMS[0];
let rom: Uint8Array | null = null;
let paused = false;
let crashed = false;

bindKeyboard(chip8.keys);
// Audio may only start after the visitor interacts with the page. On phones, touching down does not
// count: only the end of a touch (pointerup, touchend, click) is allowed to start sound, so listen to all.
// Capture phase, so a handler that stops the event (like the keypad's) can't hide it.
for (const type of ["keydown", "pointerdown", "pointerup", "touchend", "click"]) {
  window.addEventListener(type, () => beeper.unlock(), { capture: true });
}

// In development, `chip8` in the browser console is the running machine.
if (import.meta.env.DEV) Object.assign(window, { chip8 });

// Picker: games first, then the test programs.
for (const [kind, label] of [["game", "Games"], ["test", "Test programs"]] as const) {
  const group = document.createElement("optgroup");
  group.label = label;
  ROMS.forEach((r, index) => r.kind === kind && group.append(new Option(r.title, String(index))));
  picker.append(group);
}

async function load(index: number) {
  current = ROMS[index];
  picker.value = String(index);
  showHint();
  credit.textContent = current.kind === "game" ? `By ${current.author}, public domain (CC0).` : `By ${current.author}, GPL-3.0.`;
  setStatus(`Loading ${current.title}…`);
  const response = await fetch(`${import.meta.env.BASE_URL}roms/${current.file}`);
  if (!response.ok) return setStatus(`Couldn't load ${current.title} (error ${response.status}). Pick it again to retry.`, true);
  rom = new Uint8Array(await response.arrayBuffer());
  start();
}

// Touch screens show the CHIP-8 key ("7"), keyboards the key to press ("A").
const touch = window.matchMedia("(hover: none) and (pointer: coarse)");
function showHint() {
  hint.textContent = current.hint.replace(/\[([0-9A-F])\]/g, (_, k: string) => (touch.matches ? k : keyboardLabel(parseInt(k, 16))));
}
touch.addEventListener("change", showHint);

function start() {
  if (!rom) return;
  chip8.setQuirks(current.quirks);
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
    for (let s = 0; s < current.speed; s++) chip8.step();
  } catch (e) {
    crashed = true;
    setStatus(`The program stopped: ${(e as Error).message}. Press Restart to run it again.`, true);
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
  keypad.update(chip8.keys);
  beeper.update(chip8.soundTimer > 0 && !paused && !crashed);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

picker.addEventListener("change", () => {
  void load(Number(picker.value));
  picker.blur(); // give the keys back to the game
});
pauseButton.addEventListener("click", () => setPaused(!paused));
resetButton.addEventListener("click", start);
soundButton.addEventListener("click", () => {
  beeper.muted = !beeper.muted;
  soundButton.textContent = beeper.muted ? "Sound off" : "Sound on";
  soundButton.setAttribute("aria-pressed", String(!beeper.muted));
});

void load(0);
