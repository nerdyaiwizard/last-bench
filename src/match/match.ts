import { promoteToDoubleKo, startKo, stepKo, skipKo, type KoState } from "../cinema/ko.ts";
import { arenaById, type ArenaId } from "../desks/arenas.ts";
import type { ShotCommand } from "../input/command.ts";
import { DEFAULT_RULES, matchOver, type HouseRules } from "./rules.ts";
import {
  COMMON_GROUND_LEVEL,
  resolveArchetypeForLevel,
  type PenArchetypeId,
  type PenLevel,
  type PenSpec,
} from "../pens/roster.ts";
import { ReplayBuffer, type ReplayFrame } from "../physics/replay.ts";
import {
  applyHexStub,
  applyLaunchAbilities,
  applyShot,
  atRest,
  clampToHalf,
  endpoints,
  expireDynamicZones,
  makeWorld,
  pairOut,
  separatePens,
  separatePensForPlacement,
  stepWorld,
  worldSettled,
  type PenBody,
  type World,
} from "../physics/world.ts";
import { pushOutOfObstacles } from "../physics/obstacles.ts";
import { copy, degToRad, type Vec2, v } from "../physics/vec2.ts";

export type Phase = "place" | "aim" | "rolling" | "cinema" | "between" | "over";

export const MAX_ROLL_SEC = 8.0;
export const PERIOD_SIX_SEC = 12.0;
export const MAX_AIM_CREDIT_SEC = 12.0;
export const MIN_ACTIVE_CREDIT_MS = 15_000;

export interface Fighter {
  spec: PenSpec;
  level: PenLevel;
  archetype: PenArchetypeId;
  name: string;
  human: boolean;
  botId?: string;
}

export interface StyleCallout {
  text: string;
  tone: "gold" | "ink" | "danger";
  ttl: number;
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
  simClock: number;
  rollElapsed: number;
  replayClock: number;
  turnStartPos: Vec2;
  turnStartAngle: number;
  lastShotContactT: number;
  sawHitThisShot: boolean;
  callout: StyleCallout | null;
  replayBuffer: ReplayBuffer;
  lastKoReplay: ReplayFrame[];
  replayAcc: number;
  snappedPersist: [boolean, boolean];
  turnTimer: number;
  singleKo: boolean;
  keepTurnOnMiss: boolean;
  /** Anti-AFK active match play-time in seconds (aim capped at 12s/turn, pauses when hidden). */
  activePlaySec: number;
  turnAimCreditSec: number;
  commonGround: boolean;
  drillLayout?: { p1Pos: Vec2; p1YawDeg: number; p2Pos: Vec2; p2YawDeg: number };
}

export interface StepMatchFlags {
  clack: boolean;
  heavy: boolean;
  ink: boolean;
  snap: boolean;
  teeter: boolean;
  nearSave: boolean;
  turnExpired: boolean;
  ability: boolean;
}

