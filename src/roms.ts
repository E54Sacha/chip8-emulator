// The programs the page can load, from public/roms/. Each one is credited in the README.
export type Rom = {
  file: string;
  title: string;
  kind: "test" | "game";
  /** What to do with it, shown under the screen. */
  hint: string;
};

export const ROMS: Rom[] = [
  { file: "tests/2-ibm-logo.ch8", title: "IBM logo", kind: "test", hint: "Draws the IBM logo. The first program every emulator runs." },
  { file: "tests/1-chip8-logo.ch8", title: "CHIP-8 logo", kind: "test", hint: "Draws the CHIP-8 logo." },
  { file: "tests/3-corax+.ch8", title: "Opcode test", kind: "test", hint: "Every opcode shows a check mark when it works." },
  { file: "tests/4-flags.ch8", title: "Flags test", kind: "test", hint: "Checks the VF flag after each arithmetic opcode." },
  { file: "tests/5-quirks.ch8", title: "Quirks test", kind: "test", hint: "Press 1 to pick CHIP-8. Checks the original COSMAC VIP behaviour." },
  { file: "tests/6-keypad.ch8", title: "Keypad test", kind: "test", hint: "Pick a test with 1, 2 or 3, then press keys." },
  { file: "tests/7-beep.ch8", title: "Beep test", kind: "test", hint: "Hold key B (C on your keyboard) to beep." },
];
