export class BenchAudio {
  private ctx: AudioContext | null = null;
  muted = false;

  private ac(): AudioContext {
    if (!this.ctx) this.ctx = new AudioContext();
    return this.ctx;
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, at = 0): void {
    if (this.muted) return;
    const ctx = this.ac();
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  resume(): void {
    void this.ac().resume();
  }

  clack(heavy: boolean): void {
    this.tone(heavy ? 140 : 220, heavy ? 0.09 : 0.05, "square", heavy ? 0.12 : 0.06);
    this.tone(heavy ? 90 : 160, 0.04, "triangle", 0.05);
  }

  ink(): void {
    this.tone(90, 0.12, "sawtooth", 0.04);
  }

  hitstop(): void {
    this.tone(70, 0.16, "square", 0.16);
    this.tone(180, 0.08, "sawtooth", 0.08);
  }

  floor(): void {
    this.tone(55, 0.22, "triangle", 0.14);
    this.tone(110, 0.12, "square", 0.05, 0.05);
  }

  koSting(): void {
    this.tone(220, 0.18, "square", 0.1);
    this.tone(330, 0.28, "triangle", 0.08, 0.12);
    this.tone(110, 0.4, "sawtooth", 0.06, 0.18);
  }

  tick(): void {
    this.tone(880, 0.03, "square", 0.03);
  }
}

export function haptic(ms: number, heavy = false): void {
  try {
    void navigator.vibrate?.(heavy ? [ms, 30, ms] : ms);
  } catch {
    /* ignore */
  }
}
