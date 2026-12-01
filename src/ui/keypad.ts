// The on-screen 16-key keypad: shows the keyboard key for each CHIP-8 key, lights up keys held down,
// and can be pressed with a finger or the mouse.
import { KEYPAD_ROWS, keyPresser, keyboardLabel } from "./keyboard";

export class Keypad {
  private readonly buttons: HTMLButtonElement[] = [];
  private readonly shown: boolean[] = new Array(16).fill(false);

  constructor(container: HTMLElement, keys: boolean[], onPress?: () => void) {
    const presser = keyPresser(keys);
    for (const key of KEYPAD_ROWS.flat()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "key";
      const name = key.toString(16).toUpperCase();
      button.setAttribute("aria-label", `Key ${name} (keyboard ${keyboardLabel(key)})`);
      const big = document.createElement("b");
      big.textContent = name;
      const small = document.createElement("small");
      small.textContent = keyboardLabel(key);
      button.append(big, small);

      // Pointer events cover touch and mouse. Capturing the pointer keeps the key held even if the
      // finger slides a little; a key is released when the finger lifts or the browser cancels the touch.
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        onPress?.();
        presser.press(key);
      });
      const release = () => presser.release(key);
      button.addEventListener("pointerup", release);
      button.addEventListener("pointercancel", release);
      button.addEventListener("lostpointercapture", release);
      // No long-press menu on phones.
      button.addEventListener("contextmenu", (event) => event.preventDefault());

      this.buttons[key] = button;
      container.append(button);
    }
  }

  /** Call once per frame: lights the keys that are held down (from the keyboard or a finger). */
  update(keys: boolean[]): void {
    for (let k = 0; k < 16; k++) {
      if (keys[k] === this.shown[k]) continue;
      this.shown[k] = keys[k];
      this.buttons[k].classList.toggle("down", keys[k]);
    }
  }
}
