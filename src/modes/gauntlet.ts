import { BOTS, type BotDef } from "../bots/bots.ts";
import { ARENAS, type ArenaId } from "../desks/arenas.ts";
import type { Mods, PenSpec } from "../pens/roster.ts";

export type GauntletPerkId =
  | "tape_up"
  | "wax_polish"
  | "lead_clip"
  | "rubber_grip"
  | "double_cap"
  | "extra_refill";

export interface GauntletPerk {
  id: GauntletPerkId;
  name: string;
  desc: string;
  apply: (spec: PenSpec, mods: Mods) => { spec: PenSpec; mods: Mods };
}

export const GAUNTLET_PERKS: GauntletPerk[] = [
  {
    id: "tape_up",
    name: "+1 Tape Layer",
    desc: "+1.35g mass & grip for heavier shoves",
    apply: (spec, mods) => ({
      spec: { ...spec },
      mods: { ...mods, tape: Math.min(3, mods.tape + 1) as 0 | 1 | 2 | 3 },
    }),
  },
  {
    id: "wax_polish",
    name: "Wax Polish",
    desc: "-20% desk friction for long-range snipes",
    apply: (spec, mods) => ({
      spec: { ...spec, friction: Math.max(0.08, spec.friction * 0.8), maxSpeed: spec.maxSpeed + 12 },
      mods: { ...mods },
    }),
  },
  {
    id: "lead_clip",
    name: "Lead Clip",
    desc: "+15% pen mass with zero speed penalty",
    apply: (spec, mods) => ({
      spec: { ...spec, mass: spec.mass * 1.15 },
      mods: { ...mods },
    }),
  },
  {
    id: "rubber_grip",
    name: "Rubber Band Armor",
    desc: "Adds rubber band grip & roll stability",
    apply: (spec, mods) => ({
      spec: { ...spec, rollGrip: spec.rollGrip * 1.15 },
      mods: { ...mods, rubber: true },
    }),
  },
  {
    id: "double_cap",
    name: "Double Cap",
    desc: "+1.5g weight & wider striking reach",
    apply: (spec, mods) => ({
      spec: { ...spec },
      mods: { ...mods, doubleCap: true },
    }),
  },
  {
    id: "extra_refill",
    name: "Extra Refill",
    desc: "Legal internal ballast (+0.9g)",
    apply: (spec, mods) => ({
      spec: { ...spec },
      mods: { ...mods, extraRefill: true },
    }),
  },
];

export function gauntletWaveSetup(
  wave: number,
  rng: () => number,
): { arenaId: ArenaId; bot: BotDef; rivalScale: number } {
  const baseBot = BOTS[(wave - 1 + Math.floor(rng() * BOTS.length)) % BOTS.length]!;
  const arena = ARENAS[(wave - 1) % ARENAS.length]!;
  const rivalScale = 1 + Math.min(0.45, (wave - 1) * 0.06);
  const bot: BotDef = {
    ...baseBot,
    name: `Wave ${wave} · ${baseBot.name}`,
    scatter: Math.max(0.8, baseBot.scatter * Math.pow(0.88, wave - 1)),
    arenaId: arena.id,
  };
  return { arenaId: arena.id, bot, rivalScale };
}

export function draftPerks(rng: () => number, currentMods?: Mods): GauntletPerk[] {
  const pool = GAUNTLET_PERKS.filter((perk) => {
    if (!currentMods) return true;
    if (perk.id === "tape_up" && currentMods.tape >= 3) return false;
    if (perk.id === "double_cap" && currentMods.doubleCap) return false;
    if (perk.id === "rubber_grip" && currentMods.rubber) return false;
    if (perk.id === "extra_refill" && currentMods.extraRefill) return false;
    return true;
  });
  const picked: GauntletPerk[] = [];
  while (picked.length < 3 && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool.splice(idx, 1)[0]!);
  }
  return picked;
}
