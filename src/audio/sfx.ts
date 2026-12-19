export class BenchAudio {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private lastPlayed = new Map<string, number>();
  muted = false;

  private ac(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      if (typeof AudioContext === "undefined") return null;
      this.ctx = new AudioContext();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuf && this.noiseBuf.sampleRate === ctx.sampleRate) return this.noiseBuf;
    try {
      const len = Math.floor(ctx.sampleRate * 0.09);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        // Slightly shaped noise for an immediate wooden click transient
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.45));
      }
      this.noiseBuf = buf;
      return buf;
    } catch {
      return null;
    }
  }

  private cooledDown(key: string, minMs: number): boolean {
    const now = performance.now();
    const prev = this.lastPlayed.get(key) ?? -Infinity;
    if (now - prev < minMs) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, at = 0): void {
    if (this.muted) return;
    const ctx = this.ac();
    if (!ctx || ctx.state !== "running") return;
    try {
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
    } catch {
      /* ignore audio scheduling errors */
    }
  }

  private noiseBurst(
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    dur: number,
    gain: number,
    at = 0,
  ): void {
    if (this.muted) return;
    const ctx = this.ac();
    if (!ctx || ctx.state !== "running") return;
    const buf = this.getNoiseBuffer(ctx);
    if (!buf) return;
    try {
      const t = ctx.currentTime + at;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, t);
      filter.Q.setValueAtTime(q, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(ctx.destination);
      src.start(t);
      src.stop(t + dur + 0.015);
    } catch {
      /* ignore audio scheduling errors */
    }
  }

  resume(): void {
    const ctx = this.ac();
    if (!ctx || ctx.state === "running") return;
    try {
      void ctx.resume().catch(() => {
        /* ignore autoplay policy rejection */
      });
    } catch {
      /* ignore */
    }
  }

  /** Layered filtered noise transient + teak body thump for crisp plastic-on-wood clack. */
  clack(heavy: boolean): void {
    if (!this.cooledDown(heavy ? "clackH" : "clack", heavy ? 55 : 40)) return;
    // Crisp plastic-on-teak transient burst
    this.noiseBurst(
      "bandpass",
      heavy ? 680 : 1200,
      heavy ? 2.6 : 3.4,
      heavy ? 0.055 : 0.028,
      heavy ? 0.24 : 0.13,
    );
    // Bright click overtone for hard barrel contact
    this.noiseBurst("highpass", heavy ? 1800 : 2600, 1.2, heavy ? 0.022 : 0.014, heavy ? 0.1 : 0.06);
    // Resonant desk/barrel body
    this.tone(heavy ? 145 : 230, heavy ? 0.08 : 0.042, "triangle", heavy ? 0.11 : 0.055);
    this.tone(heavy ? 88 : 160, 0.045, "sine", heavy ? 0.09 : 0.04);
  }

  /** Dry wooden crack for a snapped Hex Pencil. */
  snap(): void {
    if (!this.cooledDown("snap", 120)) return;
    this.noiseBurst("highpass", 1500, 0.9, 0.06, 0.34);
    this.noiseBurst("bandpass", 920, 4.0, 0.075, 0.28, 0.01);
    this.tone(420, 0.05, "square", 0.09);
    this.tone(180, 0.09, "triangle", 0.12, 0.02);
  }

  ink(): void {
    if (!this.cooledDown("ink", 80)) return;
    this.tone(90, 0.12, "sawtooth", 0.04);
  }

  hitstop(): void {
    this.tone(70, 0.16, "square", 0.16);
    this.tone(180, 0.08, "sawtooth", 0.08);
  }

  floor(): void {
    this.noiseBurst("bandpass", 360, 1.8, 0.09, 0.2);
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
