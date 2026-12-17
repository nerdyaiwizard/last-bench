import type { Mods, PenSpec } from "../pens/roster.ts";
import { applyMods, inertiaOf } from "../pens/roster.ts";
import type { ShotCommand } from "../input/command.ts";
import { cappedPower } from "../input/command.ts";
import type { HouseRules } from "../match/rules.ts";
import {
  add,
  clamp,
  copy,
  cross,
  crossZ,
  degToRad,
  dot,
  len,
  lerp,
  scale,
  sub,
  type Vec2,
  v,
} from "./vec2.ts";
import { capsuleOverlap } from "./capsule.ts";
import { TEAK, type Desk } from "./edge.ts";

export const G = 980;
export const REST_V = 2.2;
export const REST_W = 0.4;
export const FLOOR_Z = 38;

export interface PenBody {
  id: 0 | 1;
  spec: PenSpec;
  mods: Mods;
  pos: Vec2;
  vel: Vec2;
  angle: number;
  omega: number;
  fallZ: number;
  fallVz: number;
  out: boolean;
}

export interface World {
  desk: Desk;
  pens: [PenBody, PenBody];
  stains: Vec2[];
}

export interface StepEvent {
  kind: "clack" | "ink" | "out";
  at: Vec2;
  heavy: boolean;
}

