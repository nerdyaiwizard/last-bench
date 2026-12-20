import type { ArenaId, DeskArena, DeskObstacle, DeskZone } from "../desks/arenas.ts";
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
import { capsuleManifold, capsuleOverlap, type ContactManifold } from "./capsule.ts";
import { comOut, computeOverhang, segmentIntersectsDesk, TEAK, type Desk } from "./edge.ts";
import { pushOutOfObstacles, resolvePenObstacle, zoneFrictionAt } from "./obstacles.ts";

export const G = 980;
export const REST_V = 2.2;
export const REST_W = 0.4;
export const FLOOR_Z = 38;
export const SNAP_IMPULSE = 640;
export const MAX_STAINS = 48;

export interface Shard {
  pos: Vec2;
  vel: Vec2;
  angle: number;
  omega: number;
  len: number;
  life: number;
  maxLife: number;
  fill: string;
  stripe: string;
}

export interface Spark {
  pos: Vec2;
  vel: Vec2;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface ImpactRing {
  pos: Vec2;
  life: number;
  maxLife: number;
  color: string;
  maxRadius: number;
}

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
  fallPitch: number;
  fallPitchRate: number;
  overhang: number;
  nearSave: boolean;
  out: boolean;
  snapped?: boolean;
}

export interface World {
  arenaId: ArenaId;
  desk: Desk;
  baseFriction: number;
  obstacles: DeskObstacle[];
  zones: DeskZone[];
  pens: [PenBody, PenBody];
  stains: Vec2[];
  shards: Shard[];
  sparks: Spark[];
  rings: ImpactRing[];
}

export interface StepEvent {
  kind: "clack" | "ink" | "out" | "snap" | "teeter";
  at: Vec2;
  heavy: boolean;
  impulse?: number;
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
    fallPitch: 0,
    fallPitchRate: 0,
    overhang: 0,
    nearSave: false,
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
  p.nearSave = false;
  const power = cappedPower(cmd.power, opening, rules.openingCap);
  const aim = degToRad(cmd.aimDeg);
  const dir = v(Math.cos(aim), Math.sin(aim));
  const pt = contactPoint(p, cmd.contactT);
  const a = axis(p.angle);
  const side = v(-a.y, a.x);
  const grab = add(pt, scale(side, (cmd.contactT - 0.5) * 2 * p.spec.radius));

  // Energy-conserving effective-mass flick: center drives cleanly; tip/clip trades linear drive for whip spin.
  const r = sub(grab, p.pos);
  const invM = 1 / p.spec.mass;
  const invI = 1 / inertiaOf(p.spec);
  const rCrossDir = cross(r, dir);
  const effMass = 1 / (invM + rCrossDir * rCrossDir * invI);
  const mag = power * p.spec.maxSpeed * Math.sqrt(p.spec.mass * effMass);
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

function manifold(a: PenBody, b: PenBody): ContactManifold | null {
  const A = endpoints(a);
  const B = endpoints(b);
  return capsuleManifold(A.nib, A.clip, a.spec.radius, B.nib, B.clip, b.spec.radius);
}

const SLOP = 0.02;
const BAUMGARTE = 0.9;
const FRICTION = 0.35;
const SOLVER_ITERS = 6;

function resolveOverlap(a: PenBody, b: PenBody, hit: { n: Vec2; overlap: number }): void {
  const invMa = 1 / a.spec.mass;
  const invMb = 1 / b.spec.mass;
  const corrMag = (Math.max(hit.overlap - SLOP, 0) * BAUMGARTE) / (invMa + invMb);
  if (corrMag <= 0) return;
  a.pos = sub(a.pos, scale(hit.n, corrMag * invMa));
  b.pos = add(b.pos, scale(hit.n, corrMag * invMb));
}

function resolveImpulse(
  a: PenBody,
  b: PenBody,
  n: Vec2,
  pa: Vec2,
  pb: Vec2,
  contactShare: number,
): StepEvent | null {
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
    j = ((-(1 + e) * vn) / denomN) * contactShare;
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
      let jt = (-dot(rel2, t) / denomT) * contactShare;
      const maxF = FRICTION * Math.abs(j);
      jt = clamp(jt, -maxF, maxF);
      const Jt = scale(t, jt);
      applyImpulse(a, pa, scale(Jt, -1));
      applyImpulse(b, pb, Jt);
    }
  }
  const imp = Math.abs(j);
  if (imp <= 1e-3) return null;
  const heavy = imp > 40;
  const ink = (a.spec.gel || b.spec.gel) && heavy;
  return {
    kind: ink ? "ink" : "clack",
    at: lerp(pa, pb, 0.5),
    heavy,
    impulse: imp,
  };
}

