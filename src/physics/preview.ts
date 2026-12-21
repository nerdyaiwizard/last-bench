import type { ShotCommand } from "../input/command.ts";
import type { HouseRules } from "../match/rules.ts";
import { copy, type Vec2 } from "./vec2.ts";
import {
  applyLaunchAbilities,
  applyShot,
  stepWorld,
  worldSettled,
  type PenBody,
  type World,
} from "./world.ts";

export interface PreviewResult {
  attackerPath: Vec2[];
  attackerPostPath: Vec2[];
  opponentPath: Vec2[];
  hitAt: Vec2 | null;
  opponentOut: boolean;
  selfOut: boolean;
  snapped: boolean;
}

function cloneBody(p: PenBody): PenBody {
  return {
    ...p,
    spec: { ...p.spec },
    pos: copy(p.pos),
    vel: copy(p.vel),
  };
}

/** Run a fast headless deterministic mini-sim to compute true shot path and post-impact deflections. */
export function simulatePreview(
  world: World,
  actorId: 0 | 1,
  cmd: ShotCommand,
  opening: boolean,
  rules: HouseRules,
  maxSteps?: number,
): PreviewResult;
export function simulatePreview(
  world: World,
  cmd: ShotCommand,
  opening: boolean,
  rules: HouseRules,
  maxSteps?: number,
): PreviewResult;
export function simulatePreview(
  world: World,
  actorOrCmd: 0 | 1 | ShotCommand,
  cmdOrOpening: ShotCommand | boolean,
  openingOrRules: boolean | HouseRules,
  rulesOrSteps?: HouseRules | number,
  maybeMaxSteps?: number,
): PreviewResult {
  let actorId: 0 | 1;
  let cmd: ShotCommand;
  let opening: boolean;
  let rules: HouseRules;
  let maxSteps: number;

  if (typeof actorOrCmd === "number") {
    actorId = actorOrCmd;
    cmd = cmdOrOpening as ShotCommand;
    opening = openingOrRules as boolean;
    rules = rulesOrSteps as HouseRules;
    maxSteps = maybeMaxSteps ?? 220;
  } else {
    actorId = 0;
    cmd = actorOrCmd;
    opening = cmdOrOpening as boolean;
    rules = openingOrRules as HouseRules;
    maxSteps = (rulesOrSteps as number | undefined) ?? 220;
  }

  const sim: World = {
    arenaId: world.arenaId,
    desk: world.desk,
    baseFriction: world.baseFriction,
    obstacles: world.obstacles,
    zones: world.zones,
    dynamicZones: world.dynamicZones.map((z) => ({ ...z })),
    zoneSeq: world.zoneSeq,
    pens: [cloneBody(world.pens[0]), cloneBody(world.pens[1])],
    stains: [],
    shards: [],
    sparks: [],
    rings: [],
  };

  const actor = sim.pens[actorId];
  const them = sim.pens[actorId === 0 ? 1 : 0];
  applyShot(actor, cmd, opening, rules);
  applyLaunchAbilities(sim, actor, cmd);

  const attackerPath: Vec2[] = [copy(actor.pos)];
  const attackerPostPath: Vec2[] = [];
  const opponentPath: Vec2[] = [];
  let hitAt: Vec2 | null = null;
  let snapped = false;
  let postSteps = 0;

  const dt = 1 / 120;
  for (let i = 0; i < maxSteps; i++) {
    const events = stepWorld(sim, dt, rules, { emitVfx: false });
    for (const ev of events) {
      if ((ev.kind === "clack" || ev.kind === "ink" || ev.kind === "snap") && !hitAt) {
        hitAt = copy(ev.at);
        attackerPath.push(copy(actor.pos));
        attackerPostPath.push(copy(actor.pos));
        opponentPath.push(copy(them.pos));
      }
      if (ev.kind === "snap") snapped = true;
    }

    if (!hitAt) {
      if (i % 6 === 5) attackerPath.push(copy(actor.pos));
    } else {
      postSteps += 1;
      if (postSteps % 6 === 0) {
        attackerPostPath.push(copy(actor.pos));
        opponentPath.push(copy(them.pos));
      }
      if (postSteps >= 60) break;
    }

    if (worldSettled(sim)) break;
  }

  if (!hitAt) {
    attackerPath.push(copy(actor.pos));
  } else {
    attackerPostPath.push(copy(actor.pos));
    opponentPath.push(copy(them.pos));
  }

  return {
    attackerPath,
    attackerPostPath,
    opponentPath,
    hitAt,
    opponentOut: them.out,
    selfOut: actor.out,
    snapped,
  };
}
