import { describe, expect, it } from "vitest";
import { createRng, hashSeed } from "../src/physics/rng.ts";
import {
  addPenPlayMs,
  DEFAULT_PREFS,
  loadSave,
  migrateV1,
  SAVE_KEY_V1,
  SAVE_KEY_V2,
  saveState,
} from "../src/storage/save.ts";

function withMockBrowser(
  initial: Record<string, string>,
  reducedMotion = false,
  fn: (store: Map<string, string>) => void,
): void {
  const prevStorage = globalThis.localStorage;
  const prevWindow = globalThis.window;
  const store = new Map<string, string>(Object.entries(initial));
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, val: string) => store.set(k, val),
      removeItem: (k: string) => store.delete(k),
    },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      matchMedia: (q: string) => ({
        matches: reducedMotion && q.includes("prefers-reduced-motion"),
      }),
    },
  });
  try {
    fn(store);
  } finally {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: prevStorage });
    Object.defineProperty(globalThis, "window", { configurable: true, value: prevWindow });
  }
}

describe("deterministic PRNG", () => {
  it("produces identical sequences for identical seeds and diverges across seeds", () => {
    const a1 = createRng(1337);
    const a2 = createRng(1337);
    const b = createRng(7331);
    const seqA1 = Array.from({ length: 8 }, () => a1());
    const seqA2 = Array.from({ length: 8 }, () => a2());
    const seqB = Array.from({ length: 8 }, () => b());

    expect(seqA1).toEqual(seqA2);
    expect(seqA1).not.toEqual(seqB);
    for (const n of seqA1) {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
  });

  it("hashSeed maps identical strings to identical uint32 seeds", () => {
    expect(hashSeed("2026-12-20")).toBe(hashSeed("2026-12-20"));
    expect(hashSeed("2026-12-20")).not.toBe(hashSeed("2026-12-21"));
  });
});

describe("SaveV2 migration & preferences", () => {
  it("migrates v1 save losslessly while dropping legacy mods and keeping stats/names", () => {
    const v1 = {
      owned: ["stick10", "045", "gel"],
      equipped: "gel",
      mods: { gel: { tape: 2, doubleCap: true, coin: false, rubber: true, extraRefill: false } },
      reducedMotion: false,
      muted: true,
      wins: 7,
      losses: 2,
      streak: 3,
      bestStreak: 5,
      beatenBots: ["golu", "pinky"],
      p1Name: "Shubham",
      p2Name: "Raju",
    };

    withMockBrowser({ [SAVE_KEY_V1]: JSON.stringify(v1) }, true, (store) => {
      const s = loadSave();
      expect(s.version).toBe(2);
      expect(s.owned).toEqual(["stick10", "045", "gel"]);
      expect(s.equipped).toBe("gel");
      expect("mods" in s).toBe(false);
      expect(s.reducedMotion).toBe(false);
      expect(s.muted).toBe(true);
      expect(s.wins).toBe(7);
      expect(s.bestStreak).toBe(5);
      expect(s.beatenBots).toEqual(["golu", "pinky"]);
      expect(s.p1Name).toBe("Shubham");
      expect(s.p2Name).toBe("Raju");
      expect(s.prefs).toEqual(DEFAULT_PREFS);
      expect(s.onboarded).toBe(true);

      saveState(s);
      expect(store.has(SAVE_KEY_V2)).toBe(true);
    });
  });

  it("defaults reducedMotion from OS prefers-reduced-motion on fresh save", () => {
    withMockBrowser({}, true, () => {
      const s = loadSave();
      expect(s.reducedMotion).toBe(true);
      expect(s.onboarded).toBe(false);
    });
  });

  it("migrates legacy penXp into capped penPlayMs and sanitizes invalid prefs/ids", () => {
    const raw = {
      version: 2,
      owned: ["invalid"],
      equipped: "ghost",
      prefs: {
        touchMode: "telekinesis",
        portraitPassMode: "upside-down",
        sightline: "xray",
        confirmFire: "yes",
        haptics: 0,
        crowdSfx: "true",
      },
      penXp: { "045": -50, stick10: 10, gel: 9999, fakePen: 999 },
    };
    const migrated = migrateV1(raw);
    expect(migrated.owned).toEqual(["stick10", "hex", "045"]);
    expect(migrated.equipped).toBe("045");
    expect(migrated.prefs.touchMode).toBe("pull");
    expect(migrated.prefs.portraitPassMode).toBe("flip");
    expect(migrated.prefs.sightline).toBe("balanced");
    expect(migrated.penPlayMs["045"]).toBeUndefined();
    expect(migrated.penPlayMs.stick10).toBe(300_000);
    expect(migrated.penPlayMs.gel).toBe(1_800_000); // capped at 30 min (Lv.2 max)
    expect(migrated.penPlayMs.fakePen).toBeUndefined();
  });

  it("accumulates active penPlayMs and returns level-up transitions", () => {
    withMockBrowser({}, false, () => {
      const s = loadSave();
      const r1 = addPenPlayMs(s, "045", 10 * 60_000);
      expect(r1).toEqual({ prevLevel: 1, newLevel: 1 });
      const r2 = addPenPlayMs(s, "045", 20 * 60_000);
      expect(r2).toEqual({ prevLevel: 1, newLevel: 2 });
      expect(s.penPlayMs["045"]).toBe(30 * 60_000);
      addPenPlayMs(s, "unknown", 50_000);
      expect(s.penPlayMs.unknown).toBeUndefined();
    });
  });
});
