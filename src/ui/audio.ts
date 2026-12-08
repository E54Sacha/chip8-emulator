// The CHIP-8 beep: a square wave that plays while the sound timer is above 0.
// Browsers only allow audio after a click or key press, so the AudioContext starts on the first one.
const PITCH_HZ = 440;
const VOLUME = 0.06;

export class Beeper {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private playing = false;
  muted = false;

  /** Call from a click or key handler. */
  unlock(): void {
    // iPhone: "playback" lets the beep play even when the silent switch is on (Safari 17+).
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    if (this.context) {
      // "suspended" until a gesture the browser accepts; "interrupted" on iPhone after a call or Siri.
      if (this.context.state !== "running") void this.context.resume();
      return;
    }
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    this.context = new Context();
    const oscillator = this.context.createOscillator();
    oscillator.type = "square";
    oscillator.frequency.value = PITCH_HZ;
    this.gain = this.context.createGain();
    this.gain.gain.value = 0;
    oscillator.connect(this.gain).connect(this.context.destination);
    oscillator.start();
  }

  /** Call once per frame. A short ramp avoids clicks when the sound starts and stops. */
  update(on: boolean): void {
    const play = on && !this.muted;
    if (play === this.playing || !this.context || !this.gain) return;
    this.playing = play;
    this.gain.gain.setTargetAtTime(play ? VOLUME : 0, this.context.currentTime, 0.005);
  }
}
