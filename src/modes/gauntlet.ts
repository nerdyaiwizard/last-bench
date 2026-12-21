import { BOTS, type BotDef } from "../bots/bots.ts";
import { ARENAS, type ArenaId } from "../desks/arenas.ts";
import type { PenSpec } from "../pens/roster.ts";

export type GauntletPerkId =
  | "wax_finish"
  | "tungsten_core"
  | "spring_bumper"
  | "graphite_coat"
  | "sharp_edge"
  | "low_profile";

export interface GauntletPerk {
  id: GauntletPerkId;
  name: string;
  desc: string;
  apply: (spec: PenSpec) => PenSpec;
}

export const GAUNTLET_PERKS: GauntletPerk[] = [
  {
    id: "wax_finish",
    name: "Wax Finish",
    desc: "-10% desk friction for longer clean glides",
    apply: (spec) => ({
      ...spec,
      friction: Math.max(0.08, spec.friction * 0.9),
    }),
  },
  {
    id: "tungsten_core",
    name: "Tungsten Core",
    desc: "+8% mass for stronger knockback momentum",
    apply: (spec) => ({
      ...spec,
      mass: spec.mass * 1.08,
    }),
  },
  {
    id: "spring_bumper",
    name: "Spring Bumper",
    desc: "+10% bounce restitution on hard collisions",
    apply: (spec) => ({
      ...spec,
      restitution: Math.min(0.62, spec.restitution * 1.1),
    }),
  },
  {
    id: "graphite_coat",
    name: "Graphite Coat",
    desc: "+10% lateral roll grip for lip control",
    apply: (spec) => ({
      ...spec,
      rollGrip: spec.rollGrip * 1.1,
    }),
  },
  {
    id: "sharp_edge",
    name: "Sharp Edge",
    desc: "+8% barrel length for extra whip lever arm",
    apply: (spec) => ({
      ...spec,
      length: Math.min(19.5, spec.length * 1.08),
    }),
  },
  {
    id: "low_profile",
    name: "Low Profile",
    desc: "-8% drag & +4% launch speed",
    apply: (spec) => ({
      ...spec,
      friction: Math.max(0.08, spec.friction * 0.92),
      maxSpeed: spec.maxSpeed * 1.04,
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

export function draftPerks(rng: () => number): GauntletPerk[] {
  const pool = [...GAUNTLET_PERKS];
  const picked: GauntletPerk[] = [];
  while (picked.length < 3 && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool.splice(idx, 1)[0]!);
  }
  return picked;
}
