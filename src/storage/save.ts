import {
  isValidArchetypeId,
  isValidPenId,
  levelForPlayMs,
  type PenArchetypeId,
  type PenLevel,
} from "../pens/roster.ts";
import {
  applyTrophyDelta,
  colosseumRatingFrom,
  COLOSSEUM_THRESHOLD,
  DAILY_LUCKY_BOX_CAP,
  permanentRoadTrophies,
  ROAD_MILESTONES,
  seasonIdForDate,
  softResetColosseumRating,
  type LuckyBoxReward,
} from "../modes/benchRoad.ts";
import { STORY_CHAPTERS, STORY_FIRST_CLEAR_CREDIT_MS, storyChapterById } from "../modes/story.ts";
import type { QueueType } from "../protocol/pvp.ts";
import { cleanName } from "../ui/escape.ts";

export const SAVE_KEY_V1 = "last-bench-geometry-box-v1";
export const SAVE_KEY_V2 = "last-bench-geometry-box-v2";

const KNOWN_BOT_IDS = new Set(["golu", "pinky", "bunty", "monitor", "nephew", "aarav"]);
const KNOWN_CHAPTER_IDS = new Set(STORY_CHAPTERS.map((c) => c.id));
const KNOWN_DRILL_IDS = new Set([
  "d1-first-flick",
  "d2-top-lip",
  "d3-tail-whip",
  "d4-scale-dodge",
  "d5-eraser-lane",
  "d6-felt-brake",
  "d7-granite-skate",
  "d8-chalk-trap",
  "d9-monsoon-skim",
  "d10-hex-snap",
  "d11-hero-splash",
  "d12-sparkle-pinball",
  "d13-corner-kick",
  "d14-overhang-save",
  "d15-final-boss",
]);
const STARTER_PENS = ["stick10", "hex", "045"];
const LEGACY_XP_TO_MS = 30_000;
const LEGACY_XP_MS_CAP = 30 * 60_000; // cap legacy XP migration at Lv.2 (30 min)

export type TouchMode = "pull" | "swipe";
export type PortraitPassMode = "flip" | "tabletop";
export type SightlineMode = "full" | "balanced" | "off";

export interface ControlPrefs {
  touchMode: TouchMode;
  portraitPassMode: PortraitPassMode;
  confirmFire: boolean;
  sightline: SightlineMode;
  haptics: boolean;
  crowdSfx: boolean;
}

export const DEFAULT_PREFS: ControlPrefs = {
  touchMode: "pull",
  portraitPassMode: "flip",
  confirmFire: false,
  sightline: "balanced",
  haptics: true,
  crowdSfx: true,
};

export const DAILY_FREEZE_MAX = 1;
export const DAILY_FREEZE_RECHARGE_CLEARS = 3;

export interface DailyProgress {
  lastDate: string;
  streak: number;
  bestStreak: number;
  /** 1-day freeze grace charges (0..1); recharges after 3 consecutive daily clears. */
  freezeCharges?: number;
  freezeProgress?: number;
}

export interface StoryProgress {
  clearedChapters: string[];
  currentChapter: number;
}

export interface LuckyBoxProgress {
  date: string;
  openedToday: number;
  pending: number;
}

const KNOWN_MILESTONE_IDS = new Set(ROAD_MILESTONES.map((m) => m.id));

export interface SaveV2 {
  version: 2;
  owned: string[];
  equipped: string;
  reducedMotion: boolean;
  muted: boolean;
  wins: number;
  losses: number;
  streak: number;
  lossStreak: number;
  bestStreak: number;
  beatenBots: string[];
  p1Name: string;
  p2Name: string;
  prefs: ControlPrefs;
  /** Anti-AFK verified active match play-time in ms (server-authoritative in Milestone 2). */
  penPlayMs: Record<string, number>;
  /** Non-active bonus mastery credits in ms (Story first-clear, Lucky Box, duplicate trophy, road milestones). */
  penBonusMs: Record<string, number>;
  penArchetype: Record<string, PenArchetypeId>;
  story: StoryProgress;
  /** Permanent Trophy Road progress (0..COLOSSEUM_THRESHOLD; never resets across seasons). */
  trophies: number;
  bestTrophies: number;
  /** Seasonal Colosseum Rating earned above COLOSSEUM_THRESHOLD (soft-resets via multiplier every 28d). */
  colosseumRating: number;
  bestColosseumRating: number;
  claimedMilestones: string[];
  seasonId: string;
  luckyBoxes: LuckyBoxProgress;
  onlineQueuePref: QueueType;
  benchLegend: boolean;
  drillStars: Record<string, number>;
  daily: DailyProgress;
  gauntletBest: number;
  onboarded: boolean;
}

function detectOsReducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  } catch {
    return false;
  }
}

export function defaultSave(reducedMotion = detectOsReducedMotion()): SaveV2 {
  return {
    version: 2,
    owned: [...STARTER_PENS],
    equipped: "045",
    reducedMotion,
    muted: false,
    wins: 0,
    losses: 0,
    streak: 0,
    lossStreak: 0,
    bestStreak: 0,
    beatenBots: [],
    p1Name: "P1",
    p2Name: "P2",
    prefs: { ...DEFAULT_PREFS },
    penPlayMs: {},
    penBonusMs: {},
    penArchetype: {},
    story: { clearedChapters: [], currentChapter: 0 },
    trophies: 0,
    bestTrophies: 0,
    colosseumRating: 0,
    bestColosseumRating: 0,
    claimedMilestones: [],
    seasonId: seasonIdForDate(),
    luckyBoxes: { date: "", openedToday: 0, pending: 0 },
    onlineQueuePref: "common",
    benchLegend: false,
    drillStars: {},
    daily: { lastDate: "", streak: 0, bestStreak: 0, freezeCharges: DAILY_FREEZE_MAX, freezeProgress: 0 },
    gauntletBest: 0,
    onboarded: false,
  };
}

function nonNegInt(raw: unknown): number {
  if (typeof raw !== "number") return 0;
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 0;
}

function sanitizePrefs(raw: unknown): ControlPrefs {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...DEFAULT_PREFS };
  const r = raw as Record<string, unknown>;
  const touchMode: TouchMode = r.touchMode === "swipe" ? "swipe" : "pull";
  const portraitPassMode: PortraitPassMode = r.portraitPassMode === "tabletop" ? "tabletop" : "flip";
  const sightline: SightlineMode =
    r.sightline === "full" || r.sightline === "off" || r.sightline === "balanced"
      ? r.sightline
      : "balanced";
  return {
    touchMode,
    portraitPassMode,
    confirmFire: typeof r.confirmFire === "boolean" ? r.confirmFire : DEFAULT_PREFS.confirmFire,
    sightline,
    haptics: typeof r.haptics === "boolean" ? r.haptics : DEFAULT_PREFS.haptics,
    crowdSfx: typeof r.crowdSfx === "boolean" ? r.crowdSfx : DEFAULT_PREFS.crowdSfx,
  };
}

/**
 * Migrate a v1 or partial/legacy v2 payload into a validated v3 SaveV2 object.
 * Silently drops legacy `mods` keys and gently converts `penXp` into `penPlayMs` (capped at 30m).
 */
