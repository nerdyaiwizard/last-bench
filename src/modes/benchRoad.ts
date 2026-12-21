import type { ArenaId } from "../desks/arenas.ts";
import { levelForPlayMs, ROSTER } from "../pens/roster.ts";
import { createRng } from "../physics/rng.ts";

export interface BenchArenaDef {
  id: string;
  tier: number;
  name: string;
  arenaId: ArenaId;
  minTrophies: number;
  gateTrophies: number;
  unlockPenId?: string;
  blurb: string;
}

export interface RoadMilestone {
  trophies: number;
  id: string;
  label: string;
  rewardPenId?: string;
  creditMs?: number;
  grantsLegend?: boolean;
}

export interface LuckyBoxReward {
  stars: 1 | 2 | 3 | 4 | 5;
  tapsUsed: number;
  creditMs: number;
  unlockedPenId: string | null;
  label: string;
}

export const DAILY_LUCKY_BOX_CAP = 3;
export const LOSS_SHIELD_THRESHOLD = 450;
export const COLOSSEUM_THRESHOLD = 1000;
/**
 * Milestone 2 seasonal soft-reset multiplier applied to Colosseum Rating above the
 * permanent Trophy Road cap (1000 🏆). Example: +400 Colosseum Rating resets to +200.
 * Permanent Trophy Road progress (0..1000) never resets across seasons.
 */
export const COLOSSEUM_SOFT_RESET_FACTOR = 0.5;
const SEASON_EPOCH_MS = Date.UTC(2026, 0, 1);
const SEASON_LEN_MS = 28 * 86_400_000;

export const BENCH_ARENAS: BenchArenaDef[] = [
  {
    id: "desk-1",
    tier: 1,
    name: "Classic Teak",
    arenaId: "teak",
    minTrophies: 0,
    gateTrophies: 0,
    blurb: "Class 8-B last bench. Starter trio.",
  },
  {
    id: "desk-2",
    tier: 2,
    name: "Library Bench",
    arenaId: "library",
    minTrophies: 100,
    gateTrophies: 100,
    unlockPenId: "gripper",
    blurb: "Green felt runner. Unlocks Gripper.",
  },
  {
    id: "desk-3",
    tier: 3,
    name: "Exam Desk",
    arenaId: "exam",
    minTrophies: 250,
    gateTrophies: 250,
    unlockPenId: "trimax",
    blurb: "15cm Steel Scale & Period 6 clock.",
  },
  {
    id: "desk-4",
    tier: 4,
    name: "Science Lab",
    arenaId: "lab",
    minTrophies: 450,
    gateTrophies: 450,
    unlockPenId: "maxtip",
    blurb: "Slick granite slab & chalk dust.",
  },
  {
    id: "desk-5",
    tier: 5,
    name: "Monsoon Window",
    arenaId: "monsoon",
    minTrophies: 700,
    gateTrophies: 700,
    unlockPenId: "metal",
    blurb: "Rain-slick edges. Heavy metal allowed.",
  },
  {
    id: "colosseum",
    tier: 6,
    name: "Head Boy's Colosseum",
    arenaId: "monsoon",
    minTrophies: COLOSSEUM_THRESHOLD,
    gateTrophies: COLOSSEUM_THRESHOLD,
    blurb: "28-day seasonal rating peak. Bench Legend crest (Hero Fountain unlocks at 850 🏆).",
  },
];

