import { startKo, stepKo, skipKo, type KoState } from "../cinema/ko.ts";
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
  winner: 0 | 1 | null;
  stolen: PenSpec | null;
  firstTurnBan: boolean;
  cinemaOn: boolean;
}

export function inspectFoulFor(
  rules: HouseRules,
  fighters: [Fighter, Fighter],
): 0 | 1 | null {
  for (const f of [0, 1] as const) {
    if (rules.noMetal && fighters[f].spec.metal) return f;
    if (rules.originalOnly && visibleCheat(fighters[f].mods)) return f;
  }
  return null;
}

export function startMatch(
  a: Fighter,
  b: Fighter,
  rules: HouseRules = DEFAULT_RULES,
  reducedMotion = false,
  cinemaOn = true,
): MatchState {
  const foul = inspectFoulFor(rules, [a, b]);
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
    inspectFoul: foul,
    winner: foul === 0 ? 1 : foul === 1 ? 0 : null,
    stolen: null,
    firstTurnBan: false,
    cinemaOn,
  };
}

export function livePen(m: MatchState): PenBody {
  return m.world.pens[m.turn];
}

export function canAct(m: MatchState): boolean {
  return (m.phase === "place" || m.phase === "aim") && m.inspectFoul === null;
}

export function nudgePlace(m: MatchState, dx: number, dy: number): void {
  if (m.phase !== "place" && m.phase !== "aim") return;
  const p = livePen(m);
  p.pos = clampToHalf(v(p.pos.x + dx, p.pos.y + dy), m.turn, m.world.desk, p.spec.length * 0.35);
  separatePens(m.world);
}

export function setPlace(m: MatchState, pos: Vec2): void {
  if (m.phase !== "place" && m.phase !== "aim") return;
  const p = livePen(m);
  p.pos = clampToHalf(pos, m.turn, m.world.desk, p.spec.length * 0.35);
  separatePens(m.world);
}

export function addYaw(m: MatchState, deg: number): void {
  if (!canAct(m)) return;
  livePen(m).angle += (deg * Math.PI) / 180;
}

export function fire(m: MatchState, cmd: ShotCommand): void {
  if (!canAct(m)) return;
  m.firstTurnBan = m.rules.firstTurnKoBan && m.shotsThisRound === 0;
  applyShot(livePen(m), cmd, m.openingFlick, m.rules);
  m.openingFlick = false;
  m.shotsThisRound += 1;
  m.phase = "rolling";
  m.lastImpact = copy(livePen(m).pos);
}

export function stepMatch(m: MatchState, dt: number): { clack: boolean; heavy: boolean; ink: boolean } {
  const flags = { clack: false, heavy: false, ink: false };
  if (m.phase === "cinema" && m.ko) {
    const loser =
      m.ko.loserId === "both"
        ? m.world.pens[0]
        : m.world.pens[m.ko.loserId];
    const follow = v(loser.pos.x, loser.pos.y + loser.fallZ * 0.35);
    m.ko = stepKo(m.ko, dt, follow);
    const simDt = dt * m.ko.timeScale;
    if (simDt > 0) stepWorld(m.world, simDt, m.rules);
    if (m.ko.phase === "done") finishCinema(m);
    return flags;
  }
  if (m.phase !== "rolling") return flags;
  const events = stepWorld(m.world, dt, m.rules);
  for (const e of events) {
    if (e.kind === "clack") {
      flags.clack = true;
      flags.heavy = flags.heavy || e.heavy;
      m.lastImpact = e.at;
    }
    if (e.kind === "ink") {
      flags.ink = true;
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
  }
  if (result === "none") {
    m.turn = m.turn === 0 ? 1 : 0;
    m.phase = "place";
    return;
  }
  const kind = result === "double" ? "double" : "ko";
  const loserId = result === "double" ? "both" : result === "a" ? 0 : 1;
  if (!m.cinemaOn) {
    if (kind === "double") {
      resetRound(m, m.opener);
      return;
    }
    const loser = loserId === "both" ? 0 : loserId;
    m.world.pens[loser].out = true;
    m.ko = startKo({ kind, loserId, impact: m.lastImpact, reducedMotion: true });
    m.ko = { ...m.ko, phase: "done", skippable: true };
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
  m.firstTurnBan = false;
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