export function migrateV1(raw: unknown): SaveV2 {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return defaultSave();
  const p = raw as Record<string, unknown>;
  const ownedRaw = Array.isArray(p.owned) ? p.owned : [];
  const owned = [...new Set(ownedRaw.filter((id): id is string => typeof id === "string" && isValidPenId(id)))];
  const safeOwned = owned.length > 0 ? owned : [...STARTER_PENS];
  const eqRaw = typeof p.equipped === "string" && isValidPenId(p.equipped) ? p.equipped : "045";
  const equipped = safeOwned.includes(eqRaw) ? eqRaw : safeOwned[0]!;
  const beatenRaw = Array.isArray(p.beatenBots) ? p.beatenBots : [];
  const beatenBots = [
    ...new Set(beatenRaw.filter((id): id is string => typeof id === "string" && KNOWN_BOT_IDS.has(id))),
  ];
  const wins = nonNegInt(p.wins);
  const losses = nonNegInt(p.losses);
  const streak = nonNegInt(p.streak);
  const lossStreak = nonNegInt(p.lossStreak);
  const bestStreak = Math.max(streak, nonNegInt(p.bestStreak));

  const penPlayMs: Record<string, number> = {};
  if (p.penPlayMs && typeof p.penPlayMs === "object" && !Array.isArray(p.penPlayMs)) {
    for (const [id, ms] of Object.entries(p.penPlayMs as Record<string, unknown>)) {
      if (isValidPenId(id)) penPlayMs[id] = nonNegInt(ms);
    }
  }
  if (p.penXp && typeof p.penXp === "object" && !Array.isArray(p.penXp)) {
    for (const [id, xp] of Object.entries(p.penXp as Record<string, unknown>)) {
      if (!isValidPenId(id) || id in penPlayMs) continue;
      const converted = Math.min(LEGACY_XP_MS_CAP, nonNegInt(xp) * LEGACY_XP_TO_MS);
      if (converted > 0) penPlayMs[id] = converted;
    }
  }

  const penBonusMs: Record<string, number> = {};
  if (p.penBonusMs && typeof p.penBonusMs === "object" && !Array.isArray(p.penBonusMs)) {
    for (const [id, ms] of Object.entries(p.penBonusMs as Record<string, unknown>)) {
      if (isValidPenId(id)) penBonusMs[id] = nonNegInt(ms);
    }
  }

  const penArchetype: Record<string, PenArchetypeId> = {};
  if (p.penArchetype && typeof p.penArchetype === "object" && !Array.isArray(p.penArchetype)) {
    for (const [id, arch] of Object.entries(p.penArchetype as Record<string, unknown>)) {
      if (isValidPenId(id) && isValidArchetypeId(arch)) {
        penArchetype[id] = arch;
      }
    }
  }

  const storyRaw =
    p.story && typeof p.story === "object" && !Array.isArray(p.story)
      ? (p.story as Record<string, unknown>)
      : {};
  const clearedRaw = Array.isArray(storyRaw.clearedChapters) ? storyRaw.clearedChapters : [];
  const clearedChapters = [
    ...new Set(clearedRaw.filter((id): id is string => typeof id === "string" && KNOWN_CHAPTER_IDS.has(id))),
  ];
  const currentChapter = Math.min(STORY_CHAPTERS.length - 1, nonNegInt(storyRaw.currentChapter));
  const curSeason = seasonIdForDate();
  const rawSeason = typeof p.seasonId === "string" && p.seasonId.length > 0 ? p.seasonId.slice(0, 12) : curSeason;
  const rawTrophies = nonNegInt(p.trophies);
  const trophies = permanentRoadTrophies(rawTrophies);
  const hasExplicitColosseum =
    typeof p.colosseumRating === "number" && Number.isFinite(p.colosseumRating) && p.colosseumRating >= 0;
  const rawColosseum =
    hasExplicitColosseum && rawTrophies <= COLOSSEUM_THRESHOLD
      ? Math.floor(p.colosseumRating as number)
      : hasExplicitColosseum && (p.colosseumRating as number) > 0
        ? Math.floor(p.colosseumRating as number)
        : colosseumRatingFrom(rawTrophies);
  const colosseumRating =
    rawSeason !== curSeason ? softResetColosseumRating(rawColosseum) : rawColosseum;
  const bestTrophies = Math.max(trophies, Math.min(COLOSSEUM_THRESHOLD, nonNegInt(p.bestTrophies)));
  const bestColosseumRating = Math.max(
    colosseumRating,
    rawColosseum,
    nonNegInt(p.bestColosseumRating),
    colosseumRatingFrom(nonNegInt(p.bestTrophies)),
  );
  const claimedRaw = Array.isArray(p.claimedMilestones) ? p.claimedMilestones : [];
  const claimedMilestones = [
    ...new Set(claimedRaw.filter((id): id is string => typeof id === "string" && KNOWN_MILESTONE_IDS.has(id))),
  ];
  const lbRaw =
    p.luckyBoxes && typeof p.luckyBoxes === "object" && !Array.isArray(p.luckyBoxes)
      ? (p.luckyBoxes as Record<string, unknown>)
      : {};
  const luckyBoxes: LuckyBoxProgress = {
    date: typeof lbRaw.date === "string" ? lbRaw.date.slice(0, 10) : "",
    openedToday: Math.min(DAILY_LUCKY_BOX_CAP, nonNegInt(lbRaw.openedToday)),
    pending: Math.min(10, nonNegInt(lbRaw.pending)),
  };
  const onlineQueuePref: QueueType = p.onlineQueuePref === "ladder" ? "ladder" : "common";
  const benchLegend = typeof p.benchLegend === "boolean" ? p.benchLegend : clearedChapters.includes("ch5b");

  const drillStars: Record<string, number> = {};
  if (p.drillStars && typeof p.drillStars === "object" && !Array.isArray(p.drillStars)) {
    for (const [id, stars] of Object.entries(p.drillStars as Record<string, unknown>)) {
      if (!KNOWN_DRILL_IDS.has(id)) continue;
      const floored = typeof stars === "number" && Number.isFinite(stars) ? Math.floor(stars) : 0;
      if (floored >= 1) {
        drillStars[id] = Math.min(3, floored);
      }
    }
  }
  const dailyRaw =
    p.daily && typeof p.daily === "object" && !Array.isArray(p.daily)
      ? (p.daily as Record<string, unknown>)
      : {};
  const dStreak = nonNegInt(dailyRaw.streak);
  const dFreezeCharges =
    typeof dailyRaw.freezeCharges === "number" && Number.isFinite(dailyRaw.freezeCharges)
      ? Math.max(0, Math.min(DAILY_FREEZE_MAX, Math.floor(dailyRaw.freezeCharges)))
      : DAILY_FREEZE_MAX;
  const dFreezeProgress = Math.min(DAILY_FREEZE_RECHARGE_CLEARS - 1, nonNegInt(dailyRaw.freezeProgress));
  const daily: DailyProgress = {
    lastDate: typeof dailyRaw.lastDate === "string" ? dailyRaw.lastDate.slice(0, 10) : "",
    streak: dStreak,
    bestStreak: Math.max(dStreak, nonNegInt(dailyRaw.bestStreak)),
    freezeCharges: dFreezeCharges,
    freezeProgress: dFreezeProgress,
  };
  const gauntletBest = nonNegInt(p.gauntletBest);
  const hasExplicitReduced = "reducedMotion" in p && typeof p.reducedMotion === "boolean";
  const reducedMotion = hasExplicitReduced ? (p.reducedMotion as boolean) : detectOsReducedMotion();
  const returningV1 = p.version !== 2 && (wins + losses > 0 || beatenBots.length > 0 || "equipped" in p);
  const onboarded = typeof p.onboarded === "boolean" ? p.onboarded : returningV1;

  return {
    version: 2,
    owned: safeOwned,
    equipped,
    reducedMotion,
    muted: typeof p.muted === "boolean" ? p.muted : false,
    wins,
    losses,
    streak,
    lossStreak,
    bestStreak,
    beatenBots,
    p1Name: typeof p.p1Name === "string" ? cleanName(p.p1Name, "P1") : "P1",
    p2Name: typeof p.p2Name === "string" ? cleanName(p.p2Name, "P2") : "P2",
    prefs: sanitizePrefs(p.prefs),
    penPlayMs,
    penBonusMs,
    penArchetype,
    story: { clearedChapters, currentChapter },
    trophies,
    bestTrophies,
    colosseumRating,
    bestColosseumRating,
    claimedMilestones,
    seasonId: curSeason,
    luckyBoxes,
    onlineQueuePref,
    benchLegend,
    drillStars,
    daily,
    gauntletBest,
    onboarded,
  };
}

