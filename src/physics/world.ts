import type { ArenaId, DeskArena, DeskObstacle, DeskZone } from "../desks/arenas.ts";
import {
  abilityRankForLevel,
  COMMON_GROUND_LEVEL,
  inertiaOf,
  resolveArchetypeForLevel,
  resolvePenSpec,
  type AbilityId,
  type AbilityRank,
  type PenArchetypeId,
  type PenLevel,
  type PenSpec,
} from "../pens/roster.ts";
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
export const HERO_SPILL_IMPULSE = 220;
export const MAX_STAINS = 48;
export const MAX_DYNAMIC_ZONES = 2;

const SKIP_DURATION = [0, 0.22, 0.28, 0.34] as const;
const SKIP_FRICTION_MULT = [1, 0.75, 0.68, 0.62] as const;
const HEX_CHIP_LOSS = [0, 0.08, 0.06, 0.04] as const;
const HEX_LIP_MARGIN = [0, 0.08, 0.12, 0.16] as const;
const SWEET_SPOT_BOOST = [0, 0.1, 0.14, 0.18] as const;
const STICTION_MULT = [1, 1.45, 1.65, 1.85] as const;
const GEL_SMEAR_MULT = [1, 0.74, 0.7, 0.66] as const;
const INERTIA_BRACE_REDUCTION = [0, 0.08, 0.12, 0.16] as const;
const EXTENDED_LEVER_BOOST = [0, 0.08, 0.12, 0.16] as const;
const HERO_SPILL_MULT = [1, 0.72, 0.68, 0.64] as const;

export interface DynamicZone extends DeskZone {
  turnsLeft: number;
  source: "gel" | "hero";
  ownerId: 0 | 1;
}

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
  level: PenLevel;
  archetype: PenArchetypeId;
  abilityRank: AbilityRank;
  /** Reset on each shot (Resonance Ping, Hero Capillary Spill guard) */
  abilityUsedThisTurn: boolean;
  /** Reset each round (Skip-Skid 1x/rd) */
  skipUsedThisRound: boolean;
  /** Seconds remaining for Skip-Skid low-drag burst */
  skipTimer: number;
  /** Reset each round (Hex Splinter Guard 1x/rd) */
  crackAbsorbed: boolean;
  /** Visual hairline fracture state on Hex Pencil */
  hairlineCracked: boolean;
  /** Guard so a single heavy impact creates at most 1 Hero ink spill per shot */
  heroSpillUsedThisTurn: boolean;
  /** Seconds remaining for crisp ability aura VFX */
  abilityPulse: number;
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
  dynamicZones: DynamicZone[];
  zoneSeq: number;
  pens: [PenBody, PenBody];
  stains: Vec2[];
  shards: Shard[];
  sparks: Spark[];
  rings: ImpactRing[];
}

