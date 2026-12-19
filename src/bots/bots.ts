import type { ShotCommand } from "../input/command.ts";
import type { Fighter } from "../match/match.ts";
import type { Mods } from "../pens/roster.ts";
import { EMPTY_MODS, penById } from "../pens/roster.ts";
import { clamp, degToRad, radToDeg, v, wrapDeg } from "../physics/vec2.ts";
import { rayToDeskDist } from "../physics/edge.ts";
import { contactPoint, G, type PenBody, type World } from "../physics/world.ts";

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

export function botShot(def: BotDef, me: PenBody, them: PenBody, world: World): ShotCommand {
  const grab = contactPoint(me, def.contactT);
  const dx = them.pos.x - grab.x;
  const dy = them.pos.y - grab.y;
  const dist = Math.hypot(dx, dy);
  const baseDeg = radToDeg(Math.atan2(dy, dx));
  // Aim offset creates slight angular flavor without breaking along vertical/diagonal angles.
  const aimDeg = wrapDeg(baseDeg + def.aimOffset * 0.6 + (Math.random() - 0.5) * def.scatter);
  let power = def.power;
  if (def.id !== "golu") {
    const dir = v(Math.cos(degToRad(aimDeg)), Math.sin(degToRad(aimDeg)));
    const edgeDist = rayToDeskDist(me.pos, dir, world.desk);
    const desiredTravel = Math.min(edgeDist - 6, dist + 14);
    const vNeeded = Math.sqrt(Math.max(0, 2 * me.spec.friction * G * Math.max(8, desiredTravel)));
    const smartPower = vNeeded / me.spec.maxSpeed;
    // Blend personality power with distance-aware power so bots play competitive shots.
    power = clamp(def.power * 0.35 + smartPower * 0.65, 0.22, 0.95);
  }
  return {
    place: { x: me.pos.x, y: me.pos.y },
    yawDeg: wrapDeg(radToDeg(me.angle)),
    contactT: def.contactT,
    aimDeg,
    power,
  };
}
