import { promoteToDoubleKo, startKo, stepKo, skipKo, type KoState } from "../cinema/ko.ts";
import type { ShotCommand } from "../input/command.ts";
import { DEFAULT_RULES, matchOver, type HouseRules } from "./rules.ts";
import type { Mods, PenSpec } from "../pens/roster.ts";
import { visibleCheat } from "../pens/roster.ts";
import {
  applyShot,
  atRest,
  clampToHalf,
  makeWorld,
  pairOut,
  separatePens,
  separatePensForPlacement,
  stepWorld,
  worldSettled,
  type PenBody,
  type World,
} from "../physics/world.ts";
import { copy, type Vec2, v } from "../physics/vec2.ts";

export type Phase = "place" | "aim" | "rolling" | "cinema" | "between" | "over";

export interface Fighter {
  spec: PenSpec;
  mods: Mods;
  name: string;
  human: boolean;
  botId?: string;
}

export interface MatchState {
  world: World;
  rules: HouseRules;
  fighters: [Fighter, Fighter];
  turn: 0 | 1;
  opener: 0 | 1;
  openingFlick: boolean;
  shotsThisRound: number;
  scores: [number, number];
  phase: Phase;
  ko: KoState | null;
  lastImpact: Vec2;
  reducedMotion: boolean;
  inspectFoul: 0 | 1 | null;
  foulReason: string | null;
  winner: 0 | 1 | null;
  stolen: PenSpec | null;
  firstTurnBan: boolean;
  cinemaOn: boolean;
  practice: boolean;
  practiceOuts: number;
  snapBanner: number;
  snapFreeze: number;
  hitShake: number;
}

export function inspectFoulDetails(
  rules: HouseRules,
  fighters: [Fighter, Fighter],
): { who: 0 | 1; reason: string } | null {
  for (const f of [0, 1] as const) {
    if (rules.noMetal && fighters[f].spec.metal) {
      return { who: f, reason: `${fighters[f].name}: ${fighters[f].spec.name} breaks the No Metal rule.` };
    }
    if (rules.originalOnly && visibleCheat(fighters[f].mods)) {
      return { who: f, reason: `${fighters[f].name}: Coin in barrel breaks Original Pens Only.` };
    }
  }
  return null;
}

export function inspectFoulFor(
  rules: HouseRules,
  fighters: [Fighter, Fighter],
): 0 | 1 | null {
  return inspectFoulDetails(rules, fighters)?.who ?? null;
}

export function startMatch(
  a: Fighter,
  b: Fighter,
  rules: HouseRules = DEFAULT_RULES,
  reducedMotion = false,
  cinemaOn = true,
  practice = false,
): MatchState {
  const foul = practice ? null : inspectFoulDetails(rules, [a, b]);
  return {
    world: makeWorld(a.spec, b.spec, a.mods, b.mods),
    rules,
    fighters: [a, b],
    turn: 0,
    opener: 0,
    openingFlick: true,
    shotsThisRound: 0,
    scores: [0, 0],
    phase: foul !== null ? "over" : "place",
    ko: null,
    lastImpact: v(50, 26),
    reducedMotion,
    inspectFoul: foul?.who ?? null,
    foulReason: foul?.reason ?? null,
    winner: foul ? (foul.who === 0 ? 1 : 0) : null,
    stolen: null,
    firstTurnBan: false,
    cinemaOn,
    practice,
    practiceOuts: 0,
    snapBanner: 0,
    snapFreeze: 0,
    hitShake: 0,
  };
}

export function livePen(m: MatchState): PenBody {
  return m.world.pens[m.turn];
}

export function canAct(m: MatchState): boolean {
  return (m.phase === "place" || m.phase === "aim") && m.inspectFoul === null;
}

export function nudgePlace(m: MatchState, dx: number, dy: number): void {
  if (!canAct(m)) return;
  const p = livePen(m);
  p.pos = clampToHalf(v(p.pos.x + dx, p.pos.y + dy), m.turn, m.world.desk, p.spec.length * 0.35);
  separatePensForPlacement(m.world, m.turn);
}

export function setPlace(m: MatchState, pos: Vec2): void {
  if (!canAct(m)) return;
  const p = livePen(m);
  p.pos = clampToHalf(pos, m.turn, m.world.desk, p.spec.length * 0.35);
  separatePensForPlacement(m.world, m.turn);
}

export function addYaw(m: MatchState, deg: number): void {
  if (!canAct(m)) return;
  livePen(m).angle += (deg * Math.PI) / 180;
}

export function fire(m: MatchState, cmd: ShotCommand): void {
  if (!canAct(m)) return;
  m.firstTurnBan = !m.practice && m.rules.firstTurnKoBan && m.shotsThisRound === 0;
  applyShot(livePen(m), cmd, m.openingFlick, m.rules);
  m.openingFlick = false;
  m.shotsThisRound += 1;
  m.phase = "rolling";
  m.lastImpact = copy(livePen(m).pos);
}

