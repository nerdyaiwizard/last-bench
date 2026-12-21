export type MaterialVoice = "plastic" | "wood" | "metal";

export class BenchAudio {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private flatNoiseBuf: AudioBuffer | null = null;
  private lastPlayed = new Map<string, number>();
  private lastTensionBucket = 0;
  private slideSrc: AudioBufferSourceNode | null = null;
  private slideGain: GainNode | null = null;
  private slideFilter: BiquadFilterNode | null = null;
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
      const len = Math.floor(ctx.sampleRate * 0.18);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.6));
      }
      this.noiseBuf = buf;
      return buf;
    } catch {
      return null;
    }
  }

  private getFlatNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.flatNoiseBuf && this.flatNoiseBuf.sampleRate === ctx.sampleRate) return this.flatNoiseBuf;
    try {
      const len = Math.floor(ctx.sampleRate * 0.4);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.flatNoiseBuf = buf;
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

  /** Layered filtered noise transient + material body thump for crisp desk clack. */
  clack(heavy: boolean, material: MaterialVoice = "plastic"): void {
    if (!this.cooledDown(heavy ? "clackH" : "clack", heavy ? 55 : 40)) return;
    const bandFreq = material === "wood" ? 560 : material === "metal" ? 1050 : heavy ? 680 : 1200;
    this.noiseBurst(
      "bandpass",
      bandFreq,
      heavy ? 2.6 : 3.4,
      heavy ? 0.055 : 0.028,
      heavy ? 0.24 : 0.13,
    );
    this.noiseBurst("highpass", heavy ? 1800 : 2600, 1.2, heavy ? 0.022 : 0.014, heavy ? 0.1 : 0.06);
    if (material === "metal") {
      this.tone(heavy ? 980 : 1380, heavy ? 0.15 : 0.08, "sine", heavy ? 0.08 : 0.045);
    }
    this.tone(heavy ? 145 : 230, heavy ? 0.08 : 0.042, "triangle", heavy ? 0.11 : 0.055);
    this.tone(heavy ? 88 : 160, 0.045, "sine", heavy ? 0.09 : 0.04);
  }

  /** Progressive tick cues as pull crosses 25% / 50% / 75% / 96% power thresholds. */
  updateTension(power: number, active: boolean): number | null {
    if (!active) {
      this.lastTensionBucket = 0;
      return null;
    }
    const bucket = power >= 0.96 ? 4 : power >= 0.75 ? 3 : power >= 0.5 ? 2 : power >= 0.25 ? 1 : 0;
    if (bucket > this.lastTensionBucket) {
      this.lastTensionBucket = bucket;
      const pitch = 520 + bucket * 130;
      this.tone(pitch, 0.022, "triangle", 0.028);
      return bucket;
    }
    if (bucket < this.lastTensionBucket) {
      this.lastTensionBucket = bucket;
    }
    return null;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stopSlide();
  }

  stopSlide(): void {
    if (this.slideSrc) {
      try {
        this.slideSrc.stop();
        this.slideSrc.disconnect();
      } catch {
        /* ignore */
      }
      this.slideSrc = null;
    }
    if (this.slideGain) {
      try {
        this.slideGain.disconnect();
      } catch {
        /* ignore */
      }
      this.slideGain = null;
    }
    this.slideFilter = null;
  }

  dispose(): void {
    this.stopSlide();
    if (this.ctx) {
      try {
        void this.ctx.close?.();
      } catch {
        /* ignore */
      }
      this.ctx = null;
    }
    this.noiseBuf = null;
    this.flatNoiseBuf = null;
  }

  /** Continuous subtle teak slide-scrape foley proportional to pen speed. */
  updateSlide(speed: number, hex: boolean): void {
    if (this.muted || speed < 14) {
      if (this.slideSrc) this.stopSlide();
      return;
    }
    const ctx = this.ac();
    if (!ctx || ctx.state !== "running") return;
    const wantGain = Math.min(0.05, (speed / 220) * 0.045);
    try {
      if (!this.slideSrc || !this.slideGain || !this.slideFilter) {
        const buf = this.getFlatNoiseBuffer(ctx);
        if (!buf) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(hex ? 820 : 1150, ctx.currentTime);
        filter.Q.setValueAtTime(2.2, ctx.currentTime);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, ctx.currentTime);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start();
        this.slideSrc = src;
        this.slideFilter = filter;
        this.slideGain = gain;
      }
      this.slideFilter.frequency.setValueAtTime((hex ? 740 : 1080) + Math.min(700, speed * 3), ctx.currentTime);
      this.slideGain.gain.setValueAtTime(wantGain, ctx.currentTime);
    } catch {
      /* ignore */
    }
  }

  /** Dry wooden crack for a snapped Hex Pencil. */
  snap(): void {
    if (!this.cooledDown("snap", 120)) return;
    this.noiseBurst("highpass", 1500, 0.9, 0.06, 0.34);
    this.noiseBurst("bandpass", 920, 4.0, 0.075, 0.28, 0.01);
    this.tone(420, 0.05, "square", 0.09);
    this.tone(180, 0.09, "triangle", 0.12, 0.02);
  }

  teeter(): void {
    if (!this.cooledDown("teeter", 160)) return;
    this.noiseBurst("bandpass", 420, 3.2, 0.045, 0.09);
    this.tone(190, 0.05, "triangle", 0.04);
  }

  edgeSave(): void {
    if (!this.cooledDown("edgeSave", 300)) return;
    this.tone(140, 0.09, "sine", 0.08);
    this.tone(210, 0.12, "triangle", 0.06, 0.07);
  }

  callout(): void {
    if (!this.cooledDown("callout", 220)) return;
    this.tone(660, 0.05, "triangle", 0.045);
    this.tone(880, 0.07, "triangle", 0.04, 0.04);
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

export function haptic(ms: number, heavy = false, enabled = true): void {
  if (!enabled) return;
  try {
    const capHaptics = (
      globalThis as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          Plugins?: { Haptics?: { impact?: (opts: { style: string }) => Promise<void> | void } };
        };
      }
    ).Capacitor;
    if (capHaptics?.isNativePlatform?.() && capHaptics.Plugins?.Haptics?.impact) {
      void capHaptics.Plugins.Haptics.impact({ style: heavy ? "HEAVY" : "LIGHT" });
      return;
    }
    void navigator.vibrate?.(heavy ? [ms, 30, ms] : ms);
  } catch {
    /* ignore */
  }
}
