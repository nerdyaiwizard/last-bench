import { EMPTY_MODS, isValidPenId, type Mods } from "../pens/roster.ts";
import { cleanName } from "../ui/escape.ts";

export const SAVE_KEY_V1 = "last-bench-geometry-box-v1";
export const SAVE_KEY_V2 = "last-bench-geometry-box-v2";

const KNOWN_BOT_IDS = new Set(["golu", "pinky", "bunty", "monitor", "nephew"]);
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
