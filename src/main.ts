// The page: loads a ROM, runs the CPU at the game's speed, draws the screen, plays the beep.
import "./style.css";
import { Chip8 } from "./core/chip8";
import { ROMS, type Rom } from "./roms";
import { Beeper } from "./ui/audio";
import { bindKeyboard, keyboardLabel } from "./ui/keyboard";
import { Keypad } from "./ui/keypad";
import { Screen } from "./ui/screen";
import { Viewer } from "./ui/viewer";

const FRAME_MS = 1000 / 60;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const picker = $<HTMLSelectElement>("rom");
const hint = $("hint");
const credit = $("credit");
const status = $("status");
const pauseButton = $<HTMLButtonElement>("pause");
const stepButton = $<HTMLButtonElement>("step");
const resetButton = $<HTMLButtonElement>("reset");
const soundButton = $<HTMLButtonElement>("sound");
const cpuPanel = $<HTMLDetailsElement>("cpu");

const chip8 = new Chip8();
const screen = new Screen($<HTMLCanvasElement>("screen"));
const beeper = new Beeper();
const keypad = new Keypad($("keypad"), chip8.keys);
const viewer = new Viewer($("viewer"));
let current: Rom = ROMS[0];
let rom: Uint8Array | null = null;
let paused = false;
let crashed = false;

bindKeyboard(chip8.keys);
// Audio may only start after the visitor interacts with the page. On phones, touching down does not
// count: only the end of a touch (pointerup, touchend, click) is allowed to start sound. Starting audio
// on a gesture that doesn't count can leave it stuck on iPhone, so pointerdown is left out on purpose.
// Capture phase, so a handler that stops the event (like the keypad's) can't hide it.
for (const type of ["keydown", "pointerup", "touchend", "click"]) {
  window.addEventListener(type, () => beeper.unlock(type), { capture: true });
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) beeper.sleep();
});

// https://…/?debug shows the audio state and a test button, to debug sound on a phone.
if (new URLSearchParams(location.search).has("debug")) {
  const panel = document.createElement("div");
  panel.className = "debug";
  const text = document.createElement("pre");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Test tone (1 s)";
  button.addEventListener("click", () => beeper.testTone());
  panel.append(button, text);
  document.body.append(panel);
  setInterval(() => (text.textContent = beeper.describe()), 250);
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

/** Bumped by every load, so a slow download that finishes after a newer pick is thrown away. */
let latestLoad = 0;

async function load(index: number) {
  const id = ++latestLoad;
  const wanted = ROMS[index];
  current = wanted;
  picker.value = String(index);
  showHint();
  credit.textContent = wanted.kind === "game" ? `By ${wanted.author}, public domain (CC0).` : `By ${wanted.author}, GPL-3.0.`;
  setStatus(`Loading ${wanted.title}…`);
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}roms/${wanted.file}`);
    if (id !== latestLoad) return;
    if (!response.ok) return setStatus(`Couldn't load ${wanted.title} (error ${response.status}). Pick it again to retry.`, true);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (id !== latestLoad) return;
    rom = bytes;
    start();
  } catch {
    if (id === latestLoad) setStatus(`Couldn't load ${wanted.title}: no connection? Pick it again to retry.`, true);
  }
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
  viewer.clearHighlights();
}

/** Runs one instruction. Pauses first if the game is running. */
function stepOnce() {
  if (crashed || !rom) return;
  if (!paused) setPaused(true);
  viewer.beforeStep();
  try {
    chip8.stepInstruction();
  } catch (e) {
    crash(e as Error);
  }
}

function crash(error: Error) {
  crashed = true;
  setStatus(`The program stopped: ${error.message}. Press Restart to run it again.`, true);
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
    crash(e as Error);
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
  if (cpuPanel.open) viewer.update(chip8);
  stepButton.disabled = crashed || !rom;
  beeper.update(chip8.soundTimer > 0 && !paused && !crashed);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

picker.addEventListener("change", () => {
  void load(Number(picker.value));
  picker.blur(); // give the keys back to the game
});
pauseButton.addEventListener("click", () => setPaused(!paused));
stepButton.addEventListener("click", stepOnce);
resetButton.addEventListener("click", start);

// P = pause / resume, N = step. Neither is a game key (see keyboard.ts).
window.addEventListener("keydown", (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target instanceof HTMLSelectElement) return;
  if (event.code === "KeyP") setPaused(!paused);
  else if (event.code === "KeyN") stepOnce();
});

// The CPU panel is always open next to the screen on wide screens, and closed by default below it on
// smaller ones (one tap opens it).
const wide = window.matchMedia("(min-width: 1100px)");
const fitPanel = () => (cpuPanel.open = wide.matches);
wide.addEventListener("change", fitPanel);
fitPanel();
// Wide screens: the summary isn't a toggle, so a click can't hide the panel.
cpuPanel.querySelector("summary")!.addEventListener("click", (event) => {
  if (wide.matches) event.preventDefault();
});
soundButton.addEventListener("click", () => {
  beeper.muted = !beeper.muted;
  soundButton.textContent = beeper.muted ? "Sound off" : "Sound on";
  soundButton.setAttribute("aria-pressed", String(!beeper.muted));
});

void load(0);