export const ROAD_MILESTONES: RoadMilestone[] = [
  { trophies: 60, id: "m-60", label: "Bench Bonus (+5m bonus mastery credit)", creditMs: 5 * 60_000 },
  { trophies: 100, id: "m-100", label: "Arena 2: Library Bench + Gripper", rewardPenId: "gripper" },
  { trophies: 200, id: "m-200", label: "Gel Add", rewardPenId: "gel" },
  { trophies: 250, id: "m-250", label: "Arena 3: Exam Desk + Trimax Tank", rewardPenId: "trimax" },
  { trophies: 350, id: "m-350", label: "Bench Bonus (+10m bonus mastery credit)", creditMs: 10 * 60_000 },
  { trophies: 450, id: "m-450", label: "Arena 4: Science Lab + Max-Tip Sniper", rewardPenId: "maxtip" },
  { trophies: 600, id: "m-600", label: "Sparkle Neon", rewardPenId: "sparkle" },
  { trophies: 700, id: "m-700", label: "Arena 5: Monsoon Window + Steel Clone", rewardPenId: "metal" },
  { trophies: 850, id: "m-850", label: "Hero Fountain", rewardPenId: "hero" },
  {
    trophies: COLOSSEUM_THRESHOLD,
    id: "m-1000",
    label: "Head Boy's Colosseum + Bench Legend Crest",
    grantsLegend: true,
  },
];

export function arenaForTrophies(trophies: number): BenchArenaDef {
  const t = Number.isFinite(trophies) && trophies > 0 ? Math.floor(trophies) : 0;
  let best = BENCH_ARENAS[0]!;
  for (const a of BENCH_ARENAS) {
    if (t >= a.minTrophies) best = a;
  }
  return best;
}

export function nextArenaFor(trophies: number): BenchArenaDef | null {
  const t = Number.isFinite(trophies) && trophies > 0 ? Math.floor(trophies) : 0;
  return BENCH_ARENAS.find((a) => a.minTrophies > t) ?? null;
}

export function trophyGateFor(trophies: number): number {
  return arenaForTrophies(trophies).gateTrophies;
}

export function applyTrophyDelta(
  current: number,
  won: boolean,
): {
  next: number;
  delta: number;
  gateHeld: boolean;
  lossShielded: boolean;
  prevArena: BenchArenaDef;
  nextArena: BenchArenaDef;
} {
  const safe = Number.isFinite(current) && current > 0 ? Math.floor(current) : 0;
  const prevArena = arenaForTrophies(safe);
  const rawDelta = won
    ? safe >= 700
      ? 24
      : 30
    : safe >= 700
      ? -25
      : safe >= 250
        ? -20
        : -15;
  const rawNext = Math.max(0, safe + rawDelta);
  const gateClamped = won ? rawNext : Math.max(prevArena.gateTrophies, rawNext);
  const lossShielded = !won && safe < LOSS_SHIELD_THRESHOLD;
  const clamped = lossShielded ? safe : gateClamped;
  const gateHeld = !won && gateClamped > rawNext && (!lossShielded || safe === prevArena.gateTrophies);
  return {
    next: clamped,
    delta: clamped - safe,
    gateHeld,
    lossShielded,
    prevArena,
    nextArena: arenaForTrophies(clamped),
  };
}

/** Clash-Royale-style Collection Level: sum of Mastery Levels across all 10 pens (10..50). */
export function collectionLevelFor(
  penPlayMs: Readonly<Record<string, number>>,
  penBonusMs?: Readonly<Record<string, number>>,
): number {
  let sum = 0;
  for (const pen of ROSTER) {
    sum += levelForPlayMs((penPlayMs[pen.id] ?? 0) + (penBonusMs?.[pen.id] ?? 0));
  }
  return sum;
}

/** Deterministic 28-day seasonal key (Castle Busters Colosseum style). */
export function seasonIdForDate(now = new Date()): string {
  const idx = Math.max(1, Math.floor((now.getTime() - SEASON_EPOCH_MS) / SEASON_LEN_MS) + 1);
  return `S${idx}`;
}

/** Clamp a raw trophy total to the permanent Trophy Road range (0..1000). */
export function permanentRoadTrophies(trophies: number): number {
  const safe = Number.isFinite(trophies) && trophies > 0 ? Math.floor(trophies) : 0;
  return Math.min(COLOSSEUM_THRESHOLD, safe);
}