export function inspectFoulDetails(
  rules: HouseRules,
  fighters: [Fighter, Fighter],
): { who: 0 | 1; reason: string } | null {
  for (const f of [0, 1] as const) {
    if (rules.noMetal && fighters[f].spec.metal) {
      return { who: f, reason: `${fighters[f].name}: ${fighters[f].spec.name} breaks the No Metal rule.` };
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
  arenaId: ArenaId = "teak",
  commonGround = false,
): MatchState {
  const normA: Fighter = commonGround
    ? { ...a, level: COMMON_GROUND_LEVEL, archetype: "neutral" }
    : { ...a, archetype: resolveArchetypeForLevel(a.archetype, a.level) };
  const normB: Fighter = commonGround
    ? { ...b, level: COMMON_GROUND_LEVEL, archetype: "neutral" }
    : { ...b, archetype: resolveArchetypeForLevel(b.archetype, b.level) };

  const foul = practice ? null : inspectFoulDetails(rules, [normA, normB]);
  const arena = arenaById(arenaId);
  const world = makeWorld(
    normA.spec,
    normB.spec,
    arena,
    normA.level,
    normB.level,
    normA.archetype,
    normB.archetype,
  );
  return {
    world,
    rules,
    fighters: [normA, normB],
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
    simClock: 0,
    rollElapsed: 0,
    replayClock: 0,
    turnStartPos: copy(world.pens[0].pos),
    turnStartAngle: world.pens[0].angle,
    lastShotContactT: 0.5,
    sawHitThisShot: false,
    callout: null,
    replayBuffer: new ReplayBuffer(180),
    lastKoReplay: [],
    replayAcc: 0,
    snappedPersist: [false, false],
    turnTimer: PERIOD_SIX_SEC,
    singleKo: false,
    keepTurnOnMiss: false,
    activePlaySec: 0,
    turnAimCreditSec: 0,
    commonGround,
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
  separatePensForPlacement(m.world, m.turn);
}

export function undoPlacement(m: MatchState): void {
  if (!canAct(m)) return;
  const p = livePen(m);
  p.pos = copy(m.turnStartPos);
  p.angle = m.turnStartAngle;
  separatePensForPlacement(m.world, m.turn);
}

function showCallout(m: MatchState, text: string, tone: StyleCallout["tone"] = "gold"): void {
  m.callout = { text, tone, ttl: 1.4 };
}

export function fire(m: MatchState, cmd: ShotCommand): void {
  if (!canAct(m)) return;
  m.firstTurnBan = !m.practice && m.rules.firstTurnKoBan && m.shotsThisRound === 0;
  m.replayBuffer.clear();
  m.replayAcc = 0;
  m.rollElapsed = 0;
  m.replayClock = 0;
  m.sawHitThisShot = false;
  m.lastShotContactT = cmd.contactT;
  const actor = livePen(m);
  applyShot(actor, cmd, m.openingFlick, m.rules);
  const launchEv = applyLaunchAbilities(m.world, actor, cmd);
  if (launchEv?.label) {
    showCallout(m, launchEv.label, launchEv.ability === "lubricant_arc" ? "ink" : "gold");
  }
  m.replayBuffer.push(m.world, 0);
  m.openingFlick = false;
  m.shotsThisRound += 1;
  m.phase = "rolling";
  m.lastImpact = copy(actor.pos);
}

function processEvents(
  m: MatchState,
  events: ReturnType<typeof stepWorld>,
  flags: StepMatchFlags,
): boolean {
  let sawCollision = false;
  for (const e of events) {
    if (e.kind === "ability") {
      flags.ability = true;
      if (e.label) {
        const tone: StyleCallout["tone"] =
          e.ability === "capillary_spill" || e.ability === "lubricant_arc" ? "ink" : "gold";
        showCallout(m, e.label, tone);
      }
      if (e.ability === "splinter_guard" && !m.reducedMotion) {
        m.hitShake = Math.max(m.hitShake, 0.7);
      }
    }
    if (e.kind === "clack") {
      sawCollision = true;
      flags.clack = true;
      flags.heavy = flags.heavy || e.heavy;
      m.lastImpact = e.at;
      if (e.ability && e.label) {
        flags.ability = true;
        showCallout(m, e.label, "gold");
      } else if (!m.sawHitThisShot && (m.lastShotContactT <= 0.16 || m.lastShotContactT >= 0.84) && e.heavy) {
        showCallout(m, "TAIL WHIP!", "gold");
      }
      m.sawHitThisShot = true;
      if (e.heavy && !m.reducedMotion) m.hitShake = Math.max(m.hitShake, 0.55);
    }
    if (e.kind === "ink") {
      sawCollision = true;
      flags.ink = true;
      m.sawHitThisShot = true;
      m.lastImpact = e.at;
      showCallout(m, e.label ?? "INK SPLASH!", "ink");
      if (!m.reducedMotion) m.hitShake = Math.max(m.hitShake, 0.65);
    }
    if (e.kind === "snap") {
      sawCollision = true;
      flags.snap = true;
      m.sawHitThisShot = true;
      m.snapBanner = 1.6;
      m.lastImpact = e.at;
      m.snappedPersist = [Boolean(m.world.pens[0].snapped), Boolean(m.world.pens[1].snapped)];
      if (!m.reducedMotion) {
        m.snapFreeze = 0.055;
        m.hitShake = 1;
      }
    }
    if (e.kind === "teeter") {
      flags.teeter = true;
    }
    if (e.kind === "out" && !sawCollision) {
      m.lastImpact = e.at;
    }
  }
  return sawCollision;
}

export function stepMatch(m: MatchState, dt: number, isVisible = true): StepMatchFlags {
  const flags: StepMatchFlags = {
    clack: false,
    heavy: false,
    ink: false,
    snap: false,
    teeter: false,
    nearSave: false,
    turnExpired: false,
    ability: false,
  };
  m.simClock += dt;
  if (m.snapBanner > 0) m.snapBanner = Math.max(0, m.snapBanner - dt);
  if (m.hitShake > 0) m.hitShake = Math.max(0, m.hitShake - dt * 5.2);
  if (m.callout) {
    m.callout.ttl -= dt;
    if (m.callout.ttl <= 0) m.callout = null;
  }

  // Anti-AFK active match time: aim/place capped at 12s per turn; rolling & cinema count while visible.
  if (isVisible && m.inspectFoul === null) {
    if ((m.phase === "place" || m.phase === "aim") && m.fighters[m.turn].human) {
      if (m.turnAimCreditSec < MAX_AIM_CREDIT_SEC) {
        const credit = Math.min(dt, MAX_AIM_CREDIT_SEC - m.turnAimCreditSec);
        m.turnAimCreditSec += credit;
        m.activePlaySec += credit;
      }
    } else if (m.phase === "rolling" || m.phase === "cinema") {
      m.activePlaySec += dt;
    }
  }

  if (m.snapFreeze > 0) {
    m.snapFreeze = Math.max(0, m.snapFreeze - dt);
    return flags;
  }

  if (m.rules.periodSix && !m.practice && (m.phase === "place" || m.phase === "aim")) {
    m.turnTimer -= dt;
    if (m.turnTimer <= 0) {
      m.turnTimer = PERIOD_SIX_SEC;
      m.turn = m.turn === 0 ? 1 : 0;
      m.phase = "place";
      captureTurnOrigin(m);
      showCallout(m, "SIR DEKH RAHE HAIN!", "danger");
      flags.turnExpired = true;
      return flags;
    }
  }

  if (m.phase === "cinema" && m.ko) {
    const loser =
      m.ko.loserId === "both"
        ? m.world.pens[0]
        : m.world.pens[m.ko.loserId];
    const follow = v(loser.pos.x, loser.pos.y);
    m.ko = stepKo(m.ko, dt, follow);
    const simDt = dt * m.ko.timeScale;
    if (simDt > 0) {
      const events = stepWorld(m.world, simDt, m.rules);
      processEvents(m, events, flags);
      if (m.ko.phase === "hitstop" || m.ko.phase === "slowmo" || m.ko.phase === "floor") {
        m.replayClock += simDt;
        m.replayAcc += simDt;
        if (m.replayAcc >= 1 / 60) {
          m.replayAcc -= 1 / 60;
          m.replayBuffer.push(m.world, m.replayClock);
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

  m.rollElapsed += dt;
  m.replayClock += dt;
  const events = stepWorld(m.world, dt, m.rules);
  processEvents(m, events, flags);

  m.replayAcc += dt;
  if (m.replayAcc >= 1 / 60) {
    m.replayAcc -= 1 / 60;
    m.replayBuffer.push(m.world, m.replayClock);
  }

  if (m.rollElapsed >= MAX_ROLL_SEC) {
    for (const p of m.world.pens) {
      p.vel = v(0, 0);
      p.omega = 0;
    }
  }

  if (!worldSettled(m.world)) return flags;

  for (const p of m.world.pens) {
    if (!p.out && p.overhang > 0.25) {
      p.nearSave = true;
      flags.nearSave = true;
      showCallout(m, "BACH GAYA!", "danger");
    } else {
      p.nearSave = false;
    }
  }

  resolveRound(m);
  return flags;
}

function captureTurnOrigin(m: MatchState): void {
  const active = m.world.pens[m.turn];
  m.turnStartPos = copy(active.pos);
  m.turnStartAngle = active.angle;
  m.turnAimCreditSec = 0;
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
        p.fallPitch = 0;
        p.fallPitchRate = 0;
        p.overhang = 0;
        p.pos = clampToHalf(p.pos, p.id, m.world.desk, 6);
        p.vel = v(0, 0);
        p.omega = 0;
      }
    }
    separatePens(m.world);
  }
  if (result === "none") {
    expireDynamicZones(m.world);
    if (m.practice || m.keepTurnOnMiss) {
      m.turn = 0;
      m.phase = "place";
      m.turnTimer = PERIOD_SIX_SEC;
      captureTurnOrigin(m);
      return;
    }
    m.turn = m.turn === 0 ? 1 : 0;
    m.phase = "place";
    m.turnTimer = PERIOD_SIX_SEC;
    captureTurnOrigin(m);
    return;
  }
  if (m.practice) {
    if (result === "b") m.practiceOuts += 1;
    m.lastKoReplay = [...m.replayBuffer.frames()];
    resetRound(m, 0);
    return;
  }
  m.lastKoReplay = [...m.replayBuffer.frames()];
  if (m.shotsThisRound === 1 && result === "b") {
    showCallout(m, "ONE-SHOT K.O.!", "gold");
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
  m.lastKoReplay = [...m.replayBuffer.frames()];
  const result = pairOut(m.world);
  if (result === "double" || result === "none") {
    resetRound(m, m.keepTurnOnMiss ? 0 : m.opener);
    return;
  }
  const loser = result === "a" ? 0 : 1;
  const winner = loser === 0 ? 1 : 0;
  m.scores[winner] += 1;
  if (m.singleKo) {
    m.winner = winner;
    m.phase = "over";
    return;
  }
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
  const arena = arenaById(m.world.arenaId);
  m.world = makeWorld(
    m.fighters[0].spec,
    m.fighters[1].spec,
    arena,
    m.fighters[0].level,
    m.fighters[1].level,
    m.fighters[0].archetype,
    m.fighters[1].archetype,
  );
  if (m.drillLayout) {
    m.world.pens[0].pos = copy(m.drillLayout.p1Pos);
    m.world.pens[0].angle = degToRad(m.drillLayout.p1YawDeg);
    m.world.pens[1].pos = copy(m.drillLayout.p2Pos);
    m.world.pens[1].angle = degToRad(m.drillLayout.p2YawDeg);
    if (m.world.obstacles.length > 0) {
      pushOutOfObstacles(m.world.pens[0], endpoints, m.world.obstacles);
      pushOutOfObstacles(m.world.pens[1], endpoints, m.world.obstacles);
    }
    separatePens(m.world);
  }
  if (m.rules.snapPersists) {
    if (m.snappedPersist[0]) applyHexStub(m.world.pens[0]);
    if (m.snappedPersist[1]) applyHexStub(m.world.pens[1]);
  }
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
  m.rollElapsed = 0;
  m.replayClock = 0;
  m.turnTimer = PERIOD_SIX_SEC;
  captureTurnOrigin(m);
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

export function activePlayCreditMs(m: MatchState): number {
  const ms = Math.floor(m.activePlaySec * 1000);
  return ms >= MIN_ACTIVE_CREDIT_MS ? ms : 0;
}

export { atRest, worldSettled };
