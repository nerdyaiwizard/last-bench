import { describe, expect, it } from "vitest";
import { arenaById } from "../src/desks/arenas.ts";
import { activePlayCreditMs, startMatch, stepMatch } from "../src/match/match.ts";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import {
  applyTrophyDelta,
  BENCH_ARENAS,
  collectionLevelFor,
  COLOSSEUM_THRESHOLD,
  DAILY_LUCKY_BOX_CAP,
  LOSS_SHIELD_THRESHOLD,
  luckyBoxRewardForStars,
  luckyBoxStepUpgrade,
  ROAD_MILESTONES,
  rollLuckyBox,
  seasonIdForDate,
  softResetColosseum,
  softResetColosseumRating,
} from "../src/modes/benchRoad.ts";
import { todayIsoDate } from "../src/modes/daily.ts";
import { isStoryChapterUnlocked, STORY_CHAPTERS } from "../src/modes/story.ts";
import {
  kineticEnergyOf,
  LEVEL_THRESHOLDS_MS,
  levelForPlayMs,
  penById,
  resolvePenSpec,
  ROSTER,
  type PenArchetypeId,
} from "../src/pens/roster.ts";
import { simulatePreview } from "../src/physics/preview.ts";
import { TEAK } from "../src/physics/edge.ts";
import { v } from "../src/physics/vec2.ts";
import {
  applyLaunchAbilities,
  applyShot,
  expireDynamicZones,
  makeWorld,
  markOuts,
  MAX_DYNAMIC_ZONES,
  pushDynamicZone,
  stepWorld,
} from "../src/physics/world.ts";
import {
  bracketForLevel,
  bracketsCompatible,
  normalizeLoadoutForQueue,
} from "../src/protocol/pvp.ts";
import {
  addPenBonusMs,
  addPenPlayMs,
  awardDailyLuckyBox,
  claimLuckyBoxReward,
  dailyStreakStatus,
  defaultSave,
  effectiveDailyStreak,
  formatTrophyChange,
  formatTrophyMilestones,
  syncSeasonRollover,
  levelForPen,
  migrateV1,
  recordDailyClear,
  recordStoryClear,
  recordStoryMatchOutcome,
  recordTrophyResult,
  totalMasteryMsForPen,
} from "../src/storage/save.ts";
import { recordMatchResult } from "../src/storage/box.ts";
import { createRng } from "../src/physics/rng.ts";

describe("v3 Pen Roster Energy Envelope & Bounded Progression", () => {
  it("places all 10 pens inside the balanced ~138k-172k KE band at Lv.3 Neutral", () => {
    for (const base of ROSTER) {
      const lv3 = resolvePenSpec(base, 3, "neutral");
      const ke = kineticEnergyOf(lv3);
      expect(ke, `${base.id} KE=${Math.round(ke)}`).toBeGreaterThanOrEqual(137_500);
      expect(ke, `${base.id} KE=${Math.round(ke)}`).toBeLessThanOrEqual(172_500);
    }
  });

  it("caps Lv.5 + archetype stat deltas strictly within ±9% vs Lv.1 Neutral", () => {
    for (const base of ROSTER) {
      const lv1 = resolvePenSpec(base, 1, "neutral");
      for (const arch of ["neutral", "striker", "anchor"] as PenArchetypeId[]) {
        const lv5 = resolvePenSpec(base, 5, arch);
        expect(lv5.mass / lv1.mass, `${base.id} mass ${arch}`).toBeGreaterThanOrEqual(0.91);
        expect(lv5.mass / lv1.mass, `${base.id} mass ${arch}`).toBeLessThanOrEqual(1.09);
        expect(lv5.maxSpeed / lv1.maxSpeed, `${base.id} speed ${arch}`).toBeGreaterThanOrEqual(0.91);
        expect(lv5.maxSpeed / lv1.maxSpeed, `${base.id} speed ${arch}`).toBeLessThanOrEqual(1.09);
        expect(lv5.friction / lv1.friction, `${base.id} friction ${arch}`).toBeGreaterThanOrEqual(0.91);
        expect(lv5.friction / lv1.friction, `${base.id} friction ${arch}`).toBeLessThanOrEqual(1.09);
        expect(lv5.rollGrip / lv1.rollGrip, `${base.id} rollGrip ${arch}`).toBeGreaterThanOrEqual(0.91);
        expect(lv5.rollGrip / lv1.rollGrip, `${base.id} rollGrip ${arch}`).toBeLessThanOrEqual(1.09);
        expect(lv5.angDamp / lv1.angDamp, `${base.id} angDamp ${arch}`).toBeGreaterThanOrEqual(0.91);
        expect(lv5.angDamp / lv1.angDamp, `${base.id} angDamp ${arch}`).toBeLessThanOrEqual(1.09);
      }
    }
  });

  it("maps active play-time thresholds accurately to Lv.1..Lv.5", () => {
    expect(levelForPlayMs(0)).toBe(1);
    expect(levelForPlayMs(LEVEL_THRESHOLDS_MS[2] - 1)).toBe(1);
    expect(levelForPlayMs(LEVEL_THRESHOLDS_MS[2])).toBe(2);
    expect(levelForPlayMs(LEVEL_THRESHOLDS_MS[3])).toBe(3);
    expect(levelForPlayMs(LEVEL_THRESHOLDS_MS[4])).toBe(4);
    expect(levelForPlayMs(LEVEL_THRESHOLDS_MS[5])).toBe(5);
  });
});

