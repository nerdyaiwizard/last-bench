import type { ArenaId } from "../desks/arenas.ts";
import type { ShotCommand } from "../input/command.ts";
import { startMatch, type MatchState } from "../match/match.ts";
import { DEFAULT_RULES, type HouseRules } from "../match/rules.ts";
import { COMMON_GROUND_LEVEL, penById, type PenLevel } from "../pens/roster.ts";
import { pushOutOfObstacles } from "../physics/obstacles.ts";
import { degToRad, type Vec2, v } from "../physics/vec2.ts";
import { endpoints, separatePens } from "../physics/world.ts";

export interface DrillDef {
  id: string;
  num: number;
  title: string;
  hint: string;
  arenaId: ArenaId;
  p1Pen: string;
  p2Pen: string;
  p1Pos: Vec2;
  p1YawDeg: number;
  p2Pos: Vec2;
  p2YawDeg: number;
  parShots: 1 | 2;
  starPowerMax: number;
  rules?: Partial<HouseRules>;
  solutionHint?: ShotCommand;
}

function makeDrill(d: DrillDef): DrillDef {
  return d;
}

export const DRILLS: DrillDef[] = [
  makeDrill({
    id: "d1-first-flick",
    num: 1,
    title: "Back-Bench Opener",
    hint: "Clean mid hit sends Stick 10 straight over the right lip.",
    arenaId: "teak",
    p1Pen: "045",
    p2Pen: "stick10",
    p1Pos: v(64, 26),
    p1YawDeg: 0,
    p2Pos: v(86, 26),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 0.85,
    solutionHint: { place: v(64, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.72 },
  }),
  makeDrill({
    id: "d2-top-lip",
    num: 2,
    title: "Short Lip Tap",
    hint: "Knock the parked 045 off the top edge without flying off yourself.",
    arenaId: "teak",
    p1Pen: "045",
    p2Pen: "045",
    p1Pos: v(76, 22),
    p1YawDeg: 270,
    p2Pos: v(76, 8),
    p2YawDeg: 0,
    parShots: 1,
    starPowerMax: 0.7,
    solutionHint: { place: v(76, 22), yawDeg: 270, contactT: 0.5, aimDeg: 270, power: 0.58 },
  }),
  makeDrill({
    id: "d3-tail-whip",
    num: 3,
    title: "Max-Tip Tail Whip",
    hint: "Use Max-Tip's long barrel and clip contact to sweep Stick 10 out.",
    arenaId: "teak",
    p1Pen: "maxtip",
    p2Pen: "stick10",
    p1Pos: v(68, 30),
    p1YawDeg: 0,
    p2Pos: v(86, 26),
    p2YawDeg: 90,
    parShots: 1,
    starPowerMax: 0.88,
    solutionHint: { place: v(68, 26), yawDeg: 0, contactT: 0.92, aimDeg: 0, power: 0.78 },
  }),
  makeDrill({
    id: "d4-scale-dodge",
    num: 4,
    title: "Around the Scale",
    hint: "Thread beneath the 15cm Steel Scale on Exam Desk.",
    arenaId: "exam",
    p1Pen: "045",
    p2Pen: "stick10",
    p1Pos: v(66, 27),
    p1YawDeg: 0,
    p2Pos: v(88, 27),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 0.85,
    solutionHint: { place: v(66, 27), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.74 },
  }),
  makeDrill({
    id: "d5-eraser-lane",
    num: 5,
    title: "Eraser Lane",
    hint: "Slip past the rubber eraser with controlled power to KO Gripper safely.",
    arenaId: "exam",
    p1Pen: "trimax",
    p2Pen: "gripper",
    p1Pos: v(64, 29),
    p1YawDeg: 5,
    p2Pos: v(91, 31),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 0.96,
    solutionHint: { place: v(64, 29), yawDeg: 5, contactT: 0.5, aimDeg: 4.2, power: 0.94 },
  }),
  makeDrill({
    id: "d6-felt-brake",
    num: 6,
    title: "Felt Runner Push",
    hint: "Library felt kills weak shots—bring Trimax mass to finish the shove.",
    arenaId: "library",
    p1Pen: "trimax",
    p2Pen: "045",
    p1Pos: v(68, 26),
    p1YawDeg: 0,
    p2Pos: v(88, 26),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 0.92,
    solutionHint: { place: v(68, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.86 },
  }),
  makeDrill({
    id: "d7-granite-skate",
    num: 7,
    title: "Granite Sniper",
    hint: "Science Lab granite slides forever—a gentle 52% tap is plenty!",
    arenaId: "lab",
    p1Pen: "gel",
    p2Pen: "stick10",
    p1Pos: v(60, 26),
    p1YawDeg: 0,
    p2Pos: v(88, 26),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 0.65,
    solutionHint: { place: v(60, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.52 },
  }),
  makeDrill({
    id: "d8-chalk-trap",
    num: 8,
    title: "Chalk Dust Recovery",
    hint: "Heavy chalk slows your start—punch through to clear 045.",
    arenaId: "lab",
    p1Pen: "metal",
    p2Pen: "045",
    p1Pos: v(70, 26),
    p1YawDeg: 0,
    p2Pos: v(88, 26),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 0.95,
    solutionHint: { place: v(70, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.92 },
  }),
  makeDrill({
    id: "d9-monsoon-skim",
    num: 9,
    title: "Monsoon Mist Skim",
    hint: "Use the wet top edge slick to send Gel Add flying out of bounds.",
    arenaId: "monsoon",
    p1Pen: "045",
    p2Pen: "gel",
    p1Pos: v(66, 6),
    p1YawDeg: 0,
    p2Pos: v(86, 6),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 0.72,
    solutionHint: { place: v(66, 6), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.6 },
  }),
  makeDrill({
    id: "d10-hex-snap",
    num: 10,
    title: "Break the Hex",
    hint: "Full-power Steel Clone slam cracks Hex Pencil's Splinter Guard!",
    arenaId: "teak",
    p1Pen: "metal",
    p2Pen: "hex",
    p1Pos: v(70, 26),
    p1YawDeg: 0,
    p2Pos: v(88, 26),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 1,
    rules: { hexSnap: true },
    solutionHint: { place: v(70, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 1 },
  }),
  makeDrill({
    id: "d11-hero-splash",
    num: 11,
    title: "Hero Ink Bomb",
    hint: "Drive Hero Fountain's heavy nib straight into Trimax near the lip.",
    arenaId: "teak",
    p1Pen: "hero",
    p2Pen: "trimax",
    p1Pos: v(72, 26),
    p1YawDeg: 0,
    p2Pos: v(90, 26),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 0.92,
    solutionHint: { place: v(72, 26), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.88 },
  }),
  makeDrill({
    id: "d12-sparkle-pinball",
    num: 12,
    title: "Sparkle Rebound",
    hint: "Sparkle Neon's high bounce sends Stick 10 rocketing off the wood.",
    arenaId: "exam",
    p1Pen: "sparkle",
    p2Pen: "stick10",
    p1Pos: v(68, 15),
    p1YawDeg: 0,
    p2Pos: v(88, 15),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 0.85,
    solutionHint: { place: v(68, 15), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.72 },
  }),
  makeDrill({
    id: "d13-corner-kick",
    num: 13,
    title: "Corner Pocket",
    hint: "Diagonal strike sends Hex Pencil cleanly out the bottom-right corner.",
    arenaId: "teak",
    p1Pen: "045",
    p2Pen: "hex",
    p1Pos: v(74, 34),
    p1YawDeg: 25,
    p2Pos: v(91, 43),
    p2YawDeg: 120,
    parShots: 1,
    starPowerMax: 0.88,
    solutionHint: { place: v(74, 34), yawDeg: 25, contactT: 0.5, aimDeg: 28, power: 0.8 },
  }),
  makeDrill({
    id: "d14-overhang-save",
    num: 14,
    title: "Teeter Rescue",
    hint: "You're hanging off the bottom lip—blast through Gripper's Stiction Plant safely!",
    arenaId: "monsoon",
    p1Pen: "trimax",
    p2Pen: "gripper",
    p1Pos: v(78, 45),
    p1YawDeg: 274,
    p2Pos: v(80, 10),
    p2YawDeg: 0,
    parShots: 1,
    starPowerMax: 0.96,
    solutionHint: { place: v(78, 45), yawDeg: 274, contactT: 0.5, aimDeg: 274, power: 0.95 },
  }),
  makeDrill({
    id: "d15-final-boss",
    num: 15,
    title: "Headmaster's Desk",
    hint: "Send Sir's Nephew's Steel Clone flying off the Exam Desk in one clean blow!",
    arenaId: "exam",
    p1Pen: "trimax",
    p2Pen: "metal",
    p1Pos: v(68, 25),
    p1YawDeg: 0,
    p2Pos: v(90, 25),
    p2YawDeg: 180,
    parShots: 1,
    starPowerMax: 0.96,
    solutionHint: { place: v(68, 25), yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.94 },
  }),
];

export function scoreDrill(shotsUsed: number, maxPowerUsed: number, drill: DrillDef): 1 | 2 | 3 {
  if (shotsUsed <= drill.parShots && maxPowerUsed <= drill.starPowerMax) return 3;
  if (shotsUsed <= drill.parShots + 1) return 2;
  return 1;
}

export function startDrillMatch(
  drill: DrillDef,
  reducedMotion: boolean,
  p1Level: PenLevel = COMMON_GROUND_LEVEL,
): MatchState {
  const rules: HouseRules = {
    ...DEFAULT_RULES,
    openingCap: false,
    winnerKeeps: false,
    bestOf: 3,
    ...drill.rules,
  };
  const m = startMatch(
    { spec: penById(drill.p1Pen), level: p1Level, archetype: "neutral", name: "You", human: true },
    {
      spec: penById(drill.p2Pen),
      level: COMMON_GROUND_LEVEL,
      archetype: "neutral",
      name: `Target (${drill.title})`,
      human: false,
    },
    rules,
    reducedMotion,
    false,
    false,
    drill.arenaId,
    true,
  );
  m.singleKo = true;
  m.keepTurnOnMiss = true;
  m.scores = [0, 0];
  m.drillLayout = {
    p1Pos: { ...drill.p1Pos },
    p1YawDeg: drill.p1YawDeg,
    p2Pos: { ...drill.p2Pos },
    p2YawDeg: drill.p2YawDeg,
  };
  m.world.pens[0].pos = { ...drill.p1Pos };
  m.world.pens[0].angle = degToRad(drill.p1YawDeg);
  m.world.pens[1].pos = { ...drill.p2Pos };
  m.world.pens[1].angle = degToRad(drill.p2YawDeg);
  if (m.world.obstacles.length > 0) {
    pushOutOfObstacles(m.world.pens[0], endpoints, m.world.obstacles);
    pushOutOfObstacles(m.world.pens[1], endpoints, m.world.obstacles);
  }
  separatePens(m.world);
  m.turnStartPos = { ...m.world.pens[0].pos };
  m.turnStartAngle = m.world.pens[0].angle;
  return m;
}
