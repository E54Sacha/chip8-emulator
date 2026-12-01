// Draws the 64 × 32 display like a phosphor monitor: lit pixels glow amber and fade out slowly
// instead of vanishing. Besides the look, the fade hides the flicker CHIP-8 games have
// (they erase and redraw sprites every frame).
import { DISPLAY_HEIGHT, DISPLAY_WIDTH } from "../core/chip8";

/** Brightness kept per frame by a pixel that just turned off (0 = instant, 1 = never fades). */
const FADE = 0.72;
const ON: [number, number, number] = [255, 176, 0]; // amber phosphor
const OFF: [number, number, number] = [26, 15, 4]; // dark glass

export class Screen {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  /** 0-1 per pixel, decays toward 0 when the pixel is off. */
  private readonly glow = new Float32Array(DISPLAY_WIDTH * DISPLAY_HEIGHT);

  constructor(canvas: HTMLCanvasElement) {
    canvas.width = DISPLAY_WIDTH;
    canvas.height = DISPLAY_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is not available in this browser");
    this.ctx = ctx;
    this.image = ctx.createImageData(DISPLAY_WIDTH, DISPLAY_HEIGHT);
  }

  /** Call once per frame with the CHIP-8 display (1 = on). */
  render(display: Uint8Array): void {
    const data = this.image.data;
    for (let p = 0; p < display.length; p++) {
      const g = display[p] ? 1 : this.glow[p] * FADE;
      this.glow[p] = g < 0.02 ? 0 : g;
      const o = p * 4;
      data[o] = OFF[0] + (ON[0] - OFF[0]) * this.glow[p];
      data[o + 1] = OFF[1] + (ON[1] - OFF[1]) * this.glow[p];
      data[o + 2] = OFF[2] + (ON[2] - OFF[2]) * this.glow[p];
      data[o + 3] = 255;
    }
    this.ctx.putImageData(this.image, 0, 0);
  }

  clear(): void {
    this.glow.fill(0);
  }
}
