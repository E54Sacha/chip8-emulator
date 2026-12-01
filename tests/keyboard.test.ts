import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { keyboardLabel, keyPresser, MIN_PRESS_MS } from "../src/ui/keyboard";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("a quick tap stays down for MIN_PRESS_MS, so the CPU can see it", () => {
  const keys = new Array(16).fill(false);
  const presser = keyPresser(keys);
  presser.press(5);
  presser.release(5);
  expect(keys[5]).toBe(true);
  vi.advanceTimersByTime(MIN_PRESS_MS);
  expect(keys[5]).toBe(false);
});

test("a long press is released right away", () => {
  const keys = new Array(16).fill(false);
  const presser = keyPresser(keys);
  presser.press(5);
  vi.advanceTimersByTime(MIN_PRESS_MS + 10);
  presser.release(5);
  expect(keys[5]).toBe(false);
});

test("pressing again during the stretch keeps the key down", () => {
  const keys = new Array(16).fill(false);
  const presser = keyPresser(keys);
  presser.press(5);
  presser.release(5);
  presser.press(5);
  vi.advanceTimersByTime(MIN_PRESS_MS * 2);
  expect(keys[5]).toBe(true);
});

test("keyboard labels follow the QWERTY layout", () => {
  expect([0x1, 0xc, 0x5, 0x7, 0x0, 0xf].map(keyboardLabel)).toEqual(["1", "4", "W", "A", "X", "V"]);
});
