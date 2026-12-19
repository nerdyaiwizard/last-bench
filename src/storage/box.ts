import { EMPTY_MODS, isValidPenId, type Mods } from "../pens/roster.ts";
import { cleanName } from "../ui/escape.ts";

const KEY = "last-bench-geometry-box-v1";
const KNOWN_BOT_IDS = new Set(["golu", "pinky", "bunty", "monitor", "nephew"]);

export interface BoxSave {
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
}

const STARTER_PENS = ["stick10", "hex", "045"];

function defaultBox(): BoxSave {
  return {
    owned: [...STARTER_PENS],
    equipped: "045",
    mods: {},
    reducedMotion: false,
    muted: false,
    wins: 0,
    losses: 0,
    streak: 0,
    bestStreak: 0,
    beatenBots: [],
    p1Name: "P1",
    p2Name: "P2",
  };
}

function sanitizeMods(raw: unknown): Mods {
  if (!raw || typeof raw !== "object") return { ...EMPTY_MODS };
  const r = raw as Record<string, unknown>;
  const tapeNum = Number(r.tape);
  const tape = (Number.isFinite(tapeNum) ? Math.max(0, Math.min(3, Math.round(tapeNum))) : 0) as 0 | 1 | 2 | 3;
  return {
    tape,
    doubleCap: Boolean(r.doubleCap),
    coin: Boolean(r.coin),
    rubber: Boolean(r.rubber),
    extraRefill: Boolean(r.extraRefill),
  };
}

function nonNegInt(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

export function loadBox(): BoxSave {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultBox();
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return defaultBox();
    const p = parsed as Record<string, unknown>;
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
      ...new Set(
        beatenRaw.filter((id): id is string => typeof id === "string" && KNOWN_BOT_IDS.has(id)),
      ),
    ];
    const wins = nonNegInt(p.wins);
    const losses = nonNegInt(p.losses);
    const streak = nonNegInt(p.streak);
    const bestStreak = Math.max(streak, nonNegInt(p.bestStreak));
    return {
      owned: safeOwned,
      equipped,
      mods,
      reducedMotion: Boolean(p.reducedMotion),
      muted: Boolean(p.muted),
      wins,
      losses,
      streak,
      bestStreak,
      beatenBots,
      p1Name: typeof p.p1Name === "string" ? cleanName(p.p1Name, "P1") : "P1",
      p2Name: typeof p.p2Name === "string" ? cleanName(p.p2Name, "P2") : "P2",
    };
  } catch {
    return defaultBox();
  }
}

export function saveBox(box: BoxSave): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(box));
  } catch {
    /* ignore storage quota / private mode failures */
  }
}

export function modsFor(box: BoxSave, id: string): Mods {
  const m = box.mods[id];
  return m ? { ...m } : { ...EMPTY_MODS };
}

export function winPen(box: BoxSave, id: string): BoxSave {
  if (isValidPenId(id) && !box.owned.includes(id)) box.owned.push(id);
  saveBox(box);
  return box;
}

export function losePen(box: BoxSave, id: string): BoxSave {
  if (box.owned.length <= 1) return box;
  box.owned = box.owned.filter((x) => x !== id);
  if (box.equipped === id) box.equipped = box.owned[0]!;
  saveBox(box);
  return box;
}

export function recordMatchResult(box: BoxSave, won: boolean, botId?: string): BoxSave {
  if (won) {
    box.wins += 1;
    box.streak += 1;
    if (box.streak > box.bestStreak) box.bestStreak = box.streak;
    if (botId && KNOWN_BOT_IDS.has(botId) && !box.beatenBots.includes(botId)) {
      box.beatenBots.push(botId);
    }
  } else {
    box.losses += 1;
    box.streak = 0;
  }
  saveBox(box);
  return box;
}
