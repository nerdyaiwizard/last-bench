import { EMPTY_MODS, isValidPenId, type Mods } from "../pens/roster.ts";
import { cleanName } from "../ui/escape.ts";

export const SAVE_KEY_V1 = "last-bench-geometry-box-v1";
export const SAVE_KEY_V2 = "last-bench-geometry-box-v2";

const KNOWN_BOT_IDS = new Set(["golu", "pinky", "bunty", "monitor", "nephew"]);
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

export interface DailyProgress {
  lastDate: string;
  streak: number;
  bestStreak: number;
}

export interface SaveV2 {
  version: 2;
  owned: string[];
  equipped: string;
  mods: Record<string, Mods>;
  reducedMotion: boolean;
  muted: boolean;
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
  beatenBots: string[];
  p1Name: string;
  p2Name: string;
  prefs: ControlPrefs;
  penXp: Record<string, number>;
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
    mods: {},
    reducedMotion,
    muted: false,
    wins: 0,
    losses: 0,
    streak: 0,
    bestStreak: 0,
    beatenBots: [],
    p1Name: "P1",
    p2Name: "P2",
    prefs: { ...DEFAULT_PREFS },
    penXp: {},
    drillStars: {},
    daily: { lastDate: "", streak: 0, bestStreak: 0 },
    gauntletBest: 0,
    onboarded: false,
  };
}

function sanitizeMods(raw: unknown): Mods {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...EMPTY_MODS };
  const r = raw as Record<string, unknown>;
  const tapeNum = typeof r.tape === "number" ? r.tape : Number(r.tape);
  const tape = (Number.isFinite(tapeNum) ? Math.max(0, Math.min(3, Math.round(tapeNum))) : 0) as 0 | 1 | 2 | 3;
  return {
    tape,
    doubleCap: typeof r.doubleCap === "boolean" ? r.doubleCap : false,
    coin: typeof r.coin === "boolean" ? r.coin : false,
    rubber: typeof r.rubber === "boolean" ? r.rubber : false,
    extraRefill: typeof r.extraRefill === "boolean" ? r.extraRefill : false,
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

/** Migrate a v1 or partial v2 payload into a validated SaveV2 object. */
export function migrateV1(raw: unknown): SaveV2 {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return defaultSave();
  const p = raw as Record<string, unknown>;
  const ownedRaw = Array.isArray(p.owned) ? p.owned : [];
  const owned = [...new Set(ownedRaw.filter((id): id is string => typeof id === "string" && isValidPenId(id)))];
  const safeOwned = owned.length > 0 ? owned : [...STARTER_PENS];
  const eqRaw = typeof p.equipped === "string" && isValidPenId(p.equipped) ? p.equipped : "045";
  const equipped = safeOwned.includes(eqRaw) ? eqRaw : safeOwned[0]!;
  const mods: Record<string, Mods> = {};
  if (p.mods && typeof p.mods === "object" && !Array.isArray(p.mods)) {
    for (const [id, m] of Object.entries(p.mods as Record<string, unknown>)) {
      if (isValidPenId(id)) mods[id] = sanitizeMods(m);
    }
  }
  const beatenRaw = Array.isArray(p.beatenBots) ? p.beatenBots : [];
  const beatenBots = [
    ...new Set(beatenRaw.filter((id): id is string => typeof id === "string" && KNOWN_BOT_IDS.has(id))),
  ];
  const wins = nonNegInt(p.wins);
  const losses = nonNegInt(p.losses);
  const streak = nonNegInt(p.streak);
  const bestStreak = Math.max(streak, nonNegInt(p.bestStreak));
  const penXp: Record<string, number> = {};
  if (p.penXp && typeof p.penXp === "object" && !Array.isArray(p.penXp)) {
    for (const [id, xp] of Object.entries(p.penXp as Record<string, unknown>)) {
      if (isValidPenId(id)) penXp[id] = nonNegInt(xp);
    }
  }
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
  const dailyRaw = p.daily && typeof p.daily === "object" && !Array.isArray(p.daily)
    ? (p.daily as Record<string, unknown>)
    : {};
  const dStreak = nonNegInt(dailyRaw.streak);
  const daily: DailyProgress = {
    lastDate: typeof dailyRaw.lastDate === "string" ? dailyRaw.lastDate.slice(0, 10) : "",
    streak: dStreak,
    bestStreak: Math.max(dStreak, nonNegInt(dailyRaw.bestStreak)),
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
    mods,
    reducedMotion,
    muted: typeof p.muted === "boolean" ? p.muted : false,
    wins,
    losses,
    streak,
    bestStreak,
    beatenBots,
    p1Name: typeof p.p1Name === "string" ? cleanName(p.p1Name, "P1") : "P1",
    p2Name: typeof p.p2Name === "string" ? cleanName(p.p2Name, "P2") : "P2",
    prefs: sanitizePrefs(p.prefs),
    penXp,
    drillStars,
    daily,
    gauntletBest,
    onboarded,
  };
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

export function modsForSave(save: SaveV2, id: string): Mods {
  const m = save.mods[id];
  return m ? { ...m } : { ...EMPTY_MODS };
}

export function addPenXp(save: SaveV2, id: string, amount: number): SaveV2 {
  if (!isValidPenId(id) || !Number.isFinite(amount) || amount <= 0) return save;
  save.penXp[id] = (save.penXp[id] ?? 0) + Math.floor(amount);
  saveState(save);
  return save;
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

export function effectiveDailyStreak(save: SaveV2, todayIso: string): number {
  if (!save.daily.lastDate || save.daily.streak <= 0) return 0;
  if (save.daily.lastDate === todayIso) return save.daily.streak;
  const prevMs = Date.parse(`${save.daily.lastDate}T00:00:00Z`);
  const curMs = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(prevMs) || !Number.isFinite(curMs)) return 0;
  const diff = curMs - prevMs;
  return diff === 0 || diff === 86_400_000 ? save.daily.streak : 0;
}

export function recordDailyClear(save: SaveV2, isoDate: string): SaveV2 {
  if (save.daily.lastDate === isoDate) return save;
  const prevMs = save.daily.lastDate ? Date.parse(`${save.daily.lastDate}T00:00:00Z`) : Number.NaN;
  const curMs = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isFinite(prevMs) && Number.isFinite(curMs) && curMs < prevMs) return save;
  const isConsecutive = Number.isFinite(prevMs) && Number.isFinite(curMs) && curMs - prevMs === 86_400_000;
  save.daily.streak = isConsecutive ? save.daily.streak + 1 : 1;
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
