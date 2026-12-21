import { ARENAS } from "../desks/arenas.ts";
import { fire, stepMatch } from "../match/match.ts";
import { ROSTER } from "../pens/roster.ts";
import { createRng, hashSeed } from "../physics/rng.ts";
import { radToDeg, v, wrapDeg } from "../physics/vec2.ts";
import { type DrillDef, startDrillMatch } from "./drills.ts";

const dailyCache = new Map<string, DrillDef>();

export function todayIsoDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Generate (and memoize) a deterministic, physics-verified 1-shot daily puzzle from an ISO date string. */
export function dailyDrillForDate(isoDate: string): DrillDef {
  const cached = dailyCache.get(isoDate);
  if (cached) return cached;

  const rng = createRng(hashSeed(`last-bench-daily:${isoDate}`));
  const arena = ARENAS[Math.floor(rng() * ARENAS.length)]!;
  const p1Pool = ROSTER.filter((p) => !p.metal);
  const p1Spec = p1Pool[Math.floor(rng() * p1Pool.length)]!;
  const p2Spec = ROSTER[Math.floor(rng() * ROSTER.length)]!;

  for (let attempt = 0; attempt < 18; attempt++) {
    const p2x = 84 + rng() * 9;
    const p2y = 10 + rng() * 32;
    const dist = 16 + rng() * 8;
    const angOffset = (rng() - 0.5) * 0.45;
    const p1x = Math.max(58, p2x - Math.cos(angOffset) * dist);
    const p1y = Math.max(8, Math.min(44, p2y - Math.sin(angOffset) * dist));
    const aimDeg = wrapDeg(radToDeg(Math.atan2(p2y - p1y, p2x - p1x)));

    for (const power of [0.58, 0.72, 0.86]) {
      const candidate: DrillDef = {
        id: `daily-${isoDate}`,
        num: 0,
        title: `Daily Drill · ${isoDate}`,
        hint: "One deterministic trick-shot per day. Everyone gets this exact setup!",
        arenaId: arena.id,
        p1Pen: p1Spec.id,
        p2Pen: p2Spec.id,
        p1Pos: v(Number(p1x.toFixed(1)), Number(p1y.toFixed(1))),
        p1YawDeg: Math.round(aimDeg),
        p2Pos: v(Number(p2x.toFixed(1)), Number(p2y.toFixed(1))),
        p2YawDeg: 180,
        parShots: 1,
        starPowerMax: 0.88,
        solutionHint: {
          place: v(Number(p1x.toFixed(1)), Number(p1y.toFixed(1))),
          yawDeg: Math.round(aimDeg),
          contactT: 0.5,
          aimDeg,
          power,
        },
      };

      const m = startDrillMatch(candidate, true);
      fire(m, candidate.solutionHint!);
      for (let i = 0; i < 600; i++) {
        if (m.phase === "over") break;
        stepMatch(m, 1 / 120);
      }
      if (m.winner === 0) {
        dailyCache.set(isoDate, candidate);
        return candidate;
      }
    }
  }

  const fallback: DrillDef = {
    id: `daily-${isoDate}`,
    num: 0,
    title: `Daily Drill · ${isoDate}`,
    hint: "One deterministic trick-shot per day.",
    arenaId: "teak",
    p1Pen: "045",
    p2Pen: "stick10",
    p1Pos: v(68, 26),
    p1YawDeg: 0,
    p2Pos: v(88, 26),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 0.85,
    solutionHint: { place: v(68, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.65 },
  };
  dailyCache.set(isoDate, fallback);
  return fallback;
}

export function formatDailyShare(
  isoDate: string,
  stars: 1 | 2 | 3,
  shots: number,
  maxPowerPct: number,
): string {
  const starStr = "★".repeat(stars) + "☆".repeat(3 - stars);
  return `Last Bench Daily (${isoDate}) · ${starStr} · ${shots} flick${shots === 1 ? "" : "s"} · ${Math.round(maxPowerPct)}% power`;
}