/** Roll Colosseum seasonal rating forward if the app stays open across a 28-day boundary. */
export function syncSeasonRollover(save: SaveV2, now = new Date()): boolean {
  const curSeason = seasonIdForDate(now);
  if (save.seasonId === curSeason) return false;
  save.colosseumRating = softResetColosseumRating(save.colosseumRating ?? 0);
  if (save.colosseumRating > (save.bestColosseumRating ?? 0)) {
    save.bestColosseumRating = save.colosseumRating;
  }
  save.seasonId = curSeason;
  saveState(save);
  return true;
}

export function loadSave(): SaveV2 {
  try {
    const rawV2 = localStorage.getItem(SAVE_KEY_V2);
    if (rawV2) return migrateV1(JSON.parse(rawV2) as unknown);
  } catch {
    /* ignore malformed v2 and try v1 migration */
  }
  try {
    const rawV1 = localStorage.getItem(SAVE_KEY_V1);
    if (rawV1) return migrateV1(JSON.parse(rawV1) as unknown);
  } catch {
    /* ignore malformed v1 */
  }
  return defaultSave();
}

export function saveState(save: SaveV2): void {
  try {
    localStorage.setItem(SAVE_KEY_V2, JSON.stringify(save));
  } catch {
    /* ignore storage quota / private mode failures */
  }
}

