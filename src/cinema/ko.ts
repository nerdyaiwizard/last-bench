import type { Vec2 } from "../physics/vec2.ts";
import { copy, lerp } from "../physics/vec2.ts";

export type KoKind = "ko" | "double";
export type KoPhase = "hitstop" | "slowmo" | "floor" | "lettering" | "winner" | "done";

export const KO_BEATS = {
  hitstop: 0.13,
  slowmo: 1.55,
  floor: 0.4,
  lettering: 1.05,
  winner: 0.75,
} as const;

export interface KoState {
  kind: KoKind;
  phase: KoPhase;
  t: number;
  timeScale: number;
  skippable: boolean;
  reducedMotion: boolean;
  loserId: 0 | 1 | "both";
  impact: Vec2;
  camera: { x: number; y: number; zoom: number };
  shake: number;
  lettering: "K.O." | "DOUBLE K.O.";
  sub: "OUT!" | "PEN GIRA" | "DOOSRI CHANCE";
}

export function startKo(opts: {
  kind: KoKind;
  loserId: 0 | 1 | "both";
  impact: Vec2;
  reducedMotion: boolean;
}): KoState {
  return {
    kind: opts.kind,
    phase: "hitstop",
    t: 0,
    timeScale: 0,
    skippable: false,
    reducedMotion: opts.reducedMotion,
    loserId: opts.loserId,
    impact: copy(opts.impact),
    camera: { x: opts.impact.x, y: opts.impact.y, zoom: 1.15 },
    shake: opts.reducedMotion ? 0 : 1,
    lettering: opts.kind === "double" ? "DOUBLE K.O." : "K.O.",
    sub: opts.kind === "double" ? "DOOSRI CHANCE" : "PEN GIRA",
  };
}

function beat(phase: KoPhase, reduced: boolean): number {
  if (reduced && phase === "slowmo") return 0;
  if (reduced && phase === "hitstop") return 0.06;
  switch (phase) {
    case "hitstop":
      return KO_BEATS.hitstop;
    case "slowmo":
      return KO_BEATS.slowmo;
    case "floor":
      return KO_BEATS.floor;
    case "lettering":
      return KO_BEATS.lettering;
    case "winner":
      return KO_BEATS.winner;
    case "done":
      return 0;
  }
}

const ORDER: KoPhase[] = ["hitstop", "slowmo", "floor", "lettering", "winner", "done"];

function nextPhase(p: KoPhase): KoPhase {
  const i = ORDER.indexOf(p);
  return ORDER[Math.min(i + 1, ORDER.length - 1)]!;
}

function scaleFor(phase: KoPhase, reduced: boolean): number {
  if (phase === "hitstop") return 0;
  if (phase === "slowmo") return reduced ? 1 : 0.2;
  return 1;
}

export function promoteToDoubleKo(state: KoState): KoState {
  if (state.kind === "double") return state;
  return {
    ...state,
    kind: "double",
    loserId: "both",
    lettering: "DOUBLE K.O.",
    sub: "DOOSRI CHANCE",
  };
}

export function stepKo(state: KoState, dt: number, follow: Vec2): KoState {
  if (state.phase === "done") return state;
  let t = state.t + Math.max(0, dt);
  let phase: KoPhase = state.phase;
  for (let i = 0; i < 6; i++) {
    if (phase === "done") break;
    const dur = beat(phase, state.reducedMotion);
    if (dur <= 0) {
      phase = nextPhase(phase);
      continue;
    }
    if (t >= dur) {
      t -= dur;
      phase = nextPhase(phase);
      continue;
    }
    break;
  }
  const skippable = phase === "lettering" || phase === "winner" || phase === "done";
  const zoom =
    phase === "hitstop"
      ? 1.35
      : phase === "slowmo"
        ? 1.55
        : phase === "floor"
          ? 1.4
          : phase === "lettering"
            ? 1.2
            : 1.05;
  const camTarget = phase === "slowmo" || phase === "floor" ? follow : state.impact;
  const camBlend = 1 - Math.exp(-12 * Math.max(0, dt));
  const camera = {
    x: lerp(state.camera, camTarget, camBlend).x,
    y: lerp(state.camera, camTarget, camBlend).y,
    zoom,
  };
  const phaseDur = Math.max(beat(phase, state.reducedMotion), 0.01);
  const shake =
    phase === "hitstop" && !state.reducedMotion ? Math.max(0, 1 - t / phaseDur) : 0;
  return {
    ...state,
    phase,
    t,
    timeScale: scaleFor(phase, state.reducedMotion),
    skippable,
    camera,
    shake,
  };
}

export function skipKo(state: KoState): KoState {
  if (!state.skippable) return state;
  return { ...state, phase: "done", t: 0, timeScale: 1, skippable: true, shake: 0 };
}