/** Extract seasonal Colosseum Rating above the permanent Trophy Road cap. */
export function colosseumRatingFrom(trophies: number): number {
  const safe = Number.isFinite(trophies) && trophies > 0 ? Math.floor(trophies) : 0;
  return Math.max(0, safe - COLOSSEUM_THRESHOLD);
}

/** Hard floor reset: players above 1000 reset Trophy Road totals cleanly to the Colosseum floor. */
export function softResetColosseum(trophies: number): number {
  return trophies > COLOSSEUM_THRESHOLD ? COLOSSEUM_THRESHOLD : Math.max(0, Math.floor(trophies));
}

/**
 * Multiplier soft reset for seasonal Colosseum Rating (0..∞ above the 1000 🏆 floor).
 * Defaults to 0.5× retention (Milestone 2 server-authoritative seasonal reset semantics).
 */
export function softResetColosseumRating(
  rating: number,
  factor = COLOSSEUM_SOFT_RESET_FACTOR,
): number {
  const safeRating = Number.isFinite(rating) && rating > 0 ? Math.floor(rating) : 0;
  const safeFactor = Number.isFinite(factor) ? Math.max(0, Math.min(1, factor)) : COLOSSEUM_SOFT_RESET_FACTOR;
  return Math.floor(safeRating * safeFactor);
}

const STAR_CREDIT_MS: Record<1 | 2 | 3 | 4 | 5, number> = {
  1: 2 * 60_000,
  2: 4 * 60_000,
  3: 8 * 60_000,
  4: 15 * 60_000,
  5: 30 * 60_000,
};

/**
 * Deterministic tap-to-upgrade Lucky Pencil Box (no wait timers, zero P2W stats).
 * Up to 4 taps upgrade star rarity (1★ -> 5★), slightly improved by Collection Level.
 */
export function rollLuckyBox(
  seed: number,
  collectionLevel: number,
  ownedPens: readonly string[],
): LuckyBoxReward {
  const rng = createRng(seed);
  let stars: 1 | 2 | 3 | 4 | 5 = 1;
  let tapsUsed = 0;
  for (let i = 0; i < 4; i++) {
    tapsUsed += 1;
    stars = luckyBoxStepUpgrade(stars, collectionLevel, rng());
    if (stars >= 5) break;
  }
  return luckyBoxRewardForStars(stars, tapsUsed, ownedPens);
}

/** Deterministic single-tap step probability helper used by the interactive Lucky Box UI. */
export function luckyBoxStepUpgrade(
  currentStars: 1 | 2 | 3 | 4 | 5,
  collectionLevel: number,
  rngVal: number,
): 1 | 2 | 3 | 4 | 5 {
  if (currentStars >= 5) return 5;
  const luckBonus = Math.min(0.08, Math.max(0, (collectionLevel - 10) * 0.002));
  return rngVal < 0.38 + luckBonus ? ((currentStars + 1) as 1 | 2 | 3 | 4 | 5) : currentStars;
}

export function luckyBoxRewardForStars(
  stars: 1 | 2 | 3 | 4 | 5,
  tapsUsed: number,
  ownedPens: readonly string[],
): LuckyBoxReward {
  const creditMs = STAR_CREDIT_MS[stars];
  let unlockedPenId: string | null = null;
  if (stars >= 4) {
    const locked = ROSTER.find((p) => !ownedPens.includes(p.id));
    if (locked) unlockedPenId = locked.id;
  }
  const mins = Math.round(creditMs / 60_000);
  const label = unlockedPenId
    ? `${"★".repeat(stars)} Lucky Box · +${mins}m bonus mastery & unlocked ${ROSTER.find((p) => p.id === unlockedPenId)?.name ?? unlockedPenId}!`
    : `${"★".repeat(stars)} Lucky Box · +${mins}m bonus mastery credit`;
  return { stars, tapsUsed, creditMs, unlockedPenId, label };
}