export function playMsForPen(save: SaveV2, id: string): number {
  return save.penPlayMs[id] ?? 0;
}

export function bonusMsForPen(save: SaveV2, id: string): number {
  return save.penBonusMs?.[id] ?? 0;
}

export function totalMasteryMsForPen(save: SaveV2, id: string): number {
  return playMsForPen(save, id) + bonusMsForPen(save, id);
}

export function levelForPen(save: SaveV2, id: string): PenLevel {
  return levelForPlayMs(totalMasteryMsForPen(save, id));
}

export function archetypeForPen(save: SaveV2, id: string): PenArchetypeId {
  const level = levelForPen(save, id);
  if (level < 4) return "neutral";
  const arch = save.penArchetype[id];
  return isValidArchetypeId(arch) ? arch : "neutral";
}

export function setPenArchetype(save: SaveV2, id: string, arch: PenArchetypeId): SaveV2 {
  if (!isValidPenId(id) || !isValidArchetypeId(arch)) return save;
  save.penArchetype[id] = arch;
  saveState(save);
  return save;
}

/** Add verified anti-AFK active match play-time (`penPlayMs`) only. */
export function addPenPlayMs(
  save: SaveV2,
  id: string,
  ms: number,
): { prevLevel: PenLevel; newLevel: PenLevel } {
  const prevTotal = totalMasteryMsForPen(save, id);
  const prevLevel = levelForPlayMs(prevTotal);
  if (!isValidPenId(id) || !Number.isFinite(ms) || ms <= 0) {
    return { prevLevel, newLevel: prevLevel };
  }
  const inc = Math.floor(ms);
  save.penPlayMs[id] = playMsForPen(save, id) + inc;
  saveState(save);
  return { prevLevel, newLevel: levelForPlayMs(prevTotal + inc) };
}

/** Add non-active bonus mastery credit (`penBonusMs`), distinct from verified active play hours. */
export function addPenBonusMs(
  save: SaveV2,
  id: string,
  ms: number,
): { prevLevel: PenLevel; newLevel: PenLevel } {
  const prevTotal = totalMasteryMsForPen(save, id);
  const prevLevel = levelForPlayMs(prevTotal);
  if (!isValidPenId(id) || !Number.isFinite(ms) || ms <= 0) {
    return { prevLevel, newLevel: prevLevel };
  }
  if (!save.penBonusMs) save.penBonusMs = {};
  const inc = Math.floor(ms);
  save.penBonusMs[id] = bonusMsForPen(save, id) + inc;
  saveState(save);
  return { prevLevel, newLevel: levelForPlayMs(prevTotal + inc) };
}