function collide(a: PenBody, b: PenBody): StepEvent | null {
  if (a.out || b.out) return null;
  let best: StepEvent | null = null;
  for (let i = 0; i < SOLVER_ITERS; i++) {
    const m = manifold(a, b);
    if (!m) break;
    const share = 1 / m.contacts.length;
    let totalImp = 0;
    let heavy = false;
    let ink = false;
    let sumX = 0;
    let sumY = 0;
    let hitCount = 0;
    for (const c of m.contacts) {
      const ev = resolveImpulse(a, b, m.n, c.pa, c.pb, share);
      if (ev) {
        totalImp += ev.impulse ?? 0;
        heavy = heavy || ev.heavy;
        ink = ink || ev.kind === "ink";
        sumX += ev.at.x;
        sumY += ev.at.y;
        hitCount += 1;
      }
    }
    if (totalImp > 1e-3 && (!best || totalImp > (best.impulse ?? 0))) {
      const hitAt = hitCount > 0 ? v(sumX / hitCount, sumY / hitCount) : m.contacts[0]!.pa;
      best = { kind: ink ? "ink" : "clack", at: hitAt, heavy: heavy || totalImp > 40, impulse: totalImp };
    }
    resolveOverlap(a, b, m);
  }
  return best;
}

export function separatePens(w: World): void {
  const [a, b] = w.pens;
  for (let i = 0; i < SOLVER_ITERS; i++) {
    const m = manifold(a, b);
    if (!m) break;
    resolveOverlap(a, b, m);
  }
}

/** During placement, only displace the active pen so players cannot shove the opponent's pen or embed in obstacles. */
export function separatePensForPlacement(w: World, activeId: 0 | 1): void {
  const active = w.pens[activeId];
  const other = w.pens[activeId === 0 ? 1 : 0];
  const margin = active.spec.length * 0.35;
  active.pos = clampToHalf(active.pos, activeId, w.desk, margin);
  if (!other.out) {
    for (let i = 0; i < SOLVER_ITERS; i++) {
      const m = manifold(active, other);
      if (!m) break;
      const push = Math.max(m.overlap - SLOP, 0);
      if (push <= 0) break;
      active.pos = sub(active.pos, scale(m.n, push));
      active.pos = clampToHalf(active.pos, activeId, w.desk, margin);
    }
  }
  if (w.obstacles.length > 0) {
    pushOutOfObstacles(active, endpoints, w.obstacles);
    active.pos = {
      x: clamp(active.pos.x, margin, w.desk.w - margin),
      y: clamp(active.pos.y, margin, w.desk.d - margin),
    };
  }
}

function slide(p: PenBody, dt: number, frictionScale = 1): void {
  if (p.out) {
    if (p.fallZ >= FLOOR_Z && p.fallVz > 0) {
      p.fallZ = FLOOR_Z;
      p.fallVz = -p.fallVz * 0.25;
      if (Math.abs(p.fallVz) < 12) p.fallVz = 0;
      p.vel = scale(p.vel, 0.4);
      p.omega *= 0.4;
      p.fallPitchRate *= 0.25;
    } else if (p.fallZ < FLOOR_Z || p.fallVz < 0) {
      p.fallVz += G * dt;
      p.fallZ = Math.min(FLOOR_Z, p.fallZ + p.fallVz * dt);
      p.fallPitch = Math.min(1.35, p.fallPitch + p.fallPitchRate * dt);
    }
    p.pos = add(p.pos, scale(p.vel, dt));
    p.angle += p.omega * dt;
    const airDrag = Math.exp(-0.4 * dt);
    p.vel = scale(p.vel, airDrag);
    p.omega *= airDrag;
    return;
  }
  p.pos = add(p.pos, scale(p.vel, dt));
  p.angle += p.omega * dt;

  // Anisotropic friction: lengthwise sliding uses mu; lateral rolling uses mu * rollGrip.
  const a = axis(p.angle);
  const perp = v(-a.y, a.x);
  const vPar = dot(p.vel, a);
  const vPerp = dot(p.vel, perp);
  const mu = p.spec.friction * frictionScale;
  const dropPar = mu * G * dt;
  const dropPerp = mu * p.spec.rollGrip * G * dt;
  const nextPar = Math.abs(vPar) <= dropPar ? 0 : vPar - Math.sign(vPar) * dropPar;
  const nextPerp = Math.abs(vPerp) <= dropPerp ? 0 : vPerp - Math.sign(vPerp) * dropPerp;
  p.vel = add(scale(a, nextPar), scale(perp, nextPerp));

  const crossMult = p.spec.crossSection === "hex" ? 1.8 : p.spec.crossSection === "tri" ? 1.4 : 1;
  const damp = p.spec.angDamp * crossMult * Math.max(0.75, Math.min(1.5, frictionScale));
  p.omega *= Math.exp(-damp * dt);
  if (Math.abs(p.omega) < 0.05) p.omega = 0;
}

