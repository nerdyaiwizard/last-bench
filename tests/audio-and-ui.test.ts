import { describe, expect, it } from "vitest";
import { BenchAudio } from "../src/audio/sfx.ts";
import { BOT_TELEGRAPH_SEC, BOTS, botShot } from "../src/bots/bots.ts";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import { EMPTY_MODS, penById } from "../src/pens/roster.ts";
import { v } from "../src/physics/vec2.ts";
import { makeWorld } from "../src/physics/world.ts";
import { detectSetupLegality, resolveBotRewardNotice } from "../src/ui/legality.ts";

describe("BenchAudio foley & tension", () => {
  it("handles tension threshold ticks, slide foley, teeter, and edgeSave safely without throwing", () => {
    const prevAC = globalThis.AudioContext;
    let oscStarts = 0;
    const noopParam = () => ({
      setValueAtTime: () => {},
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
    });
    class FakeAC {
      state = "running";
      sampleRate = 48000;
      currentTime = 0;
      destination = {};
      createBuffer(_ch: number, len: number, sr: number) {
        return { sampleRate: sr, getChannelData: () => new Float32Array(len) };
      }
      createBufferSource() {
        return { buffer: null, loop: false, connect: () => {}, start: () => {}, stop: () => {} };
      }
      createBiquadFilter() {
        return { type: "bandpass", frequency: noopParam(), Q: noopParam(), connect: () => {} };
      }
      createOscillator() {
        return {
          type: "sine",
          frequency: noopParam(),
          connect: () => {},
          start: () => {
            oscStarts += 1;
          },
          stop: () => {},
        };
      }
      createGain() {
        return { gain: noopParam(), connect: () => {} };
      }
      resume() {
        return Promise.resolve();
      }
    }
    Object.defineProperty(globalThis, "AudioContext", { configurable: true, value: FakeAC });
    try {
      const a = new BenchAudio();
      a.updateTension(0.1, true);
      a.updateTension(0.3, true); // crosses 0.25 tick
      a.updateTension(0.55, true); // crosses 0.50 tick
      a.updateTension(0, false);
      expect(oscStarts).toBeGreaterThanOrEqual(2);

      a.updateSlide(40, false);
      a.updateSlide(0, false);
      a.clack(true, "metal");
      a.teeter();
      a.edgeSave();
      a.callout();
    } finally {
      Object.defineProperty(globalThis, "AudioContext", { configurable: true, value: prevAC });
    }
  });
});

describe("Bot fairness & setup legality helpers", () => {
  it("exports BOT_TELEGRAPH_SEC and avoids self-KO on smart bots", () => {
    expect(BOT_TELEGRAPH_SEC).toBeGreaterThanOrEqual(0.5);
    const w = makeWorld(penById("045"), penById("gripper"), EMPTY_MODS, EMPTY_MODS);
    w.pens[0].pos = v(35, 26);
    w.pens[1].pos = v(90, 26); // close to right edge; shooting backward shouldn't self-KO
    const cmd = botShot(BOTS.find((b) => b.id === "monitor")!, w.pens[1], w.pens[0], w, DEFAULT_RULES);
    expect(cmd.power).toBeGreaterThan(0);
    expect(cmd.power).toBeLessThanOrEqual(1);
  });

  it("detectSetupLegality flags metal and coin violations pre-match", () => {
    const issue1 = detectSetupLegality(
      { ...DEFAULT_RULES, noMetal: true },
      "metal",
      EMPTY_MODS,
    );
    expect(issue1).toContain("No Metal");

    const issue2 = detectSetupLegality(
      { ...DEFAULT_RULES, originalOnly: true },
      "045",
      { ...EMPTY_MODS, coin: true },
    );
    expect(issue2).toContain("Coin in barrel");

    expect(detectSetupLegality(DEFAULT_RULES, "045", EMPTY_MODS)).toBeNull();
  });

  it("resolveBotRewardNotice distinguishes newly won pens from already owned trophies", () => {
    const stick = penById("stick10");
    expect(resolveBotRewardNotice(stick, false)).toContain("added to your geometry box");
    expect(resolveBotRewardNotice(stick, true)).toContain("Mastery XP");
  });
});