export function recordStoryClear(
  save: SaveV2,
  chapterId: string,
  penUsedId: string,
): {
  firstClear: boolean;
  unlockedPenId: string | null;
  creditAddedMs: number;
  prevLevel: PenLevel;
  newLevel: PenLevel;
  grantedLegend: boolean;
} {
  const chapter = storyChapterById(chapterId);
  const prevLevel = levelForPen(save, penUsedId);
  if (!chapter) {
    return { firstClear: false, unlockedPenId: null, creditAddedMs: 0, prevLevel, newLevel: prevLevel, grantedLegend: false };
  }
  const firstClear = !save.story.clearedChapters.includes(chapter.id);
  let unlockedPenId: string | null = null;
  let creditAddedMs = 0;
  let newLevel = prevLevel;
  let grantedLegend = false;

  if (firstClear) {
    save.story.clearedChapters.push(chapter.id);
    const idx = STORY_CHAPTERS.findIndex((c) => c.id === chapter.id);
    if (idx >= 0) {
      save.story.currentChapter = Math.min(STORY_CHAPTERS.length - 1, Math.max(save.story.currentChapter, idx + 1));
    }
    if (!save.owned.includes(chapter.rewardPenId)) {
      save.owned.push(chapter.rewardPenId);
      unlockedPenId = chapter.rewardPenId;
    }
    if (chapter.grantsLegend && !save.benchLegend) {
      save.benchLegend = true;
      grantedLegend = true;
    }
    creditAddedMs = STORY_FIRST_CLEAR_CREDIT_MS;
    const lvRes = addPenBonusMs(save, penUsedId, STORY_FIRST_CLEAR_CREDIT_MS);
    newLevel = lvRes.newLevel;
  }
  saveState(save);
  return { firstClear, unlockedPenId, creditAddedMs, prevLevel, newLevel, grantedLegend };
}

/**
 * Resolve Story Mode progression & trophies safely:
 * - Only first-time chapter clears grant one-time Bench Road trophies.
 * - Story replays (win or loss) and Story losses never alter Bench Road trophies.
 */
export function recordStoryMatchOutcome(
  save: SaveV2,
  chapterId: string,
  penUsedId: string,
  won: boolean,
  isoDate: string,
): {
  storyRes: ReturnType<typeof recordStoryClear> | null;
  trophyRes: ReturnType<typeof recordTrophyResult> | null;
  wasReplay: boolean;
} {
  const alreadyCleared = save.story.clearedChapters.includes(chapterId);
  if (!won) {
    return { storyRes: null, trophyRes: null, wasReplay: alreadyCleared };
  }
  const storyRes = recordStoryClear(save, chapterId, penUsedId);
  const trophyRes = storyRes.firstClear
    ? recordTrophyResult(save, true, penUsedId, isoDate)
    : null;
  return { storyRes, trophyRes, wasReplay: !storyRes.firstClear };
}

export function totalDrillStars(save: SaveV2): number {
  return Object.values(save.drillStars).reduce((acc, s) => acc + s, 0);
}

export function recordDrillStars(save: SaveV2, drillId: string, stars: 1 | 2 | 3): SaveV2 {
  if (!KNOWN_DRILL_IDS.has(drillId)) return save;
  const prev = save.drillStars[drillId] ?? 0;
  if (stars > prev) save.drillStars[drillId] = stars;
  if (totalDrillStars(save) >= 5 && !save.owned.includes("maxtip")) {
    save.owned.push("maxtip");
  }
  saveState(save);
  return save;
}

export function dailyStreakStatus(
  save: SaveV2,
  todayIso: string,
): { streak: number; graceActive: boolean; freezeCharges: number } {
  const freezeCharges =
    typeof save.daily.freezeCharges === "number" && Number.isFinite(save.daily.freezeCharges)
      ? Math.max(0, Math.min(DAILY_FREEZE_MAX, Math.floor(save.daily.freezeCharges)))
      : DAILY_FREEZE_MAX;
  if (!save.daily.lastDate || save.daily.streak <= 0) {
    return { streak: 0, graceActive: false, freezeCharges };
  }
  if (save.daily.lastDate === todayIso) {
    return { streak: save.daily.streak, graceActive: false, freezeCharges };
  }
  const prevMs = Date.parse(`${save.daily.lastDate}T00:00:00Z`);
  const curMs = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(prevMs) || !Number.isFinite(curMs)) {
    return { streak: 0, graceActive: false, freezeCharges };
  }
  const diff = curMs - prevMs;
  if (diff === 0 || diff === 86_400_000) {
    return { streak: save.daily.streak, graceActive: false, freezeCharges };
  }
  if (diff === 2 * 86_400_000 && freezeCharges >= 1) {
    return { streak: save.daily.streak, graceActive: true, freezeCharges };
  }
  return { streak: 0, graceActive: false, freezeCharges };
}

