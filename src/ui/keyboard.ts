// The CHIP-8 keypad (left) mapped onto the left of a QWERTY keyboard (right):
//   1 2 3 C      1 2 3 4
//   4 5 6 D      Q W E R
//   7 8 9 E      A S D F
//   A 0 B F      Z X C V
// Uses KeyboardEvent.code (the key's position), so it works the same on AZERTY.
const CODE_TO_KEY: Record<string, number> = {
  Digit1: 0x1, Digit2: 0x2, Digit3: 0x3, Digit4: 0xc,
  KeyQ: 0x4, KeyW: 0x5, KeyE: 0x6, KeyR: 0xd,
  KeyA: 0x7, KeyS: 0x8, KeyD: 0x9, KeyF: 0xe,
  KeyZ: 0xa, KeyX: 0x0, KeyC: 0xb, KeyV: 0xf,
};

/** Keypad layout in reading order, for drawing the help (and later the touch keypad). */
export const KEYPAD_ROWS = [
  [0x1, 0x2, 0x3, 0xc],
  [0x4, 0x5, 0x6, 0xd],
  [0x7, 0x8, 0x9, 0xe],
  [0xa, 0x0, 0xb, 0xf],
];

/** The keyboard key for a CHIP-8 key, as printed on a QWERTY keyboard. */
export const keyboardLabel = (key: number) => {
  const code = Object.keys(CODE_TO_KEY).find((c) => CODE_TO_KEY[c] === key) ?? "";
  return code.replace(/^Digit|^Key/, "");
};

/**
 * A press shorter than this is stretched to it. The CPU only reads the keys between instructions, a few
 * times per frame: a quick tap (down and up within the same frame) would otherwise never reach the program.
 */
export const MIN_PRESS_MS = 50;

/** Holds keys down for at least MIN_PRESS_MS. Shared by the keyboard and the touch keypad. */
export function keyPresser(keys: boolean[], onChange?: () => void) {
  const downAt: number[] = new Array(16).fill(0);
  const timers: (ReturnType<typeof setTimeout> | undefined)[] = new Array(16).fill(undefined);
  return {
    press(key: number) {
      clearTimeout(timers[key]);
      if (!keys[key]) downAt[key] = performance.now();
      keys[key] = true;
      onChange?.();
    },
    release(key: number) {
      clearTimeout(timers[key]);
      const wait = MIN_PRESS_MS - (performance.now() - downAt[key]);
      const up = () => {
        keys[key] = false;
        onChange?.();
      };
      if (wait > 0) timers[key] = setTimeout(up, wait);
      else up();
    },
  };
}

/** Sends key presses to `keys` (the CHIP-8's key array). Returns a function that stops listening. */
export function bindKeyboard(keys: boolean[], onChange?: () => void): () => void {
  const presser = keyPresser(keys, onChange);
  const handle = (down: boolean) => (event: KeyboardEvent) => {
    const key = CODE_TO_KEY[event.code];
    if (key === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    // Don't steal keys from the ROM picker.
    if (event.target instanceof HTMLSelectElement) return;
    event.preventDefault();
    if (event.repeat) return;
    if (down) presser.press(key);
    else presser.release(key);
  };
  const onDown = handle(true);
  const onUp = handle(false);
  // Releasing everything when the tab loses focus avoids keys stuck down.
  const onBlur = () => keys.fill(false);
  window.addEventListener("keydown", onDown);
  window.addEventListener("keyup", onUp);
  window.addEventListener("blur", onBlur);
  return () => {
    window.removeEventListener("keydown", onDown);
    window.removeEventListener("keyup", onUp);
    window.removeEventListener("blur", onBlur);
  };
}
