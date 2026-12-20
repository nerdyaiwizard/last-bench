import { describe, expect, it } from "vitest";
import { fire, startMatch, stepMatch } from "../src/match/match.ts";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import { dailyDrillForDate, formatDailyShare } from "../src/modes/daily.ts";
import { DRILLS, scoreDrill, startDrillMatch } from "../src/modes/drills.ts";
import { draftPerks, gauntletWaveSetup } from "../src/modes/gauntlet.ts";
import { decodeDrillHash, encodeDrillHash } from "../src/modes/share.ts";
import { EMPTY_MODS, penById } from "../src/pens/roster.ts";
import { createRng } from "../src/physics/rng.ts";
import {
  defaultSave,
  migrateV1,
  recordDailyClear,
  recordDrillStars,
  recordGauntletWave,
} from "../src/storage/save.ts";

describe("Phase 5: Chalkboard Drills (15 verified solvable puzzles)", () => {
  it("ships 15 distinct drills and EVERY drill is solvable within parShots via real physics", () => {
    expect(DRILLS.length).toBe(15);
    const ids = new Set(DRILLS.map((d) => d.id));
    expect(ids.size).toBe(15);

    for (const drill of DRILLS) {
      expect(drill.solutionHint, `Drill ${drill.id} missing verified solutionHint`).toBeDefined();
      const m = startDrillMatch(drill, true);
      fire(m, drill.solutionHint!);
      for (let i = 0; i < 900; i++) {
        if (m.phase === "over") break;
        stepMatch(m, 1 / 120);
      }
      expect(
        m.winner,
        `Drill ${drill.id}: phase=${m.phase} scores=${m.scores} out0=${m.world.pens[0].out} p0=${m.world.pens[0].pos.x.toFixed(1)},${m.world.pens[0].pos.y.toFixed(1)} out1=${m.world.pens[1].out} p1=${m.world.pens[1].pos.x.toFixed(1)},${m.world.pens[1].pos.y.toFixed(1)}`,
      ).toBe(0);
    }
  });

  it("scores 1..3 stars accurately based on shots and power budget", () => {
    const d = DRILLS[0]!;
    expect(scoreDrill(1, d.starPowerMax - 0.05, d)).toBe(3);
    expect(scoreDrill(1, 0.98, d)).toBe(2);
    expect(scoreDrill(d.parShots + 2, 0.98, d)).toBe(1);
  });
});

describe("Daily seeded drill & share formatting", () => {
  it("generates identical deterministic drill for same date and differs across dates", () => {
    const d1a = dailyDrillForDate("2026-12-20");
    const d1b = dailyDrillForDate("2026-12-20");
    const d2 = dailyDrillForDate("2026-12-21");
    expect(d1a.p2Pos).toEqual(d1b.p2Pos);
    expect(d1a.arenaId).toBe(d1b.arenaId);
    expect(d1a.p2Pos.x !== d2.p2Pos.x || d1a.arenaId !== d2.arenaId || d1a.p1Pen !== d2.p1Pen).toBe(true);

    // Must also be solvable in 1 shot using its verified solutionHint
    const m = startDrillMatch(d1a, true);
    fire(m, d1a.solutionHint!);
    for (let i = 0; i < 900; i++) {
      if (m.phase === "over") break;
      stepMatch(m, 1 / 120);
    }
    expect(m.winner).toBe(0);
  });

  it("formats Wordle-style daily share summary", () => {
    const text = formatDailyShare("2026-12-20", 3, 1, 44);
    expect(text).toContain("2026-12-20");
    expect(text).toContain("★★★");
    expect(text).toContain("1 flick");
  });
});

describe("Recess Gauntlet & SaveV2 milestones", () => {
  it("scales waves and drafts 3 distinct Jugaad perks deterministically", () => {
    const rng = createRng(42);
    const w1 = gauntletWaveSetup(1, rng);
    const w5 = gauntletWaveSetup(5, rng);
    expect(w1.bot.penId).toBeTruthy();
    expect(w5.rivalScale).toBeGreaterThan(w1.rivalScale);

    const perks = draftPerks(createRng(99));
    expect(perks.length).toBe(3);
    expect(new Set(perks.map((p) => p.id)).size).toBe(3);

    const base = penById("045");
    const upgraded = perks[0]!.apply(base, { ...EMPTY_MODS });
    expect(upgraded.spec.mass !== base.mass || upgraded.spec.friction !== base.friction || upgraded.mods.doubleCap).toBe(
      true,
    );
  });

  it("unlocks Max-Tip at 5 Drill stars and Sparkle Neon at Gauntlet Wave 3", () => {
    const s = defaultSave(false);
    recordDrillStars(s, "d1-first-flick", 3);
    expect(s.owned).not.toContain("maxtip");
    recordDrillStars(s, "d2-top-lip", 2);
    expect(s.owned).toContain("maxtip");

    recordGauntletWave(s, 2);
    expect(s.owned).not.toContain("sparkle");
    recordGauntletWave(s, 3);
    expect(s.owned).toContain("sparkle");

    recordDailyClear(s, "2026-12-20");
    recordDailyClear(s, "2026-12-21");
    expect(s.daily.streak).toBe(2);
    expect(s.daily.bestStreak).toBe(2);

    const migrated = migrateV1({ drillStars: { "d1-first-flick": 99, bad: "x" }, gauntletBest: -5 });
    expect(migrated.drillStars["d1-first-flick"]).toBe(3);
    expect(migrated.gauntletBest).toBe(0);
  });
});

describe("URL #drill= encoder/decoder security & clamping", () => {
  it("round-trips valid custom drill hashes and rejects corrupt/XSS payloads safely", () => {
    const hash = encodeDrillHash({
      title: "Corner Bank",
      arenaId: "exam",
      p1Pen: "045",
      p2Pen: "hex",
      p1Pos: { x: 20, y: 38 },
      p1YawDeg: 0,
      p2Pos: { x: 86, y: 18 },
      p2YawDeg: 180,
    });
    expect(hash.startsWith("#drill=")).toBe(true);
    const decoded = decodeDrillHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded!.arenaId).toBe("exam");
    expect(decoded!.p1Pen).toBe("045");
    expect(decoded!.p2Pos).toEqual({ x: 86, y: 18 });

    // Malformed / oversized / unknown IDs return null cleanly
    expect(decodeDrillHash("#drill=not_valid_base64!!!")).toBeNull();
    expect(decodeDrillHash("#drill=" + "A".repeat(1200))).toBeNull();
    const evilHash = `#drill=${btoa(
      JSON.stringify({ arenaId: "unknown", p1Pen: "fake", p2Pen: "hex", p1Pos: { x: 999, y: -50 } }),
    )}`;
    expect(decodeDrillHash(evilHash)).toBeNull();

    // Ensure match can start from decoded drill
    const m = startMatch(
      { spec: penById(decoded!.p1Pen), mods: EMPTY_MODS, name: "You", human: true },
      { spec: penById(decoded!.p2Pen), mods: EMPTY_MODS, name: "Target", human: false },
      DEFAULT_RULES,
      true,
      false,
      false,
      decoded!.arenaId,
    );
    expect(m.world.arenaId).toBe("exam");
  });
});