export function effectiveDailyStreak(save: SaveV2, todayIso: string): number {
  return dailyStreakStatus(save, todayIso).streak;
}

export function recordDailyClear(save: SaveV2, isoDate: string): SaveV2 {
  if (save.daily.lastDate === isoDate) return save;
  const prevMs = save.daily.lastDate ? Date.parse(`${save.daily.lastDate}T00:00:00Z`) : Number.NaN;
  const curMs = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isFinite(prevMs) && Number.isFinite(curMs) && curMs < prevMs) return save;
  let freezeCharges =
    typeof save.daily.freezeCharges === "number" && Number.isFinite(save.daily.freezeCharges)
      ? Math.max(0, Math.min(DAILY_FREEZE_MAX, Math.floor(save.daily.freezeCharges)))
      : DAILY_FREEZE_MAX;
  let freezeProgress = Math.max(0, Math.floor(save.daily.freezeProgress ?? 0));
  const diff = Number.isFinite(prevMs) && Number.isFinite(curMs) ? curMs - prevMs : Number.NaN;

  if (diff === 86_400_000) {
    save.daily.streak += 1;
    if (freezeCharges < DAILY_FREEZE_MAX) {
      freezeProgress += 1;
      if (freezeProgress >= DAILY_FREEZE_RECHARGE_CLEARS) {
        freezeCharges = DAILY_FREEZE_MAX;
        freezeProgress = 0;
      }
    }
  } else if (diff === 2 * 86_400_000 && freezeCharges >= 1 && save.daily.streak > 0) {
    // Forgiving 1-day freeze grace catch-up: consume 1 freeze and keep climbing.
    save.daily.streak += 1;
    freezeCharges -= 1;
    freezeProgress = 0;
  } else {
    // Full streak reset (1 missed day without freeze, 2+ missed days, or first clear): restore fresh grace charge.
    save.daily.streak = 1;
    freezeCharges = DAILY_FREEZE_MAX;
    freezeProgress = 0;
  }
  save.daily.freezeCharges = freezeCharges;
  save.daily.freezeProgress = freezeProgress;
  if (save.daily.streak > save.daily.bestStreak) save.daily.bestStreak = save.daily.streak;
  save.daily.lastDate = isoDate;
  saveState(save);
  return save;
}

export function recordGauntletWave(save: SaveV2, wave: number): SaveV2 {
  if (wave > save.gauntletBest) save.gauntletBest = wave;
  if (wave >= 3 && !save.owned.includes("sparkle")) {
    save.owned.push("sparkle");
  }
  saveState(save);
  return save;
}

export function awardDailyLuckyBox(save: SaveV2, isoDate: string): boolean {
  if (save.luckyBoxes.date !== isoDate) {
    save.luckyBoxes.date = isoDate;
    save.luckyBoxes.openedToday = 0;
  }
  if (save.luckyBoxes.openedToday + save.luckyBoxes.pending >= DAILY_LUCKY_BOX_CAP) {
    return false;
  }
  save.luckyBoxes.pending += 1;
  saveState(save);
  return true;
}

export function formatTrophyMilestones(unlockedMilestones: readonly string[]): string {
  if (unlockedMilestones.length === 0) return "";
  return `Milestone${unlockedMilestones.length > 1 ? "s" : ""}: ${unlockedMilestones.join(", ")}`;
}

/** Format permanent Trophy Road and seasonal Colosseum Rating deltas cleanly without "+0" noise. */
export function formatTrophyChange(
  prevTrophies: number,
  prevColosseumRating: number,
  nextTrophies: number,
  nextColosseumRating: number,
  lossShielded: boolean,
  gateHeld: boolean,
): string {
  const roadDelta = nextTrophies - prevTrophies;
  const crDelta = nextColosseumRating - prevColosseumRating;
  const fmt = (n: number, unit: string) => `${n > 0 ? "+" : ""}${n} ${unit}`;
  const parts: string[] = [];
  if (roadDelta !== 0) parts.push(fmt(roadDelta, "🏆"));
  if (crDelta !== 0) parts.push(fmt(crDelta, "CR"));
  if (parts.length === 0) {
    parts.push(prevTrophies >= COLOSSEUM_THRESHOLD ? "0 CR" : "0 🏆");
  }
  const tag = lossShielded ? " (Loss Shield <450)" : gateHeld ? " (Gate held)" : "";
  return `${parts.join(" · ")}${tag}`;
}