function fullyOff(p: PenBody, desk: Desk): boolean {
  const { nib, clip } = endpoints(p);
  return !segmentIntersectsDesk(nib, clip, desk);
}

export function markOuts(w: World, rules: HouseRules): StepEvent[] {
  const events: StepEvent[] = [];
  for (const p of w.pens) {
    if (p.out) continue;
    const { nib, clip } = endpoints(p);
    const ov = computeOverhang(nib, clip, p.pos, w.desk);
    const prevOverhang = p.overhang;
    p.overhang = ov.ratio;
    const out = rules.centreOut ? comOut(p.pos, w.desk) : fullyOff(p, w.desk);
    if (out) {
      p.out = true;
      p.overhang = 1;
      p.fallVz = 40;
      p.fallPitchRate = 3.6;
      events.push({ kind: "out", at: copy(p.pos), heavy: true });
    } else if (prevOverhang <= 0.25 && ov.ratio > 0.25) {
      events.push({ kind: "teeter", at: copy(p.pos), heavy: false });
    }
  }
  return events;
}

/** Apply snapped-stub geometry to a Hex Pencil without spawning shard VFX (for persistent match damage). */
export function applyHexStub(p: PenBody): void {
  if (!p.spec.hex || p.snapped) return;
  const stubLen = Math.max(8.5, p.spec.length * 0.58);
  p.snapped = true;
  p.spec = {
    ...p.spec,
    length: stubLen,
    mass: Math.max(3.2, p.spec.mass * 0.68),
    comOffset: p.spec.comOffset * 0.5,
  };
}

function snapHexPencil(p: PenBody, hitAt: Vec2, w: World, impulse: number): StepEvent | null {
  if (!p.spec.hex || p.snapped) return null;
  const oldLen = p.spec.length;
  const stubLen = Math.max(8.5, oldLen * 0.58);
  const brokenLen = Math.max(2.5, oldLen - stubLen);
  const { nib } = endpoints(p);
  applyHexStub(p);
  const a = axis(p.angle);
  const perp = v(-a.y, a.x);
  const sideSign = dot(sub(hitAt, p.pos), perp) >= 0 ? -1 : 1;
  w.shards.push({
    pos: copy(nib),
    vel: add(scale(a, -45), scale(perp, sideSign * 55)),
    angle: p.angle,
    omega: sideSign * 16,
    len: brokenLen,
    life: 0,
    maxLife: 1.4,
    fill: p.spec.fill,
    stripe: p.spec.stripe,
  });
  return { kind: "snap", at: copy(hitAt), heavy: true, impulse };
}

function spawnBurst(
  w: World,
  at: Vec2,
  count: number,
  color: string,
  speed: number,
  maxRadius: number,
): void {
  if (w.sparks.length > 64) w.sparks.splice(0, w.sparks.length - 48);
  const phaseSeed = (at.x * 13.7 + at.y * 7.3) % (Math.PI * 2);
  for (let i = 0; i < count; i++) {
    const jitter = ((i * 7) % 5) * 0.08 - 0.16;
    const theta = phaseSeed + (Math.PI * 2 * i) / count + jitter;
    const spd = speed * (0.65 + ((i * 3) % 5) * 0.12);
    w.sparks.push({
      pos: copy(at),
      vel: v(Math.cos(theta) * spd, Math.sin(theta) * spd),
      life: 0,
      maxLife: 0.22 + ((i * 2) % 4) * 0.04,
      color,
      size: 1.6 + (i % 3) * 0.45,
    });
  }
  if (w.rings.length > 12) w.rings.shift();
  w.rings.push({
    pos: copy(at),
    life: 0,
    maxLife: 0.28,
    color,
    maxRadius,
  });
}

function stepEffects(w: World, dt: number): void {
  for (let i = w.shards.length - 1; i >= 0; i--) {
    const sh = w.shards[i]!;
    sh.life += dt;
    if (sh.life >= sh.maxLife) {
      w.shards.splice(i, 1);
      continue;
    }
    sh.pos = add(sh.pos, scale(sh.vel, dt));
    sh.angle += sh.omega * dt;
    const drag = Math.exp(-3.2 * dt);
    sh.vel = scale(sh.vel, drag);
    sh.omega *= drag;
  }
  for (let i = w.sparks.length - 1; i >= 0; i--) {
    const sp = w.sparks[i]!;
    sp.life += dt;
    if (sp.life >= sp.maxLife) {
      w.sparks.splice(i, 1);
      continue;
    }
    sp.pos = add(sp.pos, scale(sp.vel, dt));
    sp.vel = scale(sp.vel, Math.exp(-5.5 * dt));
  }
  for (let i = w.rings.length - 1; i >= 0; i--) {
    const ring = w.rings[i]!;
    ring.life += dt;
    if (ring.life >= ring.maxLife) {
      w.rings.splice(i, 1);
    }
  }
}