function axis(angle: number): Vec2 {
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

export function geometricCenter(p: PenBody): Vec2 {
  const a = axis(p.angle);
  return sub(p.pos, scale(a, p.spec.comOffset));
}

export function endpoints(p: PenBody): { nib: Vec2; clip: Vec2 } {
  const a = axis(p.angle);
  const g = geometricCenter(p);
  const half = scale(a, p.spec.length / 2);
  return { nib: sub(g, half), clip: add(g, half) };
}

export function contactPoint(p: PenBody, contactT: number): Vec2 {
  const { nib, clip } = endpoints(p);
  return lerp(nib, clip, clamp(contactT, 0, 1));
}

export function makeBody(
  id: 0 | 1,
  spec: PenSpec,
  mods: Mods,
  pos: Vec2,
  angle: number,
): PenBody {
  const live = applyMods(spec, mods);
  return {
    id,
    spec: live,
    mods,
    pos: copy(pos),
    vel: v(0, 0),
    angle,
    omega: 0,
    fallZ: 0,
    fallVz: 0,
    out: false,
  };
}

export function atRest(p: PenBody): boolean {
  if (p.fallZ > 0) return false;
  return len(p.vel) < REST_V && Math.abs(p.omega) < REST_W;
}

export function worldSettled(w: World): boolean {
  return w.pens.every((p) => p.out || atRest(p));
}

export function clampToHalf(pos: Vec2, id: 0 | 1, desk: Desk, margin: number): Vec2 {
  const mid = desk.w / 2;
  if (id === 0) {
    return {
      x: clamp(pos.x, margin, mid - margin),
      y: clamp(pos.y, margin, desk.d - margin),
    };
  }
  return {
    x: clamp(pos.x, mid + margin, desk.w - margin),
    y: clamp(pos.y, margin, desk.d - margin),
  };
}

export function applyShot(p: PenBody, cmd: ShotCommand, opening: boolean, rules: HouseRules): void {
  p.pos = copy(cmd.place);
  p.angle = degToRad(cmd.yawDeg);
  p.vel = v(0, 0);
  p.omega = 0;
  const power = cappedPower(cmd.power, opening, rules.openingCap);
  const aim = degToRad(cmd.aimDeg);
  const dir = v(Math.cos(aim), Math.sin(aim));
  const mag = power * p.spec.maxSpeed * p.spec.mass;
  const pt = contactPoint(p, cmd.contactT);
  const a = axis(p.angle);
  const side = v(-a.y, a.x);
  const grab = add(pt, scale(side, (cmd.contactT - 0.5) * 2 * p.spec.radius));
  applyImpulse(p, grab, scale(dir, mag));
}

function applyImpulse(p: PenBody, point: Vec2, J: Vec2): void {
  const invM = 1 / p.spec.mass;
  const invI = 1 / inertiaOf(p.spec);
  const r = sub(point, p.pos);
  p.vel = add(p.vel, scale(J, invM));
  p.omega += cross(r, J) * invI;
}

export function overlapDepth(a: PenBody, b: PenBody): number {
  const A = endpoints(a);
  const B = endpoints(b);
  const hit = capsuleOverlap(A.nib, A.clip, a.spec.radius, B.nib, B.clip, b.spec.radius);
  return hit ? hit.overlap : 0;
}

function contact(a: PenBody, b: PenBody) {
  const A = endpoints(a);
  const B = endpoints(b);
  return capsuleOverlap(A.nib, A.clip, a.spec.radius, B.nib, B.clip, b.spec.radius);
}

const SLOP = 0.02;
const BAUMGARTE = 0.9;
const FRICTION = 0.35;
const SOLVER_ITERS = 6;

function resolveOverlap(a: PenBody, b: PenBody): boolean {
  const hit = contact(a, b);
  if (!hit) return false;
  const invMa = 1 / a.spec.mass;
  const invMb = 1 / b.spec.mass;
  const corrMag = (Math.max(hit.overlap - SLOP, 0) * BAUMGARTE) / (invMa + invMb);
  if (corrMag <= 0) return true;
  a.pos = sub(a.pos, scale(hit.n, corrMag * invMa));
  b.pos = add(b.pos, scale(hit.n, corrMag * invMb));
  return true;
}

function resolveImpulse(a: PenBody, b: PenBody): StepEvent | null {
  const hit = contact(a, b);
  if (!hit) return null;
  const pa = hit.pa;
  const pb = hit.pb;
  const n = hit.n;
  const ra = sub(pa, a.pos);
  const rb = sub(pb, b.pos);
  const va = add(a.vel, crossZ(a.omega, ra));
  const vb = add(b.vel, crossZ(b.omega, rb));
  const rel = sub(vb, va);
  const vn = dot(rel, n);
  const invMa = 1 / a.spec.mass;
  const invMb = 1 / b.spec.mass;
  const invIa = 1 / inertiaOf(a.spec);
  const invIb = 1 / inertiaOf(b.spec);
  const rna = cross(ra, n);
  const rnb = cross(rb, n);
  const denomN = invMa + invMb + rna * rna * invIa + rnb * rnb * invIb;
  let j = 0;
  if (vn < 0 && denomN > 1e-12) {
    const e = Math.min(a.spec.restitution, b.spec.restitution);
    j = (-(1 + e) * vn) / denomN;
    const Jn = scale(n, j);
    applyImpulse(a, pa, scale(Jn, -1));
    applyImpulse(b, pb, Jn);
  }
  const va2 = add(a.vel, crossZ(a.omega, ra));
  const vb2 = add(b.vel, crossZ(b.omega, rb));
  const rel2 = sub(vb2, va2);
  const tangent = sub(rel2, scale(n, dot(rel2, n)));
  const tLen = len(tangent);
  if (tLen > 1e-8) {
    const t = scale(tangent, 1 / tLen);
    const rta = cross(ra, t);
    const rtb = cross(rb, t);
    const denomT = invMa + invMb + rta * rta * invIa + rtb * rtb * invIb;
    if (denomT > 1e-12) {
      let jt = -dot(rel2, t) / denomT;
      const maxF = FRICTION * Math.abs(j);
      jt = clamp(jt, -maxF, maxF);
      const Jt = scale(t, jt);
      applyImpulse(a, pa, scale(Jt, -1));
      applyImpulse(b, pb, Jt);
    }
  }
  const heavy = Math.abs(j) > 40;
  const ink = (a.spec.gel || b.spec.gel) && heavy;
  return {
    kind: ink ? "ink" : "clack",
    at: lerp(pa, pb, 0.5),
    heavy,
  };
}

function collide(a: PenBody, b: PenBody): StepEvent | null {
  if (a.out || b.out) return null;
  let event: StepEvent | null = null;
  for (let i = 0; i < SOLVER_ITERS; i++) {
    if (!resolveOverlap(a, b)) break;
    const ev = resolveImpulse(a, b);
    if (ev) event = ev;
  }
  return event;
}

export function separatePens(w: World): void {
  const [a, b] = w.pens;
  for (let i = 0; i < SOLVER_ITERS; i++) {
    if (!resolveOverlap(a, b)) break;
  }
}

function slide(p: PenBody, dt: number): void {
  if (p.out) {
    p.fallVz += G * dt;
    p.fallZ += p.fallVz * dt;
    p.pos = add(p.pos, scale(p.vel, dt));
    p.angle += p.omega * dt;
    p.vel = scale(p.vel, 0.999);
    return;
  }
  p.pos = add(p.pos, scale(p.vel, dt));
  p.angle += p.omega * dt;
  const speed = len(p.vel);
  const mu = p.spec.friction;
  const drop = mu * G * dt;
  if (speed <= drop) p.vel = v(0, 0);
  else p.vel = scale(p.vel, (speed - drop) / speed);
  const damp = p.spec.angDamp * (p.spec.hex ? 1.8 : 1);
  p.omega *= Math.exp(-damp * dt);
  if (Math.abs(p.omega) < 0.05) p.omega = 0;
}

function fullyOff(p: PenBody, desk: Desk): boolean {
  const { nib, clip } = endpoints(p);
  return (
    (nib.x < 0 && clip.x < 0) ||
    (nib.x > desk.w && clip.x > desk.w) ||
    (nib.y < 0 && clip.y < 0) ||
    (nib.y > desk.d && clip.y > desk.d)
  );
}

export function markOuts(w: World, rules: HouseRules): StepEvent[] {
  const events: StepEvent[] = [];
  for (const p of w.pens) {
    if (p.out) continue;
    const comOff = p.pos.x <= 0 || p.pos.x >= w.desk.w || p.pos.y <= 0 || p.pos.y >= w.desk.d;
    const out = rules.centreOut ? comOff : fullyOff(p, w.desk);
    if (out) {
      p.out = true;
      p.fallVz = 40;
      events.push({ kind: "out", at: copy(p.pos), heavy: true });
    }
  }
  return events;
}

export function stepWorld(w: World, dt: number, rules: HouseRules): StepEvent[] {
  const events: StepEvent[] = [];
  const rel = len(sub(w.pens[0].vel, w.pens[1].vel));
  const minR = Math.min(w.pens[0].spec.radius, w.pens[1].spec.radius);
  const steps = Math.min(12, Math.max(1, Math.ceil((rel * dt) / Math.max(0.25 * minR, 0.08))));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    for (const p of w.pens) slide(p, h);
    const c = collide(w.pens[0], w.pens[1]);
    if (c) {
      events.push(c);
      if (c.kind === "ink") w.stains.push(copy(c.at));
    }
    events.push(...markOuts(w, rules));
  }
  return events;
}

export function pairOut(w: World): "none" | "a" | "b" | "double" {
  const a = w.pens[0].out;
  const b = w.pens[1].out;
  if (a && b) return "double";
  if (a) return "a";
  if (b) return "b";
  return "none";
}

export function defaultSpots(desk: Desk = TEAK): [Vec2, Vec2] {
  return [v(desk.w * 0.22, desk.d * 0.5), v(desk.w * 0.78, desk.d * 0.5)];
}

export function makeWorld(
  specA: PenSpec,
  specB: PenSpec,
  modsA: Mods,
  modsB: Mods,
  desk: Desk = TEAK,
): World {
  const [pa, pb] = defaultSpots(desk);
  return {
    desk,
    pens: [
      makeBody(0, specA, modsA, pa, 0),
      makeBody(1, specB, modsB, pb, Math.PI),
    ],
    stains: [],
  };
}

export function travelIfPower(p: PenBody, power: number): number {
  const v0 = power * p.spec.maxSpeed;
  const a = p.spec.friction * G;
  if (a <= 1e-6) return 1e6;
  return (v0 * v0) / (2 * a);
}
