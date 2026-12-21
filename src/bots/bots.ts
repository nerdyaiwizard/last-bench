import type { ArenaId } from "../desks/arenas.ts";
import type { ShotCommand } from "../input/command.ts";
import type { Fighter } from "../match/match.ts";
import { DEFAULT_RULES, type HouseRules } from "../match/rules.ts";
import { penById, type PenArchetypeId, type PenLevel } from "../pens/roster.ts";
import { rayToDeskDist } from "../physics/edge.ts";
import { simulatePreview } from "../physics/preview.ts";
import { clamp, degToRad, radToDeg, v, wrapDeg } from "../physics/vec2.ts";
import { clampToHalf, contactPoint, G, type PenBody, type World } from "../physics/world.ts";

export const BOT_TELEGRAPH_SEC = 0.65;

export interface BotDef {
  id: string;
  name: string;
  blurb: string;
  penId: string;
  arenaId: ArenaId;
  level: PenLevel;
  archetype: PenArchetypeId;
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
    arenaId: "teak",
    level: 1,
    archetype: "neutral",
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
    arenaId: "library",
    level: 2,
    archetype: "neutral",
    power: 0.32,
    contactT: 0.18,
    scatter: 1.2,
    aimOffset: 6,
  },
  {
    id: "bunty",
    name: "Bunty",
    blurb: "Stock Trimax tank. Banks off the steel scale without blinking.",
    penId: "trimax",
    arenaId: "exam",
    level: 2,
    archetype: "neutral",
    power: 0.7,
    contactT: 0.82,
    scatter: 5,
    aimOffset: 0,
  },
  {
    id: "monitor",
    name: "Monitor",
    blurb: "Plays by the book. Calls out steel pens. Aims like homework.",
    penId: "gripper",
    arenaId: "lab",
    level: 3,
    archetype: "neutral",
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
    arenaId: "monsoon",
    level: 3,
    archetype: "neutral",
    power: 0.58,
    contactT: 0.62,
    scatter: 4,
    aimOffset: -3,
  },
  {
    id: "aarav",
    name: "Head Boy Aarav",
    blurb: "Brass-nib Hero Fountain anchored for the Monsoon finale.",
    penId: "hero",
    arenaId: "monsoon",
    level: 4,
    archetype: "anchor",
    power: 0.64,
    contactT: 0.56,
    scatter: 1.8,
    aimOffset: 0,
  },
];

export const LADDER_BOT_IDS = ["golu", "pinky", "bunty", "monitor", "nephew", "aarav"] as const;

export function botFighter(def: BotDef, overrideLevel?: PenLevel, overrideArch?: PenArchetypeId): Fighter {
  return {
    spec: penById(def.penId),
    level: overrideLevel ?? def.level,
    archetype: overrideArch ?? def.archetype,
    name: def.name,
    human: false,
    botId: def.id,
  };
}

/** Returns the next unbeaten rival along the Last Bench ladder, or null when cleared. */
export function nextRival(beatenBots: string[]): BotDef | null {
  return BOTS.find((b) => !beatenBots.includes(b.id)) ?? null;
}

export function botShot(
  def: BotDef,
  me: PenBody,
  them: PenBody,
  world: World,
  rules: HouseRules = DEFAULT_RULES,
  rng: () => number = Math.random,
  opening = false,
): ShotCommand {
  let place = { x: me.pos.x, y: me.pos.y };
  const margin = me.spec.length * 0.35;
  if (def.id === "monitor") {
    const safeX = Math.min(world.desk.w * 0.72, Math.max(world.desk.w * 0.62, me.pos.x - 6));
    const safeY = me.pos.y + (world.desk.d * 0.5 - me.pos.y) * 0.45;
    place = clampToHalf(v(safeX, safeY), me.id, world.desk, margin);
  } else if (def.id === "nephew" || def.id === "aarav") {
    const bullyX = Math.max(world.desk.w * 0.58, me.pos.x - 5);
    const bullyY = me.pos.y + (them.pos.y - me.pos.y) * 0.35;
    place = clampToHalf(v(bullyX, bullyY), me.id, world.desk, margin);
  } else if (def.id === "pinky") {
    const yShift = clamp((them.pos.y - me.pos.y) * 0.2, -3.5, 3.5);
    place = clampToHalf(v(me.pos.x, me.pos.y + yShift), me.id, world.desk, margin);
  } else if (def.id === "bunty") {
    const yOff = me.pos.y > world.desk.d * 0.5 ? -2.2 : 2.2;
    place = clampToHalf(v(Math.max(world.desk.w * 0.6, me.pos.x - 2), me.pos.y + yOff), me.id, world.desk, margin);
  }

  const shiftedMe: PenBody = { ...me, pos: place };
  const grab = contactPoint(shiftedMe, def.contactT);
  const dx = them.pos.x - grab.x;
  const dy = them.pos.y - grab.y;
  const dist = Math.hypot(dx, dy);
  const baseDeg = radToDeg(Math.atan2(dy, dx));
  const aimDeg = wrapDeg(baseDeg + def.aimOffset * 0.6 + (rng() - 0.5) * def.scatter);

  if (def.id === "golu") {
    return {
      place,
      yawDeg: wrapDeg(radToDeg(me.angle)),
      contactT: def.contactT,
      aimDeg,
      power: def.power,
    };
  }

  const dir = v(Math.cos(degToRad(aimDeg)), Math.sin(degToRad(aimDeg)));
  const edgeDist = rayToDeskDist(place, dir, world.desk);
  const desiredTravel = Math.min(edgeDist - 6, dist + 14);
  const vNeeded = Math.sqrt(Math.max(0, 2 * me.spec.friction * G * Math.max(8, desiredTravel)));
  const smartPower = vNeeded / me.spec.maxSpeed;
  const basePower = clamp(def.power * 0.35 + smartPower * 0.65, 0.22, 0.95);
  const yawDeg = wrapDeg(radToDeg(me.angle));

  const powerOpts = [basePower, basePower * 0.78, Math.min(0.92, basePower * 1.12), 0.28];
  const angleOffsets = world.obstacles.length > 0 ? [0, -14, 14, -26, 26] : [0];
  let bestCmd: ShotCommand = { place, yawDeg, contactT: def.contactT, aimDeg, power: basePower };
  let bestScore = -Infinity;

  for (const angOff of angleOffsets) {
    const candAim = wrapDeg(aimDeg + angOff);
    for (const candP of powerOpts) {
      const cmd: ShotCommand = {
        place,
        yawDeg,
        contactT: def.contactT,
        aimDeg: candAim,
        power: clamp(candP, 0.18, 0.95),
      };
      const prev = simulatePreview(world, me.id, cmd, opening, rules, 96);
      const hitEnemy = prev.opponentPath.length > 1;
      let score = 0;
      if (hitEnemy) score += 28;
      if (prev.opponentOut) score += 65;
      if (prev.selfOut) score -= 95;
      score -= Math.abs(angOff) * 0.35;
      score -= Math.abs(cmd.power - basePower) * 12;
      if (score > bestScore) {
        bestScore = score;
        bestCmd = cmd;
      }
    }
  }

  return bestCmd;
}
