import { describe, expect, it } from "vitest";
import { BenchAudio } from "../src/audio/sfx.ts";
import { InputController } from "../src/input/controller.ts";
import { rotateHandlePoint } from "../src/input/feel.ts";
import { fire, startMatch, stepMatch } from "../src/match/match.ts";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import { EMPTY_MODS, penById } from "../src/pens/roster.ts";
import { capsuleManifold } from "../src/physics/capsule.ts";
import { v } from "../src/physics/vec2.ts";
import { makeWorld } from "../src/physics/world.ts";
import { loadSave, migrateV1, SAVE_KEY_V1, SAVE_KEY_V2 } from "../src/storage/save.ts";

describe("Review focus regression fixes", () => {
  it("replay timestamps advance monotonically through cinema slow-mo and floor drop", () => {
    const p1 = { spec: penById("045"), mods: EMPTY_MODS, name: "P1", human: true };
    const p2 = { spec: penById("stick10"), mods: EMPTY_MODS, name: "P2", human: true };
    const m = startMatch(p1, p2, { ...DEFAULT_RULES, openingCap: false }, false, true);
    m.world.pens[1].pos = v(96, 26);
    fire(m, { place: { x: 76, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.7 });

    for (let i = 0; i < 600; i++) {
      if (m.phase === "place" && m.scores[0] === 1) break;
      stepMatch(m, 1 / 120);
    }
    const frames = m.lastKoReplay;
    expect(frames.length).toBeGreaterThan(10);
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i]!.t).toBeGreaterThan(frames[i - 1]!.t);
    }
    expect(frames[frames.length - 1]!.pens[1].fallZ).toBeGreaterThan(5);
  });

  it("tiny empty-desk drag inside cancel deadzone never fires a pre-existing locked aim", () => {
    const w = makeWorld(penById("045"), penById("stick10"), EMPTY_MODS, EMPTY_MODS);
    const ctrl = new InputController();
    let firedCount = 0;
    const ctx = {
      pen: w.pens[0],
      opponent: w.pens[1],
      contactT: 0.5,
      precision: "fine" as const,
      assist: false,
      touchMode: "pull" as const,
      confirmFire: false,
      onPlace: () => {},
      onSetYaw: () => {},
      onFire: () => {
        firedCount += 1;
      },
      onEnterAim: () => {},
      onEnterPlace: () => {},
    };

    ctrl.setAim({ aimDeg: 0, power: 0.35, contactT: 0.5 });
    // Press empty desk, nudge 15px (1.0cm < CANCEL_PULL_DIST=2.0cm), release
    ctrl.pointerDown({ pointerId: 1, button: 0, pointerType: "mouse", world: v(60, 26), client: v(400, 300), nowMs: 0 }, ctx);
    ctrl.pointerMove({ pointerId: 1, pointerType: "mouse", world: v(59, 26), client: v(385, 300), nowMs: 20 }, ctx);
    ctrl.pointerUp({ pointerId: 1, pointerType: "mouse", world: v(59, 26), client: v(385, 300), nowMs: 40 }, ctx);
    expect(firedCount).toBe(0);
  });

  it("rotate handle stays reachable even when contactT is at Clip preset (0.92)", () => {
    const w = makeWorld(penById("045"), penById("stick10"), EMPTY_MODS, EMPTY_MODS);
    const rotPt = rotateHandlePoint(w.pens[0]);
    const role = new InputController().hoverCursor(rotPt, w.pens[0], 0.92);
    expect(role).toBe("rotate");
  });

  it("capsuleManifold ignores second endpoint when nearly parallel pens diverge past contact radius", () => {
    // 14 deg angle (~dot 0.97 > 0.96), touching at nib end, wide apart at clip end
    const ang = (14 * Math.PI) / 180;
    const nibB = v(10, 10.7);
    const clipB = v(10 + Math.cos(ang) * 14, 10.7 + Math.sin(ang) * 14);
    const m = capsuleManifold(v(10, 10), v(24, 10), 0.45, nibB, clipB, 0.45);
    expect(m).not.toBeNull();
    expect(m!.contacts.length).toBe(1);
  });

  it("loadSave falls back to v1 when v2 holds corrupt JSON, and rejects string booleans", () => {
    const prevStorage = globalThis.localStorage;
    const store = new Map<string, string>([
      [SAVE_KEY_V2, "{broken json"],
      [SAVE_KEY_V1, JSON.stringify({ owned: ["045"], equipped: "045", wins: 5, muted: false })],
    ]);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, val: string) => store.set(k, val),
        removeItem: (k: string) => store.delete(k),
      },
    });
    try {
      const s = loadSave();
      expect(s.wins).toBe(5);
      expect(s.equipped).toBe("045");

      const sanitized = migrateV1({
        muted: "false",
        reducedMotion: "0",
        wins: true,
        mods: { "045": { coin: "false", tape: 1 } },
      });
      expect(sanitized.muted).toBe(false);
      expect(sanitized.reducedMotion).toBe(false);
      expect(sanitized.wins).toBe(0);
      expect(sanitized.mods["045"]?.coin).toBe(false);
    } finally {
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: prevStorage });
    }
  });

  it("BenchAudio.setMuted(true) and dispose() stop active slide scrape and avoid premature AudioContext", () => {
    const prevAC = globalThis.AudioContext;
    let created = 0;
    let stopped = 0;
    let closed = 0;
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
      constructor() {
        created += 1;
      }
      createBuffer(_ch: number, len: number, sr: number) {
        return { sampleRate: sr, getChannelData: () => new Float32Array(len) };
      }
      createBufferSource() {
        return {
          buffer: null,
          loop: false,
          connect: () => {},
          disconnect: () => {},
          start: () => {},
          stop: () => {
            stopped += 1;
          },
        };
      }
      createBiquadFilter() {
        return { type: "bandpass", frequency: noopParam(), Q: noopParam(), connect: () => {} };
      }
      createOscillator() {
        return { type: "sine", frequency: noopParam(), connect: () => {}, start: () => {}, stop: () => {} };
      }
      createGain() {
        return { gain: noopParam(), connect: () => {}, disconnect: () => {} };
      }
      close() {
        closed += 1;
        return Promise.resolve();
      }
      resume() {
        return Promise.resolve();
      }
    }
    Object.defineProperty(globalThis, "AudioContext", { configurable: true, value: FakeAC });
    try {
      const a = new BenchAudio();
      a.updateSlide(0, false); // must NOT create AudioContext when idle!
      expect(created).toBe(0);

      a.updateSlide(120, false);
      expect(created).toBe(1);
      a.setMuted(true);
      expect(stopped).toBe(1);

      a.dispose();
      expect(closed).toBe(1);
    } finally {
      Object.defineProperty(globalThis, "AudioContext", { configurable: true, value: prevAC });
    }
  });
});