export interface StepEvent {
  kind: "clack" | "ink" | "out" | "snap" | "teeter" | "ability";
  at: Vec2;
  heavy: boolean;
  impulse?: number;
  ability?: AbilityId;
  label?: string;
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

export function barrelTAt(p: PenBody, pt: Vec2): number {
  const { nib } = endpoints(p);
  const a = axis(p.angle);
  return clamp(dot(sub(pt, nib), a) / Math.max(1e-6, p.spec.length), 0, 1);
}

export function makeBody(
  id: 0 | 1,
  spec: PenSpec,
  pos: Vec2,
  angle: number,
  level: PenLevel = COMMON_GROUND_LEVEL,
  archetype: PenArchetypeId = "neutral",
): PenBody {
  const resolvedArch = resolveArchetypeForLevel(archetype, level);
  const live = resolvePenSpec(spec, level, resolvedArch);
  return {
    id,
    spec: live,
    level,
    archetype: resolvedArch,
    abilityRank: abilityRankForLevel(level),
    abilityUsedThisTurn: false,
    skipUsedThisRound: false,
    skipTimer: 0,
    crackAbsorbed: false,
    hairlineCracked: false,
    heroSpillUsedThisTurn: false,
    abilityPulse: 0,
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

export function pushDynamicZone(w: World, zone: Omit<DynamicZone, "id">): void {
  const clampedX = clamp(zone.x, 0, Math.max(0, w.desk.w - zone.w));
  const clampedY = clamp(zone.y, 0, Math.max(0, w.desk.d - zone.h));
  w.zoneSeq += 1;
  w.dynamicZones.push({
    ...zone,
    id: `dyn-${zone.source}-${w.zoneSeq}`,
    x: clampedX,
    y: clampedY,
  });
  while (w.dynamicZones.length > MAX_DYNAMIC_ZONES) {
    w.dynamicZones.shift();
  }
}

export function expireDynamicZones(w: World): void {
  for (let i = w.dynamicZones.length - 1; i >= 0; i--) {
    const z = w.dynamicZones[i]!;
    z.turnsLeft -= 1;
    if (z.turnsLeft <= 0) {
      w.dynamicZones.splice(i, 1);
    }
  }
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
  p.abilityUsedThisTurn = false;
  p.heroSpillUsedThisTurn = false;
  p.skipTimer = 0;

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

  // Max-Tip Sniper: Extended Lever boosts rotational whip coupling on off-center flicks.
  let torqueMult = 1;
  if (p.spec.id === "maxtip" && p.abilityRank > 0 && Math.abs(cmd.contactT - 0.5) >= 0.3) {
    torqueMult = 1 + EXTENDED_LEVER_BOOST[p.abilityRank];
    p.abilityPulse = 0.55;
  }

  // Stick 10: Skip-Skid triggers once per round (preferentially on opening or first flick).
  if (p.spec.id === "stick10" && p.abilityRank > 0 && !p.skipUsedThisRound) {
    p.skipUsedThisRound = true;
    p.skipTimer = SKIP_DURATION[p.abilityRank];
    p.abilityPulse = Math.max(p.abilityPulse, 0.55);
  }

  applyImpulse(p, grab, scale(dir, mag), torqueMult);
}

/**
 * Apply shot-launch desk-state abilities (Gel Add Lubricant Arc).
 * Shared identically by match.fire() and simulatePreview().
 */
export function applyLaunchAbilities(w: World, p: PenBody, cmd: ShotCommand): StepEvent | null {
  if (p.spec.id === "gel" && p.abilityRank > 0 && Math.abs(cmd.contactT - 0.5) >= 0.25) {
    const aim = degToRad(cmd.aimDeg);
    const zw = 10;
    const zh = 4.2;
    const cx = p.pos.x + Math.cos(aim) * 5;
    const cy = p.pos.y + Math.sin(aim) * 5;
    pushDynamicZone(w, {
      kind: "slick",
      label: "Gel Slick",
      x: cx - zw / 2,
      y: cy - zh / 2,
      w: zw,
      h: zh,
      mult: GEL_SMEAR_MULT[p.abilityRank],
      turnsLeft: 2,
      source: "gel",
      ownerId: p.id,
    });
    p.abilityPulse = 0.55;
    return {
      kind: "ability",
      at: copy(p.pos),
      heavy: false,
      ability: "lubricant_arc",
      label: "LUBRICANT ARC!",
    };
  }
  if (p.spec.id === "stick10" && p.skipTimer > 0) {
    return {
      kind: "ability",
      at: copy(p.pos),
      heavy: false,
      ability: "skip_skid",
      label: "SKIP-SKID!",
    };
  }
  if (p.spec.id === "maxtip" && p.abilityRank > 0 && Math.abs(cmd.contactT - 0.5) >= 0.3) {
    return {
      kind: "ability",
      at: copy(p.pos),
      heavy: false,
      ability: "extended_lever",
      label: "EXTENDED LEVER!",
    };
  }
  return null;
}

function applyImpulse(p: PenBody, point: Vec2, J: Vec2, torqueMult = 1): void {
  const invM = 1 / p.spec.mass;
  const invI = 1 / inertiaOf(p.spec);
  const r = sub(point, p.pos);
  p.vel = add(p.vel, scale(J, invM));
  p.omega += cross(r, J) * invI * torqueMult;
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
const FRICTION = 0.26;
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

  const tA = barrelTAt(a, pa);
  const tB = barrelTAt(b, pb);

  // 045 Classic: Sweet-Spot Knock — pure central impact increases elastic transfer.
  let sweetRank: AbilityRank = 0;
  if (a.spec.id === "045" && a.abilityRank > 0 && Math.abs(tB - 0.5) < 0.14) {
    sweetRank = Math.max(sweetRank, a.abilityRank) as AbilityRank;
  }
  if (b.spec.id === "045" && b.abilityRank > 0 && Math.abs(tA - 0.5) < 0.14) {
    sweetRank = Math.max(sweetRank, b.abilityRank) as AbilityRank;
  }

  // Steel Clone: Inertia Brace — stationary steel damps central micro-dinks.
  let scaleA = 1;
  let scaleB = 1;
  let braced = false;
  if (a.spec.id === "metal" && a.abilityRank > 0 && len(a.vel) < 2 && Math.abs(tA - 0.5) < 0.2) {
    scaleA = 1 - INERTIA_BRACE_REDUCTION[a.abilityRank];
    braced = true;
  }
  if (b.spec.id === "metal" && b.abilityRank > 0 && len(b.vel) < 2 && Math.abs(tB - 0.5) < 0.2) {
    scaleB = 1 - INERTIA_BRACE_REDUCTION[b.abilityRank];
    braced = true;
  }

  let j = 0;
  if (vn < 0 && denomN > 1e-12) {
    let e = Math.sqrt(a.spec.restitution * b.spec.restitution);
    if (sweetRank > 0) {
      e = Math.min(0.92, e * (1 + SWEET_SPOT_BOOST[sweetRank]));
    }
    j = ((-(1 + e) * vn) / denomN) * contactShare;
    const Jn = scale(n, j);
    applyImpulse(a, pa, scale(Jn, -scaleA));
    applyImpulse(b, pb, scale(Jn, scaleB));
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
      applyImpulse(a, pa, scale(Jt, -scaleA));
      applyImpulse(b, pb, scale(Jt, scaleB));
    }
  }
  const imp = Math.abs(j);
  if (imp <= 1e-3) return null;
  const heavy = imp > 40;
  const ink = (a.spec.gel || b.spec.gel) && heavy;
  let ability: AbilityId | undefined;
  let label: string | undefined;
  if (sweetRank > 0 && imp > 15) {
    ability = "sweet_spot";
    label = "SWEET SPOT!";
    if (a.spec.id === "045" && a.abilityRank > 0 && Math.abs(tB - 0.5) < 0.14) a.abilityPulse = 0.45;
    if (b.spec.id === "045" && b.abilityRank > 0 && Math.abs(tA - 0.5) < 0.14) b.abilityPulse = 0.45;
  } else if (braced && imp > 12) {
    ability = "inertia_brace";
    label = "INERTIA BRACE!";
    if (scaleA < 1) a.abilityPulse = 0.45;
    if (scaleB < 1) b.abilityPulse = 0.45;
  }
  return {
    kind: ink ? "ink" : "clack",
    at: lerp(pa, pb, 0.5),
    heavy,
    impulse: imp,
    ability,
    label,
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
    let ability: AbilityId | undefined;
    let label: string | undefined;
    for (const c of m.contacts) {
      const ev = resolveImpulse(a, b, m.n, c.pa, c.pb, share);
      if (ev) {
        totalImp += ev.impulse ?? 0;
        heavy = heavy || ev.heavy;
        ink = ink || ev.kind === "ink";
        if (!ability && ev.ability) {
          ability = ev.ability;
          label = ev.label;
        }
        sumX += ev.at.x;
        sumY += ev.at.y;
        hitCount += 1;
      }
    }
    if (totalImp > 1e-3 && (!best || totalImp > (best.impulse ?? 0))) {
      const hitAt = hitCount > 0 ? v(sumX / hitCount, sumY / hitCount) : m.contacts[0]!.pa;
      best = {
        kind: ink ? "ink" : "clack",
        at: hitAt,
        heavy: heavy || totalImp > 40,
        impulse: totalImp,
        ability,
        label,
      };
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

function slide(p: PenBody, dt: number, desk: Desk, frictionScale = 1): void {
  if (p.abilityPulse > 0) p.abilityPulse = Math.max(0, p.abilityPulse - dt);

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

  let effScale = frictionScale;
  const spd = len(p.vel);
  // Real dry wood-grain static transition: crisp final bite at low sliding speed.
  if (spd < 16) {
    effScale *= 1 + 0.5 * (1 - spd / 16);
  }
  // Stick 10: Skip-Skid cuts drag cleanly during early low-mass glide window.
  if (p.skipTimer > 0 && p.abilityRank > 0) {
    effScale *= SKIP_FRICTION_MULT[p.abilityRank];
    p.skipTimer = Math.max(0, p.skipTimer - dt);
  }
  // Gripper: Stiction Plant spikes static brake grip near desk lip at low slip speed.
  if (p.spec.id === "gripper" && p.abilityRank > 0) {
    const edgeDist = Math.min(p.pos.x, desk.w - p.pos.x, p.pos.y, desk.d - p.pos.y);
    if (edgeDist <= 8 && spd < 38) {
      effScale *= STICTION_MULT[p.abilityRank];
      p.abilityPulse = Math.max(p.abilityPulse, 0.2);
    }
  }

  // Real edge fulcrum gravity pull when a large portion of the barrel overhangs thin air.
  const endPts = endpoints(p);
  const ov = computeOverhang(endPts.nib, endPts.clip, p.pos, desk);
  if (ov.ratio > 0.44 && dot(p.vel, ov.edgeNormal) >= -8) {
    let lipPull = G * 0.08 * (ov.ratio - 0.44);
    if (p.spec.id === "gripper" && p.abilityRank > 0) lipPull *= 0.35;
    p.vel = add(p.vel, scale(ov.edgeNormal, lipPull * dt));
  }

  p.pos = add(p.pos, scale(p.vel, dt));
  p.angle += p.omega * dt;

  // Anisotropic friction: lengthwise sliding uses mu; lateral rolling uses mu * rollGrip.
  const a = axis(p.angle);
  const perp = v(-a.y, a.x);
  const vPar = dot(p.vel, a);
  const vPerp = dot(p.vel, perp);
  const mu = p.spec.friction * effScale;
  const dropPar = mu * G * dt;
  const dropPerp = mu * p.spec.rollGrip * G * dt;
  const nextPar = Math.abs(vPar) <= dropPar ? 0 : vPar - Math.sign(vPar) * dropPar;
  const nextPerp = Math.abs(vPerp) <= dropPerp ? 0 : vPerp - Math.sign(vPerp) * dropPerp;
  p.vel = add(scale(a, nextPar), scale(perp, nextPerp));

  const crossMult = p.spec.crossSection === "hex" ? 1.8 : p.spec.crossSection === "tri" ? 1.4 : 1;
  const damp = p.spec.angDamp * crossMult * Math.max(0.75, Math.min(1.5, effScale));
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

    let out: boolean;
    if (rules.centreOut) {
      if (p.spec.id === "hex" && p.abilityRank > 0) {
        // Hex Pencil: flat faces raise effective overhang tip-over margin.
        const margin = p.spec.length * 0.5 * HEX_LIP_MARGIN[p.abilityRank];
        out =
          p.pos.x < -margin ||
          p.pos.x > w.desk.w + margin ||
          p.pos.y < -margin ||
          p.pos.y > w.desk.d + margin;
      } else {
        out = comOut(p.pos, w.desk);
      }
    } else {
      out = fullyOff(p, w.desk);
    }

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

  // Hex Pencil: Splinter Guard absorbs the first >= SNAP_IMPULSE hit per round as a hairline crack.
  if (p.abilityRank > 0 && !p.crackAbsorbed) {
    const loss = HEX_CHIP_LOSS[p.abilityRank];
    p.crackAbsorbed = true;
    p.hairlineCracked = true;
    p.abilityPulse = 0.7;
    p.spec = {
      ...p.spec,
      length: Math.max(10, p.spec.length * (1 - loss)),
      mass: Math.max(3.6, p.spec.mass * (1 - loss * 0.75)),
    };
    return {
      kind: "ability",
      at: copy(hitAt),
      heavy: true,
      impulse,
      ability: "splinter_guard",
      label: "SPLINTER GUARD!",
    };
  }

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
      let fScale = w.baseFriction;
      if (w.zones.length > 0) fScale *= zoneFrictionAt(w.zones, p.pos);
      if (w.dynamicZones.length > 0) fScale *= zoneFrictionAt(w.dynamicZones, p.pos);
      slide(p, h, w.desk, fScale);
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
      // Hero Fountain: Capillary Spill drops a dynamic ink slick beneath the struck pen.
      if ((c.impulse ?? 0) > HERO_SPILL_IMPULSE) {
        for (const p of w.pens) {
          if (p.spec.id === "hero" && p.abilityRank > 0 && !p.heroSpillUsedThisTurn) {
            const other = w.pens[p.id === 0 ? 1 : 0];
            p.heroSpillUsedThisTurn = true;
            p.abilityPulse = 0.6;
            const zw = 10;
            const zh = 6;
            pushDynamicZone(w, {
              kind: "slick",
              label: "Ink Spill",
              x: other.pos.x - zw / 2,
              y: other.pos.y - zh / 2,
              w: zw,
              h: zh,
              mult: HERO_SPILL_MULT[p.abilityRank],
              turnsLeft: 2,
              source: "hero",
              ownerId: p.id,
            });
            events.push({
              kind: "ability",
              at: copy(other.pos),
              heavy: true,
              impulse: c.impulse,
              ability: "capillary_spill",
              label: "CAPILLARY SPILL!",
            });
          }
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
  deskOrArena: Desk | DeskArena = TEAK,
  levelA: PenLevel = COMMON_GROUND_LEVEL,
  levelB: PenLevel = COMMON_GROUND_LEVEL,
  archA: PenArchetypeId = "neutral",
  archB: PenArchetypeId = "neutral",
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
    dynamicZones: [],
    zoneSeq: 0,
    pens: [
      makeBody(0, specA, pa, 0, levelA, archA),
      makeBody(1, specB, pb, Math.PI, levelB, archB),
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