export function recordTrophyResult(
  save: SaveV2,
  won: boolean,
  penUsedId: string,
  isoDate: string,
): {
  delta: number;
  nextTrophies: number;
  colosseumRating: number;
  gateHeld: boolean;
  lossShielded: boolean;
  newArenaName: string | null;
  unlockedMilestones: string[];
  boxAwarded: boolean;
} {
  let delta = 0;
  let gateHeld = false;
  let lossShielded = false;
  let newArenaName: string | null = null;

  if (save.trophies >= COLOSSEUM_THRESHOLD) {
    // Permanent Trophy Road stays locked at 1000 🏆; seasonal Colosseum Rating moves independently.
    save.trophies = COLOSSEUM_THRESHOLD;
    const prevCr = save.colosseumRating ?? 0;
    const rawDelta = won ? 24 : -25;
    const nextCr = Math.max(0, prevCr + rawDelta);
    save.colosseumRating = nextCr;
    delta = nextCr - prevCr;
    gateHeld = !won && prevCr + rawDelta < 0;
  } else {
    const res = applyTrophyDelta(save.trophies, won);
    if (res.next > COLOSSEUM_THRESHOLD) {
      save.trophies = COLOSSEUM_THRESHOLD;
      save.colosseumRating = (save.colosseumRating ?? 0) + (res.next - COLOSSEUM_THRESHOLD);
    } else {
      save.trophies = res.next;
    }
    delta = res.delta;
    gateHeld = res.gateHeld;
    lossShielded = res.lossShielded;
    newArenaName = res.nextArena.tier > res.prevArena.tier ? res.nextArena.name : null;
  }

  if (save.trophies > save.bestTrophies) save.bestTrophies = save.trophies;
  if ((save.colosseumRating ?? 0) > (save.bestColosseumRating ?? 0)) {
    save.bestColosseumRating = save.colosseumRating;
  }

  const unlockedMilestones: string[] = [];
  for (const m of ROAD_MILESTONES) {
    if (save.trophies >= m.trophies && !save.claimedMilestones.includes(m.id)) {
      save.claimedMilestones.push(m.id);
      unlockedMilestones.push(m.label);
      if (m.rewardPenId && !save.owned.includes(m.rewardPenId)) {
        save.owned.push(m.rewardPenId);
      }
      if (m.creditMs) {
        addPenBonusMs(save, penUsedId, m.creditMs);
      }
      if (m.grantsLegend) {
        save.benchLegend = true;
      }
    }
  }
  const boxAwarded = won ? awardDailyLuckyBox(save, isoDate) : false;
  saveState(save);
  return {
    delta,
    nextTrophies: save.trophies,
    colosseumRating: save.colosseumRating ?? 0,
    gateHeld,
    lossShielded,
    newArenaName,
    unlockedMilestones,
    boxAwarded,
  };
}

export function claimLuckyBoxReward(
  save: SaveV2,
  penUsedId: string,
  reward: LuckyBoxReward,
  isoDate: string,
): { prevLevel: PenLevel; newLevel: PenLevel } {
  if (save.luckyBoxes.date !== isoDate) {
    save.luckyBoxes.date = isoDate;
    save.luckyBoxes.openedToday = 0;
  }
  if (save.luckyBoxes.pending > 0) {
    save.luckyBoxes.pending -= 1;
    save.luckyBoxes.openedToday = Math.min(DAILY_LUCKY_BOX_CAP, save.luckyBoxes.openedToday + 1);
  }
  if (reward.unlockedPenId && !save.owned.includes(reward.unlockedPenId)) {
    save.owned.push(reward.unlockedPenId);
  }
  const lv = addPenBonusMs(save, penUsedId, reward.creditMs);
  saveState(save);
  return lv;
}