describe("v3 Classical-Mechanics Signature Abilities (all 10 pens)", () => {
  it("1. stick10 Skip-Skid cuts drag once per round on Rank I+ for farther opening glide", () => {
    const w1 = makeWorld(penById("stick10"), penById("045"), TEAK, 1, 3);
    const w3 = makeWorld(penById("stick10"), penById("045"), TEAK, 3, 3);
    const cmd = { place: v(15, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.55 };
    applyShot(w1.pens[0], cmd, true, { ...DEFAULT_RULES, openingCap: false });
    applyShot(w3.pens[0], cmd, true, { ...DEFAULT_RULES, openingCap: false });
    expect(w1.pens[0].skipTimer).toBe(0);
    expect(w3.pens[0].skipTimer).toBeGreaterThan(0.2);
    for (let i = 0; i < 60; i++) {
      stepWorld(w1, 1 / 120, DEFAULT_RULES);
      stepWorld(w3, 1 / 120, DEFAULT_RULES);
    }
    expect(w3.pens[0].pos.x).toBeGreaterThan(w1.pens[0].pos.x);
  });

  it("2. hex Splinter Guard absorbs first snap impulse as hairline crack and raises overhang margin", () => {
    const w = makeWorld(penById("metal"), penById("hex"), TEAK, 3, 3);
    w.pens[0].pos = v(40, 26);
    w.pens[1].pos = v(58, 26);
    applyShot(w.pens[0], { place: v(40, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 1 }, false, DEFAULT_RULES);
    let sawGuard = false;
    for (let i = 0; i < 60; i++) {
      for (const ev of stepWorld(w, 1 / 120, { ...DEFAULT_RULES, hexSnap: true })) {
        if (ev.ability === "splinter_guard") sawGuard = true;
      }
    }
    expect(sawGuard).toBe(true);
    expect(w.pens[1].hairlineCracked).toBe(true);
    expect(w.pens[1].snapped).toBeUndefined();

    // Overhang lip margin check: slightly past x=100 stays on desk for Lv.3 hex, falls for Lv.1 hex
    const wLip = makeWorld(penById("hex"), penById("hex"), TEAK, 1, 3);
    wLip.pens[0].pos = v(-0.4, 26);
    wLip.pens[1].pos = v(TEAK.w + 0.4, 26);
    markOuts(wLip, DEFAULT_RULES);
    expect(wLip.pens[0].out).toBe(true);
    expect(wLip.pens[1].out).toBe(false);
  });

  it("3. 045 Sweet-Spot Knock boosts elastic transfer on square center hit", () => {
    const w = makeWorld(penById("045"), penById("045"), TEAK, 3, 1);
    w.pens[0].pos = v(40, 26);
    w.pens[1].pos = v(58, 26);
    w.pens[1].angle = Math.PI / 2;
    applyShot(w.pens[0], { place: v(40, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.8 }, false, DEFAULT_RULES);
    let sawSweet = false;
    for (let i = 0; i < 60; i++) {
      for (const ev of stepWorld(w, 1 / 120, DEFAULT_RULES)) {
        if (ev.ability === "sweet_spot") sawSweet = true;
      }
    }
    expect(sawSweet).toBe(true);
  });

  it("4. gripper Stiction Plant brakes harder near the lip at low slip velocity", () => {
    const w1 = makeWorld(penById("gripper"), penById("045"), TEAK, 1, 3);
    const w5 = makeWorld(penById("gripper"), penById("045"), TEAK, 5, 3);
    w1.pens[0].pos = v(94, 26);
    w1.pens[0].vel = v(28, 0);
    w5.pens[0].pos = v(94, 26);
    w5.pens[0].vel = v(28, 0);
    for (let i = 0; i < 40; i++) {
      stepWorld(w1, 1 / 120, DEFAULT_RULES);
      stepWorld(w5, 1 / 120, DEFAULT_RULES);
    }
    expect(w5.pens[0].pos.x).toBeLessThan(w1.pens[0].pos.x);
  });

  it("5. gel Lubricant Arc spawns dynamic slick zone on off-center flick with FIFO cap 2 & 2-turn expiry", () => {
    const w = makeWorld(penById("gel"), penById("045"), TEAK, 3, 3);
    const cmd = { place: v(24, 26), yawDeg: 0, contactT: 0.1, aimDeg: 0, power: 0.6 };
    applyShot(w.pens[0], cmd, false, DEFAULT_RULES);
    const ev = applyLaunchAbilities(w, w.pens[0], cmd);
    expect(ev?.ability).toBe("lubricant_arc");
    expect(w.dynamicZones.length).toBe(1);

    pushDynamicZone(w, { kind: "slick", label: "S2", x: 30, y: 20, w: 10, h: 4, mult: 0.7, turnsLeft: 2, source: "gel", ownerId: 0 });
    pushDynamicZone(w, { kind: "slick", label: "S3", x: 50, y: 20, w: 10, h: 4, mult: 0.7, turnsLeft: 2, source: "gel", ownerId: 0 });
    expect(w.dynamicZones.length).toBe(MAX_DYNAMIC_ZONES);
    expireDynamicZones(w);
    expect(w.dynamicZones.length).toBe(MAX_DYNAMIC_ZONES);
    expireDynamicZones(w);
    expect(w.dynamicZones.length).toBe(0);
  });

  it("6. metal Inertia Brace reduces central stationary impact impulse vs unbraced baseline", () => {
    const wBraced = makeWorld(penById("stick10"), penById("metal"), TEAK, 3, 5);
    const wUnbraced = makeWorld(penById("stick10"), penById("metal"), TEAK, 3, 5);
    wUnbraced.pens[1].abilityRank = 0; // isolate pure ability reduction at identical mass
    for (const w of [wBraced, wUnbraced]) {
      w.pens[0].pos = v(40, 26);
      w.pens[1].pos = v(58, 26);
      w.pens[1].angle = Math.PI / 2;
      applyShot(w.pens[0], { place: v(40, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.8 }, false, DEFAULT_RULES);
    }
    let sawBrace = false;
    for (let i = 0; i < 60; i++) {
      for (const ev of stepWorld(wBraced, 1 / 120, DEFAULT_RULES)) {
        if (ev.ability === "inertia_brace") sawBrace = true;
      }
      stepWorld(wUnbraced, 1 / 120, DEFAULT_RULES);
    }
    expect(sawBrace).toBe(true);
    expect(wBraced.pens[1].pos.x).toBeLessThan(wUnbraced.pens[1].pos.x);
  });

  it("7. trimax Rail-Glide Bank triggers on obstacle rebound without creating free energy", () => {
    const exam = arenaById("exam");
    const scale = exam.obstacles[0]!;
    const w = makeWorld(penById("trimax"), penById("045"), exam, 5, 3);
    w.pens[0].pos = v(scale.x - 6, scale.y + 4);
    w.pens[0].vel = v(90, 90);
    const preSpeed = Math.hypot(w.pens[0].vel.x, w.pens[0].vel.y);
    let sawRail = false;
    for (let i = 0; i < 40; i++) {
      for (const ev of stepWorld(w, 1 / 120, DEFAULT_RULES)) {
        if (ev.ability === "rail_glide") sawRail = true;
      }
    }
    expect(sawRail).toBe(true);
    expect(Math.hypot(w.pens[0].vel.x, w.pens[0].vel.y)).toBeLessThanOrEqual(preSpeed * 1.02);
  });

  it("8. maxtip Extended Lever boosts whip spin on extreme off-center flicks", () => {
    const w1 = makeWorld(penById("maxtip"), penById("045"), TEAK, 1, 3);
    const w5 = makeWorld(penById("maxtip"), penById("045"), TEAK, 5, 3);
    const cmd = { place: v(24, 26), yawDeg: 0, contactT: 0.05, aimDeg: 90, power: 0.7 };
    applyShot(w1.pens[0], cmd, false, DEFAULT_RULES);
    applyShot(w5.pens[0], cmd, false, DEFAULT_RULES);
    expect(Math.abs(w5.pens[0].omega)).toBeGreaterThan(Math.abs(w1.pens[0].omega));
  });

  it("9. sparkle Resonance Ping triggers once per flick on obstacle bounce", () => {
    const exam = arenaById("exam");
    const scale = exam.obstacles[0]!;
    const w = makeWorld(penById("sparkle"), penById("045"), exam, 5, 3);
    w.pens[0].pos = v(scale.x - 5, scale.y + 7);
    w.pens[0].vel = v(110, 0);
    let pings = 0;
    for (let i = 0; i < 40; i++) {
      for (const ev of stepWorld(w, 1 / 120, DEFAULT_RULES)) {
        if (ev.ability === "resonance_ping") pings += 1;
      }
    }
    expect(pings).toBe(1);
  });

  it("10. hero Capillary Spill drops an ink slick beneath struck pen on heavy impact", () => {
    const w = makeWorld(penById("hero"), penById("045"), TEAK, 3, 3);
    w.pens[0].pos = v(40, 26);
    w.pens[1].pos = v(58, 26);
    applyShot(w.pens[0], { place: v(40, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.9 }, false, DEFAULT_RULES);
    let sawSpill = false;
    for (let i = 0; i < 60; i++) {
      for (const ev of stepWorld(w, 1 / 120, DEFAULT_RULES)) {
        if (ev.ability === "capillary_spill") sawSpill = true;
      }
    }
    expect(sawSpill).toBe(true);
    expect(w.dynamicZones.some((z) => z.source === "hero")).toBe(true);
  });

  it("simulatePreview clones levels/dynamicZones without mutating live world", () => {
    const w = makeWorld(penById("gel"), penById("045"), TEAK, 3, 3);
    const cmd = { place: v(25, 26), yawDeg: 0, contactT: 0.1, aimDeg: 0, power: 0.8 };
    const prev = simulatePreview(w, 0, cmd, false, DEFAULT_RULES);
    expect(prev.attackerPath.length).toBeGreaterThan(1);
    expect(w.dynamicZones.length).toBe(0);
  });
});

describe("Anti-AFK Active Time, Story Mode, Bench Road & PvP Protocol", () => {
  it("caps aim time at 12s/turn, pauses when hidden, and blocks <15s forfeit farming", () => {
    const m = startMatch(
      { spec: penById("045"), level: 1, archetype: "neutral", name: "You", human: true },
      { spec: penById("stick10"), level: 1, archetype: "neutral", name: "Bot", human: false },
      DEFAULT_RULES,
      true,
      false,
    );
    // Simulate 30s sitting idle in place/aim
    for (let i = 0; i < 3600; i++) stepMatch(m, 1 / 120, true);
    expect(m.activePlaySec).toBeCloseTo(12, 1);
    expect(activePlayCreditMs(m)).toBe(0); // < 15s threshold

    // Hidden tab adds zero time
    const before = m.activePlaySec;
    m.phase = "rolling";
    m.world.pens[0].vel = v(10, 0);
    for (let i = 0; i < 120; i++) stepMatch(m, 1 / 120, false);
    expect(m.activePlaySec).toBe(before);

    // Real rolling play pushes past 15s and awards credit
    m.activePlaySec = 16.5;
    expect(activePlayCreditMs(m)).toBe(16_500);
  });

  it("progresses through 6 Story chapters, unlocks pens + 5m credit, and grants Bench Legend crest", () => {
    const s = defaultSave(false);
    expect(STORY_CHAPTERS.length).toBe(6);
    expect(isStoryChapterUnlocked(0, s.story.clearedChapters)).toBe(true);
    expect(isStoryChapterUnlocked(1, s.story.clearedChapters)).toBe(false);

    const ch1 = recordStoryClear(s, "ch1", "045");
    expect(ch1.firstClear).toBe(true);
    expect(ch1.unlockedPenId).toBe("gripper");
    expect(ch1.creditAddedMs).toBe(300_000);
    expect(s.owned).toContain("gripper");
    expect(isStoryChapterUnlocked(1, s.story.clearedChapters)).toBe(true);

    // Replaying chapter gives zero duplicate credit and zero trophies
    const replay = recordStoryClear(s, "ch1", "045");
    expect(replay.firstClear).toBe(false);
    expect(replay.creditAddedMs).toBe(0);

    // Bonus mastery credit lives in penBonusMs, never polluting verified penPlayMs
    expect(s.penBonusMs["045"]).toBe(300_000);
    expect(s.penPlayMs["045"] ?? 0).toBe(0);

    const finale = recordStoryClear(s, "ch5b", "045");
    expect(finale.grantedLegend).toBe(true);
    expect(s.benchLegend).toBe(true);
    expect(s.owned).toContain("hero");
  });

  it("blocks Story replay trophy farming and Story losses while still awarding first-clear trophies", () => {
    const s = defaultSave(false);
    const lossFirst = recordStoryMatchOutcome(s, "ch1", "045", false, "2026-12-20");
    expect(lossFirst.trophyRes).toBeNull();
    expect(s.trophies).toBe(0);

    const firstWin = recordStoryMatchOutcome(s, "ch1", "045", true, "2026-12-20");
    expect(firstWin.storyRes?.firstClear).toBe(true);
    expect(firstWin.trophyRes?.delta).toBe(30);
    expect(s.trophies).toBe(30);

    // Replaying cleared Ch.1 (win or loss) must never call recordTrophyResult
    const replayWin = recordStoryMatchOutcome(s, "ch1", "045", true, "2026-12-20");
    expect(replayWin.wasReplay).toBe(true);
    expect(replayWin.trophyRes).toBeNull();
    expect(s.trophies).toBe(30);

    const replayLoss = recordStoryMatchOutcome(s, "ch1", "045", false, "2026-12-20");
    expect(replayLoss.wasReplay).toBe(true);
    expect(replayLoss.trophyRes).toBeNull();
    expect(s.trophies).toBe(30);
  });

  it("enforces Bench Road Loss Shield <450, Trophy Gates 450+, milestone alignment & Colosseum separation", () => {
    expect(BENCH_ARENAS.length).toBe(6);
    expect(BENCH_ARENAS[5]!.unlockPenId).toBeUndefined();
    for (const arena of BENCH_ARENAS) {
      if (arena.unlockPenId) {
        const ms = ROAD_MILESTONES.find((m) => m.trophies === arena.minTrophies);
        expect(ms?.rewardPenId, `${arena.id} unlockPenId mismatch`).toBe(arena.unlockPenId);
      }
    }

    // Loss Shield protects below 450; gateHeld still true at exact arena gate 100
    expect(LOSS_SHIELD_THRESHOLD).toBe(450);
    expect(applyTrophyDelta(100, false).next).toBe(100);
    expect(applyTrophyDelta(100, false).gateHeld).toBe(true);
    expect(applyTrophyDelta(100, false).lossShielded).toBe(true);
    expect(applyTrophyDelta(260, false).next).toBe(260);
    expect(applyTrophyDelta(260, false).lossShielded).toBe(true);
    expect(applyTrophyDelta(260, false).gateHeld).toBe(false);

    // At 450+, Trophy Gates enforce floor clamping with real trophy loss above the gate
    expect(applyTrophyDelta(465, false).next).toBe(450);
    expect(applyTrophyDelta(465, false).gateHeld).toBe(true);
    expect(applyTrophyDelta(465, false).lossShielded).toBe(false);
    expect(applyTrophyDelta(480, false).next).toBe(460);
    expect(applyTrophyDelta(480, false).gateHeld).toBe(false);

    expect(softResetColosseum(1450)).toBe(COLOSSEUM_THRESHOLD);
    expect(softResetColosseumRating(450)).toBe(225);
    expect(softResetColosseumRating(450, 0.5)).toBe(225);
    expect(seasonIdForDate(new Date("2026-01-01T00:00:00Z"))).not.toBe(
      seasonIdForDate(new Date("2026-02-05T00:00:00Z")),
    );

    // Local-calendar date helper avoids UTC rollover drift in non-UTC timezones
    const dLocal = new Date(2026, 11, 21, 0, 5, 0);
    expect(todayIsoDate(dLocal)).toBe("2026-12-21");

    // Mid-session foreground season rollover soft-resets Colosseum Rating while keeping permanent road capped
    const liveSave = defaultSave(false);
    liveSave.trophies = COLOSSEUM_THRESHOLD;
    liveSave.colosseumRating = 300;
    liveSave.seasonId = "S0";
    expect(syncSeasonRollover(liveSave, new Date("2026-02-05T00:00:00Z"))).toBe(true);
    expect(liveSave.colosseumRating).toBe(150);
    expect(syncSeasonRollover(liveSave, new Date("2026-02-05T00:00:00Z"))).toBe(false);

    // Season rollover keeps permanent Trophy Road pinned at 1000 while soft-resetting Colosseum Rating
    const rolled = migrateV1({ version: 2, seasonId: "S0", trophies: 1450 });
    expect(rolled.trophies).toBe(COLOSSEUM_THRESHOLD);
    expect(rolled.colosseumRating).toBe(225);
    expect(rolled.bestColosseumRating).toBe(450);

    // Explicit colosseumRating is preserved on mixed saves instead of resurrecting legacy excess
    const mixed = migrateV1({
      version: 2,
      seasonId: seasonIdForDate(),
      trophies: 1200,
      colosseumRating: 50,
    });
    expect(mixed.trophies).toBe(COLOSSEUM_THRESHOLD);
    expect(mixed.colosseumRating).toBe(50);

    // formatTrophyChange handles road, Colosseum, split crossings, and zero-delta shields cleanly
    expect(formatTrophyChange(960, 0, 990, 0, false, false)).toBe("+30 🏆");
    expect(formatTrophyChange(260, 0, 260, 0, true, false)).toBe("0 🏆 (Loss Shield <450)");
    expect(formatTrophyChange(450, 0, 450, 0, false, true)).toBe("0 🏆 (Gate held)");
    expect(formatTrophyChange(465, 0, 450, 0, false, true)).toBe("-15 🏆 (Gate held)");
    expect(formatTrophyChange(990, 0, 1000, 14, false, false)).toBe("+10 🏆 · +14 CR");
    expect(formatTrophyChange(1000, 20, 1000, 44, false, false)).toBe("+24 CR");
    expect(formatTrophyChange(1000, 20, 1000, 0, false, true)).toBe("-20 CR (Gate held)");
    expect(formatTrophyChange(1000, 0, 1000, 0, false, true)).toBe("0 CR (Gate held)");

    const s = defaultSave(false);
    expect(collectionLevelFor(s.penPlayMs, s.penBonusMs)).toBe(10);
    const r = recordTrophyResult(s, true, "045", "2026-12-20");
    expect(r.delta).toBe(30);
    expect(r.boxAwarded).toBe(true);
    // Crossing m-60 surfaces unlockedMilestones and writes bonus credit to penBonusMs only
    const r2 = recordTrophyResult(s, true, "045", "2026-12-20");
    expect(r2.unlockedMilestones.length).toBe(1);
    expect(formatTrophyMilestones(r2.unlockedMilestones)).toContain("Bench Bonus");
    expect(s.penBonusMs["045"]).toBe(5 * 60_000);
    expect(s.penPlayMs["045"] ?? 0).toBe(0);

    // Above 1000, Trophy Road stays at 1000 while Colosseum Rating moves independently
    s.trophies = COLOSSEUM_THRESHOLD;
    s.colosseumRating = 20;
    const crLoss = recordTrophyResult(s, false, "045", "2026-12-20");
    expect(s.trophies).toBe(COLOSSEUM_THRESHOLD);
    expect(s.colosseumRating).toBe(0);
    expect(crLoss.delta).toBe(-20);
    expect(crLoss.gateHeld).toBe(true);

    // Daily cap 3 instant Lucky Boxes (r and r2 each awarded 1 -> 1 remaining)
    expect(awardDailyLuckyBox(s, "2026-12-20")).toBe(true);
    expect(awardDailyLuckyBox(s, "2026-12-20")).toBe(false);
    expect(s.luckyBoxes.pending).toBe(DAILY_LUCKY_BOX_CAP);

    const reward = rollLuckyBox(42, 12, s.owned);
    const rng = createRng(42);
    let expectedStars: 1 | 2 | 3 | 4 | 5 = 1;
    let expectedTaps = 0;
    for (let i = 0; i < 4; i++) {
      expectedTaps += 1;
      expectedStars = luckyBoxStepUpgrade(expectedStars, 12, rng());
      if (expectedStars >= 5) break;
    }
    expect(reward).toEqual(luckyBoxRewardForStars(expectedStars, expectedTaps, s.owned));
    expect(reward.stars).toBeGreaterThanOrEqual(1);
    expect(reward.stars).toBeLessThanOrEqual(5);
    expect(luckyBoxStepUpgrade(1, 10, 0.05)).toBe(2);
    expect(luckyBoxStepUpgrade(5, 50, 0.01)).toBe(5);

    const bonusBefore = s.penBonusMs["045"] ?? 0;
    claimLuckyBoxReward(s, "045", reward, "2026-12-20");
    expect(s.luckyBoxes.pending).toBe(DAILY_LUCKY_BOX_CAP - 1);
    expect(s.luckyBoxes.openedToday).toBe(1);
    expect(s.penBonusMs["045"]).toBe(bonusBefore + reward.creditMs);
    expect(s.penPlayMs["045"] ?? 0).toBe(0);

    // Mastery level combines active play + bonus credit cleanly
    addPenPlayMs(s, "stick10", 20 * 60_000);
    addPenBonusMs(s, "stick10", 10 * 60_000);
    expect(totalMasteryMsForPen(s, "stick10")).toBe(30 * 60_000);
    expect(levelForPen(s, "stick10")).toBe(2);
    expect(s.penPlayMs["stick10"]).toBe(20 * 60_000);
    expect(s.penBonusMs["stick10"]).toBe(10 * 60_000);
  });

  it("softens Daily Drill streak with 1-day freeze grace, recharge, and tracks lossStreak", () => {
    const s = defaultSave(false);
    recordDailyClear(s, "2026-12-10");
    recordDailyClear(s, "2026-12-11");
    expect(s.daily.streak).toBe(2);

    // Miss Dec 12 -> Dec 13 shows grace active & streak preserved
    const grace = dailyStreakStatus(s, "2026-12-13");
    expect(grace).toEqual({ streak: 2, graceActive: true, freezeCharges: 1 });
    expect(effectiveDailyStreak(s, "2026-12-13")).toBe(2);

    // Catch-up clear on Dec 13 consumes freeze & advances streak to 3
    recordDailyClear(s, "2026-12-13");
    expect(s.daily.streak).toBe(3);
    expect(s.daily.freezeCharges).toBe(0);

    // Missing another day while freezeCharges=0 drops streak immediately & full reset restores fresh grace charge
    expect(effectiveDailyStreak(s, "2026-12-15")).toBe(0);
    const sMiss1 = migrateV1({
      version: 2,
      daily: { lastDate: "2026-12-10", streak: 3, bestStreak: 3, freezeCharges: 0, freezeProgress: 0 },
    });
    recordDailyClear(sMiss1, "2026-12-12");
    expect(sMiss1.daily.streak).toBe(1);
    expect(sMiss1.daily.freezeCharges).toBe(1);

    // Stale lastDate with streak=0 must not burn a freeze charge on first clear
    const sZero = migrateV1({
      version: 2,
      daily: { lastDate: "2026-12-10", streak: 0, bestStreak: 0, freezeCharges: 1, freezeProgress: 0 },
    });
    recordDailyClear(sZero, "2026-12-12");
    expect(sZero.daily.streak).toBe(1);
    expect(sZero.daily.freezeCharges).toBe(1);

    // 3 consecutive clears recharge the freeze charge
    recordDailyClear(s, "2026-12-14");
    recordDailyClear(s, "2026-12-15");
    recordDailyClear(s, "2026-12-16");
    expect(s.daily.freezeCharges).toBe(1);
    expect(s.daily.streak).toBe(6);

    // Missing 2 full days wipes streak even with a freeze charge
    expect(effectiveDailyStreak(s, "2026-12-19")).toBe(0);
    recordDailyClear(s, "2026-12-19");
    expect(s.daily.streak).toBe(1);
    expect(s.daily.freezeCharges).toBe(1);

    // Story first-clear + m-60 milestone combined credit crosses Lv.1 -> Lv.2
    const sLv = defaultSave(false);
    addPenPlayMs(sLv, "045", 20 * 60_000);
    sLv.trophies = 40;
    const lvBefore = levelForPen(sLv, "045");
    expect(lvBefore).toBe(1);
    const chOutcome = recordStoryMatchOutcome(sLv, "ch1", "045", true, "2026-12-20");
    expect(chOutcome.storyRes?.newLevel).toBe(1); // Story alone only reached 25m
    expect(chOutcome.trophyRes?.unlockedMilestones.length).toBe(1); // m-60 adds +5m more
    expect(levelForPen(sLv, "045")).toBe(2);

    // Consecutive lossStreak drives stuck-wall warm-up nudge and resets on win
    recordMatchResult(s, false, "golu");
    recordMatchResult(s, false, "golu");
    expect(s.lossStreak).toBe(2);
    recordMatchResult(s, true, "golu");
    expect(s.lossStreak).toBe(0);
  });

  it("enforces PvP dual-queue loadout normalization and bracket widening", () => {
    expect(normalizeLoadoutForQueue("common", { penId: "hero", level: 5, archetype: "anchor" })).toEqual({
      penId: "hero",
      level: 3,
      archetype: "neutral",
    });
    expect(normalizeLoadoutForQueue("ladder", { penId: "045", level: 3, archetype: "striker" })).toEqual({
      penId: "045",
      level: 3,
      archetype: "neutral",
    });
    expect(normalizeLoadoutForQueue("ladder", { penId: "045", level: 5, archetype: "striker" })).toEqual({
      penId: "045",
      level: 5,
      archetype: "striker",
    });

    expect(bracketForLevel(1)).toBe("1-2");
    expect(bracketForLevel(3)).toBe("3");
    expect(bracketForLevel(5)).toBe("4-5");
    expect(bracketsCompatible("1-2", "4-5", 5)).toBe(false);
    expect(bracketsCompatible("1-2", "3", 16)).toBe(true);
    expect(bracketsCompatible("1-2", "4-5", 31)).toBe(true);
  });
});
