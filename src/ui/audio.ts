// The CHIP-8 beep: a square wave that plays while the sound timer is above 0.
// Browsers only allow audio after a tap, click or key press, so the AudioContext starts on the first one.
const PITCH_HZ = 440;
const VOLUME = 0.06;

type Session = { type: string };

export class Beeper {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private silence: HTMLAudioElement | null = null;
  private playing = false;
  muted = false;
  /** What the last unlock saw, for the ?debug panel. */
  lastUnlock = "never";

  /** Call from a gesture the browser accepts for audio: keydown, pointerup, touchend or click. */
  unlock(reason = "?"): void {
    this.lastUnlock = reason;
    // iPhone: Web Audio obeys the silent switch, an <audio> element does not. "playback" fixes that on
    // Safari 17+; on older iOS, playing a silent <audio> loop puts the page in the same mode.
    const session = (navigator as unknown as { audioSession?: Session }).audioSession;
    if (session && session.type !== "playback") session.type = "playback";
    this.playSilence();

    if (!this.context) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      // Created inside the gesture, so iPhone lets it run.
      this.context = new Context();
      const oscillator = this.context.createOscillator();
      oscillator.type = "square";
      oscillator.frequency.value = PITCH_HZ;
      this.gain = this.context.createGain();
      this.gain.gain.value = 0;
      oscillator.connect(this.gain).connect(this.context.destination);
      oscillator.start();
    }
    // "suspended" until a gesture the browser accepts; "interrupted" on iPhone after a call or Siri.
    if (this.context.state !== "running") void this.context.resume();
  }

  /** Call once per frame. A short ramp avoids clicks when the sound starts and stops. */
  update(on: boolean): void {
    const play = on && !this.muted;
    if (play === this.playing || !this.context || !this.gain) return;
    this.playing = play;
    this.gain.gain.setTargetAtTime(play ? VOLUME : 0, this.context.currentTime, 0.005);
  }

  /**
   * Call when the tab is hidden. The page's animation loop (which calls update) stops in a hidden tab, so a
   * beep that was on would otherwise play until the visitor comes back. The silent loop pauses too; the next
   * tap or key press restarts it.
   */
  sleep(): void {
    this.update(false);
    this.silence?.pause();
  }

  /** One second of louder beep on its own oscillator, for the ?debug panel. Call from a click. */
  testTone(): void {
    this.unlock("test button");
    const c = this.context;
    if (!c) return;
    const oscillator = c.createOscillator();
    const gain = c.createGain();
    oscillator.type = "square";
    oscillator.frequency.value = PITCH_HZ;
    gain.gain.value = 0.2;
    oscillator.connect(gain).connect(c.destination);
    oscillator.start();
    oscillator.stop(c.currentTime + 1);
  }

  /** The audio state as text, for the ?debug panel. */
  describe(): string {
    const c = this.context;
    const session = (navigator as unknown as { audioSession?: Session }).audioSession;
    return [
      `context: ${c ? c.state : "not created"}`,
      `time: ${c ? c.currentTime.toFixed(2) : "-"} s · rate: ${c ? c.sampleRate : "-"} Hz`,
      `audioSession: ${session ? session.type : "not supported"}`,
      `silent loop: ${this.silence ? (this.silence.paused ? "paused" : "playing") : "none"}`,
      `beeping: ${this.playing} · muted: ${this.muted}`,
      `last unlock: ${this.lastUnlock}`,
    ].join("\n");
  }

  private playSilence(): void {
    if (!this.silence) {
      this.silence = new Audio(URL.createObjectURL(silentWav()));
      this.silence.loop = true;
      this.silence.setAttribute("playsinline", "");
    }
    if (this.silence.paused) void this.silence.play().catch(() => {});
  }
}

/** Half a second of silence as an 8-bit mono WAV file. */
function silentWav(): Blob {
  const rate = 8000;
  const samples = rate / 2;
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((ch, i) => (bytes[at + i] = ch.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true); // format chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true); // bytes per second
  view.setUint16(32, 1, true); // bytes per sample
  view.setUint16(34, 8, true); // bits per sample
  text(36, "data");
  view.setUint32(40, samples, true);
  bytes.fill(128, 44); // 128 = silence in 8-bit WAV
  return new Blob([bytes], { type: "audio/wav" });
}