export interface StepWorldOptions {
  emitVfx?: boolean;
}

export function stepWorld(
  w: World,
  dt: number,
  rules: HouseRules,
  opts: StepWorldOptions = {},
): StepEvent[] {
  const emitVfx = opts.emitVfx !== false;
  const events: StepEvent[] = [];
  if (emitVfx) stepEffects(w, dt);
  const relLin = len(sub(w.pens[0].vel, w.pens[1].vel));
  const maxIndSpeed =
    w.obstacles.length > 0 ? Math.max(len(w.pens[0].vel), len(w.pens[1].vel)) : 0;
  const tipSpeed =
    Math.abs(w.pens[0].omega) * w.pens[0].spec.length * 0.5 +
    Math.abs(w.pens[1].omega) * w.pens[1].spec.length * 0.5;
  const maxSweepSpeed = Math.max(relLin, maxIndSpeed) + tipSpeed;
  const minR = Math.min(w.pens[0].spec.radius, w.pens[1].spec.radius);
  const steps = Math.min(24, Math.max(1, Math.ceil((maxSweepSpeed * dt) / Math.max(0.25 * minR, 0.08))));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    for (const p of w.pens) {
      const fScale = w.baseFriction * (w.zones.length > 0 ? zoneFrictionAt(w.zones, p.pos) : 1);
      slide(p, h, fScale);
    }
    if (w.obstacles.length > 0) {
      for (const p of w.pens) {
        if (p.out) continue;
        for (const obs of w.obstacles) {
          const { nib, clip } = endpoints(p);
          const obsEv = resolvePenObstacle(p, nib, clip, obs);
          if (obsEv) {
            events.push(obsEv);
            if (emitVfx && obsEv.heavy) spawnBurst(w, obsEv.at, 6, "#d7dde4", 28, 4.4);
          }
        }
      }
    }
    const c = collide(w.pens[0], w.pens[1]);
    if (c && w.obstacles.length > 0) {
      for (const p of w.pens) {
        if (!p.out) pushOutOfObstacles(p, endpoints, w.obstacles);
      }
    }
    if (c) {
      events.push(c);
      if (emitVfx) {
        if (c.kind === "ink") {
          if (w.stains.length >= MAX_STAINS) w.stains.shift();
          w.stains.push(copy(c.at));
          spawnBurst(w, c.at, 10, "#4a8dff", 38, 6.5);
        } else if (c.heavy) {
          spawnBurst(w, c.at, 8, "#f4e27a", 34, 5.2);
        } else if ((c.impulse ?? 0) > 12) {
          spawnBurst(w, c.at, 4, "#fff2c6", 20, 3.0);
        }
      }
      if (rules.hexSnap && (c.impulse ?? 0) >= SNAP_IMPULSE) {
        for (const p of w.pens) {
          const snapEv = snapHexPencil(p, c.at, w, c.impulse ?? 0);
          if (snapEv) {
            events.push(snapEv);
            if (emitVfx) spawnBurst(w, c.at, 14, "#e7c995", 56, 8.5);
          }
        }
      }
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

function isArena(d: Desk | DeskArena): d is DeskArena {
  return "id" in d && "obstacles" in d;
}

export function makeWorld(
  specA: PenSpec,
  specB: PenSpec,
  modsA: Mods,
  modsB: Mods,
  deskOrArena: Desk | DeskArena = TEAK,
): World {
  const desk: Desk = { w: deskOrArena.w, d: deskOrArena.d };
  const [pa, pb] = defaultSpots(desk);
  const arena = isArena(deskOrArena) ? deskOrArena : null;
  return {
    arenaId: arena?.id ?? "teak",
    desk,
    baseFriction: arena?.baseFriction ?? 1,
    obstacles: arena ? arena.obstacles.map((o) => ({ ...o })) : [],
    zones: arena ? arena.zones.map((z) => ({ ...z })) : [],
    pens: [
      makeBody(0, specA, modsA, pa, 0),
      makeBody(1, specB, modsB, pb, Math.PI),
    ],
    stains: [],
    shards: [],
    sparks: [],
    rings: [],
  };
}

export function travelIfPower(p: PenBody, power: number): number {
  const v0 = power * p.spec.maxSpeed;
  const a = p.spec.friction * G;
  if (a <= 1e-6) return 1e6;
  return (v0 * v0) / (2 * a);
}
