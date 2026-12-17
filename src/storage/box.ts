import { EMPTY_MODS, type Mods } from "../pens/roster.ts";

const KEY = "last-bench-geometry-box-v1";

export interface BoxSave {
  owned: string[];
  equipped: string;
  mods: Record<string, Mods>;
  reducedMotion: boolean;
}

const FALLBACK: BoxSave = {
  owned: ["stick10", "hex", "045"],
  equipped: "045",
  mods: {},
  reducedMotion: false,
};

export function loadBox(): BoxSave {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...FALLBACK, owned: [...FALLBACK.owned], mods: {} };
    const parsed = JSON.parse(raw) as BoxSave;
    return {
      owned: parsed.owned?.length ? parsed.owned : [...FALLBACK.owned],
      equipped: parsed.equipped || "045",
      mods: parsed.mods ?? {},
      reducedMotion: Boolean(parsed.reducedMotion),
    };
  } catch {
    return { ...FALLBACK, owned: [...FALLBACK.owned], mods: {} };
  }
}

export function saveBox(box: BoxSave): void {
  localStorage.setItem(KEY, JSON.stringify(box));
}

export function modsFor(box: BoxSave, id: string): Mods {
  return box.mods[id] ?? { ...EMPTY_MODS };
}

export function winPen(box: BoxSave, id: string): BoxSave {
  if (!box.owned.includes(id)) box.owned.push(id);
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
