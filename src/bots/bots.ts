import type { ShotCommand } from "../input/command.ts";
import type { Fighter } from "../match/match.ts";
import type { Mods } from "../pens/roster.ts";
import { EMPTY_MODS, penById } from "../pens/roster.ts";
import { radToDeg, wrapDeg } from "../physics/vec2.ts";
import { contactPoint, type PenBody, type World } from "../physics/world.ts";

export interface BotDef {
  id: string;
  name: string;
  blurb: string;
  penId: string;
  mods: Mods;
  power: number;
  contactT: number;
  scatter: number;
  aimOffset: number;
}

export const BOTS: BotDef[] = [
  {
    id: "golu",
    name: "Golu",
    blurb: "Full power. Every time. The teak has heard him coming.",
    penId: "stick10",
    mods: EMPTY_MODS,
    power: 0.92,
    contactT: 0.5,
    scatter: 8,
    aimOffset: 0,
  },
  {
    id: "pinky",
    name: "Pinky",
    blurb: "Tiny precise dinks. She plays the lip, not the hit.",
    penId: "gel",
    mods: EMPTY_MODS,
    power: 0.32,
    contactT: 0.18,
    scatter: 1.2,
    aimOffset: 6,
  },
  {
    id: "bunty",
    name: "Bunty",
    blurb: "Tape monster. Inspect him. He will not care.",
    penId: "045",
    mods: { tape: 3, doubleCap: true, coin: false, rubber: false, extraRefill: false },
    power: 0.7,
    contactT: 0.82,
    scatter: 5,
    aimOffset: 0,
  },
  {
    id: "monitor",
    name: "Monitor",
    blurb: "Plays legal. Reports a coin. Aims like homework.",
    penId: "gripper",
    mods: EMPTY_MODS,
    power: 0.48,
    contactT: 0.5,
    scatter: 2,
    aimOffset: 0,
  },
  {
    id: "nephew",
    name: "Sir's Nephew",
    blurb: "Steel clone. The no-metal rule is mysteriously off.",
    penId: "metal",
    mods: EMPTY_MODS,
    power: 0.58,
    contactT: 0.62,
    scatter: 4,
    aimOffset: -3,
  },
];

export function botFighter(def: BotDef): Fighter {
  return {
    spec: penById(def.penId),
    mods: def.mods,
    name: def.name,
    human: false,
    botId: def.id,
  };
}

export function botShot(def: BotDef, me: PenBody, them: PenBody, _world: World): ShotCommand {
  const grab = contactPoint(me, def.contactT);
  const tx = them.pos.x + def.aimOffset;
  const ty = them.pos.y;
  const aim = wrapDeg(radToDeg(Math.atan2(ty - grab.y, tx - grab.x)) + (Math.random() - 0.5) * def.scatter);
  return {
    place: { x: me.pos.x, y: me.pos.y },
    yawDeg: wrapDeg(radToDeg(me.angle)),
    contactT: def.contactT,
    aimDeg: aim,
    power: def.power,
  };
}
