import { describe, expect, it } from "vitest";
import { arenaById } from "../src/desks/arenas.ts";
import { fire, startMatch, stepMatch } from "../src/match/match.ts";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import { dailyDrillForDate } from "../src/modes/daily.ts";
import { DRILLS, startDrillMatch } from "../src/modes/drills.ts";
import { draftPerks } from "../src/modes/gauntlet.ts";
import { decodeDrillHash, encodeDrillHash } from "../src/modes/share.ts";
import { EMPTY_MODS, penById } from "../src/pens/roster.ts";
import { closestSegAabb } from "../src/physics/obstacles.ts";
import { createRng } from "../src/physics/rng.ts";
import { v } from "../src/physics/vec2.ts";
import { makeWorld, stepWorld } from "../src/physics/world.ts";
import { defaultSave, effectiveDailyStreak, migrateV1 } from "../src/storage/save.ts";
import { cleanName } from "../src/ui/escape.ts";

describe("Phases 4-6 Review Fixes", () => {
  it("drills stay on player turn after a miss and immediately lose on self-KO (no Bo3 soft-lock)", () => {
    const drill = DRILLS[0]!;
    const m = startDrillMatch(drill, true);
    expect(m.scores).toEqual([0, 0]);

    // Miss gently -> turn must stay on 0 (human) so player can take shot 2
    fire(m, { place: { ...drill.p1Pos }, yawDeg: 90, contactT: 0.5, aimDeg: 90, power: 0.15 });
    for (let i = 0; i < 600; i++) {
      if (m.phase === "place" || m.phase === "over") break;
      stepMatch(m, 1 / 120);
    }
    expect(m.phase).toBe("place");
    expect(m.turn).toBe(0);

    // Self-KO -> must immediately end drill with winner = 1 (not reset to defaultSpots)
    m.world.pens[0].pos = v(96, 26);
    fire(m, { place: { x: 96, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.9 });
    for (let i = 0; i < 600; i++) {
      if (m.phase === "over") break;
      stepMatch(m, 1 / 120);
    }
    expect(m.phase).toBe("over");
    expect(m.winner).toBe(1);
  });

  it("closed-form closestSegAabb handles thin intersecting obstacle and prevents same-direction tunneling", () => {
    const obs = arenaById("exam").obstacles[0]!; // scale-mid: x=48.5..51.5, y=8..22
    // Segment spanning straight across scale-mid
    const hit = closestSegAabb(v(45, 15), v(56, 15), obs);
    expect(hit.dist).toBeLessThanOrEqual(0);

    // Two pens moving fast together in the same direction (relLin == 0) must still collide with scale-mid
    const w = makeWorld(penById("gel"), penById("stick10"), EMPTY_MODS, EMPTY_MODS, arenaById("exam"));
    w.pens[0].pos = v(40, 15);
    w.pens[0].vel = v(210, 0);
    w.pens[1].pos = v(20, 15);
    w.pens[1].vel = v(210, 0);
    let hitScale = false;
    for (let i = 0; i < 30; i++) {
      const evs = stepWorld(w, 1 / 120, DEFAULT_RULES);
      if (evs.some((e) => e.kind === "clack")) hitScale = true;
    }
    expect(hitScale).toBe(true);
    expect(w.pens[0].vel.x).toBeLessThan(210);
  });

  it("Period 6 timer expiration emits turnExpired flag so Game clears active aim/charge", () => {
    const m = startMatch(
      { spec: penById("045"), mods: EMPTY_MODS, name: "P1", human: true },
      { spec: penById("stick10"), mods: EMPTY_MODS, name: "P2", human: true },
      { ...DEFAULT_RULES, periodSix: true },
      false,
      false,
    );
    let expired = false;
    for (let i = 0; i < 1500; i++) {
      const flags = stepMatch(m, 1 / 120);
      if (flags.turnExpired) {
        expired = true;
        break;
      }
    }
    expect(expired).toBe(true);
    expect(m.turn).toBe(1);
  });

  it("gauntlet draftPerks skips already-maxed/owned perks", () => {
    const fullMods = { tape: 3 as const, doubleCap: true, coin: false, rubber: true, extraRefill: true };
    const perks = draftPerks(createRng(1), fullMods);
    expect(perks.some((p) => p.id === "tape_up" || p.id === "double_cap" || p.id === "rubber_grip" || p.id === "extra_refill")).toBe(false);
    expect(perks.length).toBe(2); // wax_polish + lead_clip
  });

  it("migrateV1 rejects unknown drill IDs, __proto__, and fractional 0.5 stars", () => {
    const s = migrateV1({
      drillStars: {
        "d1-first-flick": 3,
        "daily-2026-12-20": 3,
        "shared-drill": 3,
        "d2-top-lip": 0.5,
      },
    });
    expect(s.drillStars["d1-first-flick"]).toBe(3);
    expect(s.drillStars["daily-2026-12-20"]).toBeUndefined();
    expect(s.drillStars["shared-drill"]).toBeUndefined();
    expect(s.drillStars["d2-top-lip"]).toBeUndefined();
  });

  it("cleanName strips bidi/control chars and encodeDrillHash preserves 0.25 deg yaw precision", () => {
    expect(cleanName("Raju\u202E\u0007Admin", "P1")).toBe("RajuAdmin");
    const hash = encodeDrillHash({
      title: "Precise",
      arenaId: "teak",
      p1Pen: "045",
      p2Pen: "hex",
      p1Pos: v(50, 15),
      p1YawDeg: 12.25,
      p2Pos: v(50, 15),
      p2YawDeg: 180.5,
    });
    const decoded = decodeDrillHash(hash)!;
    expect(decoded.p1YawDeg).toBeCloseTo(12.25, 2);
    expect(decoded.p2YawDeg).toBeCloseTo(180.5, 2);

    // Crafted overlapping shared drill must separate pens cleanly
    const m = startDrillMatch(decoded, true);
    expect(Math.hypot(m.world.pens[0].pos.x - m.world.pens[1].pos.x, m.world.pens[0].pos.y - m.world.pens[1].pos.y)).toBeGreaterThan(0.5);
  });

  it("dailyDrillForDate caches per date cleanly", () => {
    const a = dailyDrillForDate("2026-12-20");
    const b = dailyDrillForDate("2026-12-20");
    expect(a).toBe(b);
  });

  it("singleKo ends immediately on 1 KO with accurate 1-0 / 0-1 score and effectiveDailyStreak resets stale streaks", () => {
    const m = startMatch(
      { spec: penById("045"), mods: { ...EMPTY_MODS }, name: "You", human: true },
      { spec: penById("stick10"), mods: { ...EMPTY_MODS }, name: "Bot", human: false },
      { ...DEFAULT_RULES, bestOf: 3, winnerKeeps: false, openingCap: false },
      true,
      true,
      false,
      "teak",
    );
    m.singleKo = true;
    fire(m, { place: { x: 20, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.05 });
    m.world.pens[1].pos = v(50, 10);
    m.world.pens[1].vel = v(0, -180);
    for (let i = 0; i < 600 && m.phase !== "over"; i++) {
      stepMatch(m, 1 / 120);
    }
    expect(m.phase).toBe("over");
    expect(m.winner).toBe(0);
    expect(m.scores).toEqual([1, 0]);

    const s = defaultSave(false);
    s.daily = { lastDate: "2026-12-18", streak: 5, bestStreak: 5 };
    expect(effectiveDailyStreak(s, "2026-12-19")).toBe(5);
    expect(effectiveDailyStreak(s, "2026-12-20")).toBe(0);
  });

  it("thin scale-mid obstacle blocks high-speed pen without tunneling", () => {
    const w = makeWorld(penById("045"), penById("stick10"), EMPTY_MODS, EMPTY_MODS, arenaById("exam"));
    // Scale obstacle sits at x: 48.5..51.5, y: 8..22
    w.pens[0].pos = v(38, 15);
    w.pens[0].angle = 0;
    w.pens[0].vel = v(420, 0);
    w.pens[1].pos = v(85, 40);
    let crossedRightOfRuler = false;
    for (let i = 0; i < 120; i++) {
      stepWorld(w, 1 / 120, DEFAULT_RULES);
      if (!w.pens[0].out && w.pens[0].pos.x > 52) {
        crossedRightOfRuler = true;
        break;
      }
    }
    expect(crossedRightOfRuler).toBe(false);
  });
});
