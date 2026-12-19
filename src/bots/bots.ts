import type { ShotCommand } from "../input/command.ts";
import type { Fighter } from "../match/match.ts";
import type { Mods } from "../pens/roster.ts";
import { EMPTY_MODS, penById } from "../pens/roster.ts";
import { clamp, degToRad, radToDeg, v, wrapDeg } from "../physics/vec2.ts";
import { rayToDeskDist } from "../physics/edge.ts";
import { clampToHalf, contactPoint, G, type PenBody, type World } from "../physics/world.ts";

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

/** Returns the next unbeaten rival along the Last Bench ladder, or null when cleared. */
export function nextRival(beatenBots: string[]): BotDef | null {
  return BOTS.find((b) => !beatenBots.includes(b.id)) ?? null;
}

export function botShot(def: BotDef, me: PenBody, them: PenBody, world: World): ShotCommand {
  // Personality-driven tactical placement inside the bot's legal half.
  let place = { x: me.pos.x, y: me.pos.y };
  const margin = me.spec.length * 0.35;
  if (def.id === "monitor") {
    // Monitor cautiously pulls back toward the safest vertical center away from the back lip.
    const safeX = Math.min(world.desk.w * 0.72, Math.max(world.desk.w * 0.62, me.pos.x - 6));
    const safeY = me.pos.y + (world.desk.d * 0.5 - me.pos.y) * 0.45;
    place = clampToHalf(v(safeX, safeY), me.id, world.desk, margin);
  } else if (def.id === "nephew") {
    // Sir's Nephew steps closer to the midline to bully with Steel Clone mass.
    const bullyX = Math.max(world.desk.w * 0.58, me.pos.x - 5);
    const bullyY = me.pos.y + (them.pos.y - me.pos.y) * 0.35;
    place = clampToHalf(v(bullyX, bullyY), me.id, world.desk, margin);
  } else if (def.id === "pinky") {
    // Pinky slightly aligns horizontally for delicate lip-dink angles.
    const yShift = clamp((them.pos.y - me.pos.y) * 0.2, -3.5, 3.5);
    place = clampToHalf(v(me.pos.x, me.pos.y + yShift), me.id, world.desk, margin);
  } else if (def.id === "bunty") {
    // Bunty shifts slightly off-axis with his taped-up barrel.
    const yOff = me.pos.y > world.desk.d * 0.5 ? -2.2 : 2.2;
    place = clampToHalf(v(Math.max(world.desk.w * 0.6, me.pos.x - 2), me.pos.y + yOff), me.id, world.desk, margin);
  }

  const shiftedMe: PenBody = { ...me, pos: place };
  const grab = contactPoint(shiftedMe, def.contactT);
  const dx = them.pos.x - grab.x;
  const dy = them.pos.y - grab.y;
  const dist = Math.hypot(dx, dy);
  const baseDeg = radToDeg(Math.atan2(dy, dx));
  // Aim offset creates slight angular flavor without breaking along vertical/diagonal angles.
  const aimDeg = wrapDeg(baseDeg + def.aimOffset * 0.6 + (Math.random() - 0.5) * def.scatter);
  let power = def.power;
  if (def.id !== "golu") {
    const dir = v(Math.cos(degToRad(aimDeg)), Math.sin(degToRad(aimDeg)));
    const edgeDist = rayToDeskDist(place, dir, world.desk);
    const desiredTravel = Math.min(edgeDist - 6, dist + 14);
    const vNeeded = Math.sqrt(Math.max(0, 2 * me.spec.friction * G * Math.max(8, desiredTravel)));
    const smartPower = vNeeded / me.spec.maxSpeed;
    // Blend personality power with distance-aware power so bots play competitive shots.
    power = clamp(def.power * 0.35 + smartPower * 0.65, 0.22, 0.95);
  }
  return {
    place,
    yawDeg: wrapDeg(radToDeg(me.angle)),
    contactT: def.contactT,
    aimDeg,
    power,
  };
}