export function stepMatch(
  m: MatchState,
  dt: number,
): { clack: boolean; heavy: boolean; ink: boolean; snap: boolean } {
  const flags = { clack: false, heavy: false, ink: false, snap: false };
  if (m.snapBanner > 0) m.snapBanner = Math.max(0, m.snapBanner - dt);
  if (m.hitShake > 0) m.hitShake = Math.max(0, m.hitShake - dt * 5.2);
  if (m.snapFreeze > 0) {
    m.snapFreeze = Math.max(0, m.snapFreeze - dt);
    return flags;
  }
  if (m.phase === "cinema" && m.ko) {
    const loser =
      m.ko.loserId === "both"
        ? m.world.pens[0]
        : m.world.pens[m.ko.loserId];
    const follow = v(loser.pos.x, loser.pos.y + loser.fallZ * 0.35);
    m.ko = stepKo(m.ko, dt, follow);
    const simDt = dt * m.ko.timeScale;
    if (simDt > 0) {
      const events = stepWorld(m.world, simDt, m.rules);
      for (const e of events) {
        if (e.kind === "clack") {
          flags.clack = true;
          flags.heavy = flags.heavy || e.heavy;
          if (e.heavy && !m.reducedMotion) m.hitShake = Math.max(m.hitShake, 0.55);
        }
        if (e.kind === "ink") {
          flags.ink = true;
          if (!m.reducedMotion) m.hitShake = Math.max(m.hitShake, 0.65);
        }
        if (e.kind === "snap") {
          flags.snap = true;
          m.snapBanner = 1.6;
          if (!m.reducedMotion) {
            m.snapFreeze = 0.055;
            m.hitShake = 1;
          }
        }
      }
      if (pairOut(m.world) === "double" && m.ko.kind !== "double") {
        m.ko = promoteToDoubleKo(m.ko);
      }
    }
    if (m.ko.phase === "done") finishCinema(m);
    return flags;
  }
  if (m.phase !== "rolling") return flags;
  const events = stepWorld(m.world, dt, m.rules);
  let sawCollision = false;
  for (const e of events) {
    if (e.kind === "clack") {
      sawCollision = true;
      flags.clack = true;
      flags.heavy = flags.heavy || e.heavy;
      m.lastImpact = e.at;
      if (e.heavy && !m.reducedMotion) m.hitShake = Math.max(m.hitShake, 0.55);
    }
    if (e.kind === "ink") {
      sawCollision = true;
      flags.ink = true;
      m.lastImpact = e.at;
      if (!m.reducedMotion) m.hitShake = Math.max(m.hitShake, 0.65);
    }
    if (e.kind === "snap") {
      sawCollision = true;
      flags.snap = true;
      m.snapBanner = 1.6;
      m.lastImpact = e.at;
      if (!m.reducedMotion) {
        m.snapFreeze = 0.055;
        m.hitShake = 1;
      }
    }
    if (e.kind === "out" && !sawCollision) {
      m.lastImpact = e.at;
    }
  }
  if (!worldSettled(m.world)) return flags;
  resolveRound(m);
  return flags;
}

function resolveRound(m: MatchState): void {
  const banned = m.firstTurnBan;
  let result = pairOut(m.world);
  if (banned && result !== "none") {
    result = "none";
    for (const p of m.world.pens) {
      if (p.out) {
        p.out = false;
        p.fallZ = 0;
        p.fallVz = 0;
        p.pos = clampToHalf(p.pos, p.id, m.world.desk, 6);
        p.vel = v(0, 0);
        p.omega = 0;
      }
    }
    separatePens(m.world);
  }
  if (result === "none") {
    if (m.practice) {
      m.turn = 0;
      m.phase = "place";
      return;
    }
    m.turn = m.turn === 0 ? 1 : 0;
    m.phase = "place";
    return;
  }
  if (m.practice) {
    if (result === "b") m.practiceOuts += 1;
    resetRound(m, 0);
    return;
  }
  const kind = result === "double" ? "double" : "ko";
  const loserId = result === "double" ? "both" : result === "a" ? 0 : 1;
  if (!m.cinemaOn) {
    finishCinema(m);
    return;
  }
  m.ko = startKo({
    kind,
    loserId,
    impact: m.lastImpact,
    reducedMotion: m.reducedMotion,
  });
  m.phase = "cinema";
}

function finishCinema(m: MatchState): void {
  const result = pairOut(m.world);
  if (result === "double" || result === "none") {
    resetRound(m, m.opener);
    return;
  }
  const loser = result === "a" ? 0 : 1;
  const winner = loser === 0 ? 1 : 0;
  m.scores[winner] += 1;
  const champ = matchOver(m.scores[0], m.scores[1], m.rules.bestOf);
  if (champ !== null) {
    m.winner = champ;
    m.phase = "over";
    if (m.rules.winnerKeeps) m.stolen = m.fighters[loser].spec;
    return;
  }
  const nextOpener = m.opener === 0 ? 1 : 0;
  resetRound(m, nextOpener);
}

function resetRound(m: MatchState, opener: 0 | 1): void {
  m.world = makeWorld(
    m.fighters[0].spec,
    m.fighters[1].spec,
    m.fighters[0].mods,
    m.fighters[1].mods,
    m.world.desk,
  );
  m.opener = opener;
  m.turn = opener;
  m.openingFlick = true;
  m.shotsThisRound = 0;
  m.phase = "place";
  m.ko = null;
  m.lastImpact = v(m.world.desk.w * 0.5, m.world.desk.d * 0.5);
  m.firstTurnBan = false;
  m.snapBanner = 0;
  m.snapFreeze = 0;
  m.hitShake = 0;
}

export function trySkipKo(m: MatchState): void {
  if (m.phase === "cinema" && m.ko) {
    const next = skipKo(m.ko);
    if (next.phase === "done") {
      m.ko = next;
      finishCinema(m);
    }
  }
}

export { atRest, worldSettled };
