import { describe, expect, it } from "vitest";
import { BenchAudio } from "../src/audio/sfx.ts";
import { BOTS, botShot } from "../src/bots/bots.ts";
import { promoteToDoubleKo, startKo, stepKo } from "../src/cinema/ko.ts";
import { parseShot } from "../src/input/command.ts";
import { powerFromPull, pullFromPointer } from "../src/input/feel.ts";
import { powerNotch } from "../src/input/keys.ts";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import { fire, startMatch, stepMatch } from "../src/match/match.ts";
import { applyMods, EMPTY_MODS, penById } from "../src/pens/roster.ts";
import { rayToDeskDist, segmentIntersectsDesk, TEAK } from "../src/physics/edge.ts";
import { clamp, v, wrapDeg } from "../src/physics/vec2.ts";
import {
  applyShot,
  makeWorld,
  separatePensForPlacement,
  stepWorld,
} from "../src/physics/world.ts";
import { layoutCam, toScreen, toWorld } from "../src/render/draw.ts";
import { loadBox, saveBox } from "../src/storage/box.ts";

describe("regression guards", () => {
  it("powerNotch rejects all non-digit keys instead of returning NaN", () => {
    for (const k of ["w", "a", "s", "d", "q", "e", "Shift", "Enter", "ArrowLeft", "0", "6", "", " "]) {
      expect(powerNotch(k)).toBeNull();
    }
    expect(powerNotch("1")).toBeCloseTo(0.2, 5);
    expect(powerNotch("5")).toBeCloseTo(1, 5);
  });

  it("math helpers and parseShot sanitize NaN and Infinity", () => {
    expect(clamp(Number.NaN, 0, 1)).toBe(0);
    expect(wrapDeg(Number.NaN)).toBe(0);
    expect(powerFromPull(Number.NaN)).toBe(0);
    expect(pullFromPointer(Number.POSITIVE_INFINITY)).toBe(0);
    const shot = parseShot({
      place: { x: Number.NaN, y: Number.POSITIVE_INFINITY },
      yawDeg: Number.NaN,
      contactT: Number.NaN,
      aimDeg: Number.NaN,
      power: Number.NaN,
    });
    expect(shot).toEqual({
      place: { x: 0, y: 0 },
      yawDeg: 0,
      contactT: 0.5,
      aimDeg: 0,
      power: 0,
    });
  });

  it("collide preserves heavy clack and gel ink stains instead of overwriting with j=0", () => {
    const w = makeWorld(penById("gel"), penById("metal"), EMPTY_MODS, EMPTY_MODS);
    w.pens[0].pos = v(40, 26);
    w.pens[0].angle = 0;
    w.pens[1].pos = v(60, 26);
    w.pens[1].angle = Math.PI;
    applyShot(
      w.pens[0],
      { place: { x: 40, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 1 },
      false,
      DEFAULT_RULES,
    );
    let sawHeavy = false;
    let sawInk = false;
    for (let i = 0; i < 60; i++) {
      for (const e of stepWorld(w, 1 / 120, DEFAULT_RULES)) {
        if (e.heavy) sawHeavy = true;
        if (e.kind === "ink") sawInk = true;
      }
    }
    expect(sawHeavy).toBe(true);
    expect(sawInk).toBe(true);
    expect(w.stains.length).toBeGreaterThan(0);
  });

  it("separatePensForPlacement never displaces the opponent pen", () => {
    const w = makeWorld(penById("045"), penById("stick10"), EMPTY_MODS, EMPTY_MODS);
    w.pens[0].pos = v(48, 26);
    w.pens[1].pos = v(52, 26);
    const before = { ...w.pens[1].pos };
    separatePensForPlacement(w, 0);
    expect(w.pens[1].pos).toEqual(before);
    expect(w.pens[0].pos.x).toBeLessThanOrEqual(48);
  });

  it("segmentIntersectsDesk catches diagonal pens off a corner", () => {
    expect(segmentIntersectsDesk(v(-5, 3), v(3, -5), TEAK)).toBe(false);
    expect(segmentIntersectsDesk(v(-2, 10), v(4, 10), TEAK)).toBe(true);
    expect(rayToDeskDist(v(20, 26), v(1, 0), TEAK)).toBeCloseTo(80, 5);
    expect(rayToDeskDist(v(20, 26), v(0, -1), TEAK)).toBeCloseTo(26, 5);
  });

  it("toScreen and toWorld round-trip accurately across smooth seat rotation", () => {
    for (const seat of [0, 0.35, 0.5, 1]) {
      const cam = layoutCam(1024, 640, TEAK.w, TEAK.d, seat, null);
      const orig = v(27.5, 19.25);
      const scr = toScreen(cam, orig, TEAK.w, TEAK.d);
      const back = toWorld(cam, scr, TEAK.w, TEAK.d);
      expect(back.x).toBeCloseTo(orig.x, 4);
      expect(back.y).toBeCloseTo(orig.y, 4);
    }
  });

  it("promoteToDoubleKo updates lettering and sub cleanly", () => {
    let ko = startKo({ kind: "ko", loserId: 1, impact: v(99, 26), reducedMotion: false });
    ko = promoteToDoubleKo(ko);
    expect(ko.kind).toBe("double");
    expect(ko.loserId).toBe("both");
    expect(ko.lettering).toBe("DOUBLE K.O.");
    expect(ko.sub).toBe("DOOSRI CHANCE");
    const next = stepKo(ko, 0.2, v(99, 26));
    expect(next.phase).toBe("slowmo");
  });

  it("applyMods applies doubleCap, rubber, and extraRefill", () => {
    const base = penById("045");
    const modded = applyMods(base, {
      tape: 2,
      doubleCap: true,
      coin: false,
      rubber: true,
      extraRefill: true,
    });
    expect(modded.mass).toBeGreaterThan(base.mass + 4);
    expect(modded.length).toBeGreaterThan(base.length);
    expect(modded.friction).toBeGreaterThan(base.friction + 0.1);
  });

  it("smart bots adapt power to distance while Golu stays full power", () => {
    const w = makeWorld(penById("045"), penById("gripper"), EMPTY_MODS, EMPTY_MODS);
    w.pens[0].pos = v(60, 26);
    w.pens[1].pos = v(76, 26);
    const golu = botShot(BOTS.find((b) => b.id === "golu")!, w.pens[1], w.pens[0], w);
    const pinky = botShot(BOTS.find((b) => b.id === "pinky")!, w.pens[1], w.pens[0], w);
    expect(golu.power).toBe(0.92);
    expect(pinky.power).toBeLessThan(0.9);
    expect(pinky.power).toBeGreaterThan(0.2);
  });

  it("loadBox sanitizes corrupted localStorage safely", () => {
    const prevStorage = globalThis.localStorage;
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, val: string) => store.set(k, val),
        removeItem: (k: string) => store.delete(k),
      },
    });
    try {
      store.set(
        "last-bench-geometry-box-v1",
        JSON.stringify({
          owned: ["invalid-id", 42],
          equipped: "ghost-pen",
          mods: { "045": { tape: 99, doubleCap: "yes" } },
          reducedMotion: 1,
          muted: 1,
        }),
      );
      const box = loadBox();
      expect(box.owned.length).toBeGreaterThan(0);
      expect(box.owned).toContain(box.equipped);
      expect(box.mods["045"]?.tape).toBe(3);
      expect(box.mods["045"]?.doubleCap).toBe(false);
      expect(box.reducedMotion).toBe(false);
      expect(box.muted).toBe(false);
      saveBox(box);
      expect(store.has("last-bench-geometry-box-v2")).toBe(true);
    } finally {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it("Hex Pencil snaps on a vicious hit into a shorter stub with a flying shard", () => {
    const baseHex = penById("hex");
    const origLen = baseHex.length;
    const origMass = baseHex.mass;
    const w = makeWorld(penById("metal"), baseHex, EMPTY_MODS, EMPTY_MODS);
    w.pens[0].pos = v(40, 26);
    w.pens[0].angle = 0;
    w.pens[1].pos = v(58, 26);
    w.pens[1].angle = Math.PI;
    applyShot(
      w.pens[0],
      { place: { x: 40, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 1 },
      false,
      DEFAULT_RULES,
    );
    let snapCount = 0;
    for (let i = 0; i < 60; i++) {
      for (const e of stepWorld(w, 1 / 120, { ...DEFAULT_RULES, hexSnap: true })) {
        if (e.kind === "snap") snapCount += 1;
      }
    }
    expect(snapCount).toBe(1);
    expect(w.pens[1].snapped).toBe(true);
    expect(w.pens[1].spec.length).toBeLessThan(origLen);
    expect(w.pens[1].spec.mass).toBeLessThan(origMass);
    expect(w.shards.length).toBe(1);
    // ROSTER entry must remain unmutated.
    expect(penById("hex").length).toBe(origLen);
    expect(penById("hex").mass).toBe(origMass);
  });

  it("Hex Pencil does not snap on a soft tap or when hexSnap rule is off", () => {
    const wSoft = makeWorld(penById("stick10"), penById("hex"), EMPTY_MODS, EMPTY_MODS);
    wSoft.pens[0].pos = v(40, 26);
    wSoft.pens[1].pos = v(58, 26);
    applyShot(
      wSoft.pens[0],
      { place: { x: 40, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.25 },
      false,
      DEFAULT_RULES,
    );
    let snapsSoft = 0;
    for (let i = 0; i < 60; i++) {
      for (const e of stepWorld(wSoft, 1 / 120, { ...DEFAULT_RULES, hexSnap: true })) {
        if (e.kind === "snap") snapsSoft += 1;
      }
    }
    expect(snapsSoft).toBe(0);
    expect(wSoft.pens[1].snapped).toBeUndefined();

    const wOff = makeWorld(penById("metal"), penById("hex"), EMPTY_MODS, EMPTY_MODS);
    wOff.pens[0].pos = v(40, 26);
    wOff.pens[1].pos = v(58, 26);
    applyShot(
      wOff.pens[0],
      { place: { x: 40, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 1 },
      false,
      DEFAULT_RULES,
    );
    let snapsOff = 0;
    for (let i = 0; i < 60; i++) {
      for (const e of stepWorld(wOff, 1 / 120, { ...DEFAULT_RULES, hexSnap: false })) {
        if (e.kind === "snap") snapsOff += 1;
      }
    }
    expect(snapsOff).toBe(0);
    expect(wOff.shards.length).toBe(0);
  });

  it("BenchAudio layers filtered noise bursts for clack() and snap()", () => {
    const prevAC = globalThis.AudioContext;
    const filters: string[] = [];
    let bufferSources = 0;
    const noopParam = () => ({ setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} });
    class FakeAudioContext {
      state = "running";
      sampleRate = 48000;
      currentTime = 0;
      destination = {};
      createBuffer(_ch: number, len: number, sr: number) {
        return {
          sampleRate: sr,
          getChannelData: () => new Float32Array(len),
        };
      }
      createBufferSource() {
        bufferSources += 1;
        return { buffer: null, connect: () => {}, start: () => {}, stop: () => {} };
      }
      createBiquadFilter() {
        const f = {
          type: "lowpass",
          frequency: noopParam(),
          Q: noopParam(),
          connect: () => {},
        };
        const proxy = new Proxy(f, {
          set(target, prop, val) {
            if (prop === "type") filters.push(String(val));
            (target as Record<string | symbol, unknown>)[prop] = val;
            return true;
          },
        });
        return proxy;
      }
      createOscillator() {
        return { type: "sine", frequency: noopParam(), connect: () => {}, start: () => {}, stop: () => {} };
      }
      createGain() {
        return { gain: noopParam(), connect: () => {} };
      }
      resume() {
        return Promise.resolve();
      }
    }
    Object.defineProperty(globalThis, "AudioContext", { configurable: true, value: FakeAudioContext });
    try {
      const audio = new BenchAudio();
      audio.clack(true);
      audio.snap();
      expect(bufferSources).toBe(4);
      expect(filters).toContain("bandpass");
      expect(filters).toContain("highpass");
    } finally {
      Object.defineProperty(globalThis, "AudioContext", { configurable: true, value: prevAC });
    }
  });

  it("heavy clack and snap spawn sparks/rings and trigger shake & micro-hitstop (honoring reducedMotion)", () => {
    const m = startMatch(
      { spec: penById("metal"), mods: EMPTY_MODS, name: "P1", human: true },
      { spec: penById("hex"), mods: EMPTY_MODS, name: "P2", human: true },
      { ...DEFAULT_RULES, hexSnap: true, openingCap: false },
      false,
      true,
    );
    m.world.pens[0].pos = v(40, 26);
    m.world.pens[1].pos = v(58, 26);
    fire(m, { place: { x: 40, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 1 });
    let sawSnap = false;
    let sawFreeze = false;
    let sawShake = false;
    for (let i = 0; i < 60; i++) {
      const ev = stepMatch(m, 1 / 120);
      if (ev.snap) sawSnap = true;
      if (m.snapFreeze > 0) sawFreeze = true;
      if (m.hitShake > 0) sawShake = true;
      if (sawSnap) break;
    }
    expect(sawSnap).toBe(true);
    expect(sawFreeze).toBe(true);
    expect(sawShake).toBe(true);
    expect(m.world.sparks.length).toBeGreaterThan(0);
    expect(m.world.rings.length).toBeGreaterThan(0);

    // Under reducedMotion, snap still happens without freeze or shake
    const rm = startMatch(
      { spec: penById("metal"), mods: EMPTY_MODS, name: "P1", human: true },
      { spec: penById("hex"), mods: EMPTY_MODS, name: "P2", human: true },
      { ...DEFAULT_RULES, hexSnap: true, openingCap: false },
      true,
      true,
    );
    rm.world.pens[0].pos = v(40, 26);
    rm.world.pens[1].pos = v(58, 26);
    fire(rm, { place: { x: 40, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 1 });
    for (let i = 0; i < 60; i++) {
      const ev = stepMatch(rm, 1 / 120);
      expect(rm.snapFreeze).toBe(0);
      expect(rm.hitShake).toBe(0);
      if (ev.snap) break;
    }
  });
});
