import type { DeskObstacle, DeskZone } from "../desks/arenas.ts";
import { inertiaOf } from "../pens/roster.ts";
import { closestSegSeg } from "./capsule.ts";
import { add, clamp, cross, crossZ, dot, len, norm, scale, sub, v, type Vec2 } from "./vec2.ts";
import type { PenBody, StepEvent } from "./world.ts";

const RAIL_GLIDE_MU_MULT = [1, 0.7, 0.55, 0.4] as const;
const RAIL_GLIDE_TANG_BOOST = [0, 0.1, 0.14, 0.18] as const;
const RESONANCE_PING_BOOST = [0, 0.08, 0.12, 0.16] as const;

/** Return friction multiplier for all zones containing `pos` (1 if outside all zones). */
export function zoneFrictionAt(zones: readonly DeskZone[], pos: Vec2): number {
  let mult = 1;
  for (const z of zones) {
    if (pos.x >= z.x && pos.x <= z.x + z.w && pos.y >= z.y && pos.y <= z.y + z.h) {
      mult *= z.mult;
    }
  }
  return mult;
}

function pointInsideAabb(pt: Vec2, obs: DeskObstacle): boolean {
  return pt.x >= obs.x && pt.x <= obs.x + obs.w && pt.y >= obs.y && pt.y <= obs.y + obs.h;
}

function closestPointOnAabb(pt: Vec2, rect: DeskObstacle): Vec2 {
  return {
    x: clamp(pt.x, rect.x, rect.x + rect.w),
    y: clamp(pt.y, rect.y, rect.y + rect.h),
  };
}

function mtvNormalForPoint(pt: Vec2, obs: DeskObstacle): { n: Vec2; depth: number } {
  const left = Math.max(0, pt.x - obs.x);
  const right = Math.max(0, obs.x + obs.w - pt.x);
  const top = Math.max(0, pt.y - obs.y);
  const bot = Math.max(0, obs.y + obs.h - pt.y);
  const m = Math.min(left, right, top, bot);
  const n = m === left ? v(-1, 0) : m === right ? v(1, 0) : m === top ? v(0, -1) : v(0, 1);
  return { n, depth: m };
}

/** Exact closed-form closest pair between finite segment [a, b] and AABB `obs`. */
export function closestSegAabb(
  a: Vec2,
  b: Vec2,
  obs: DeskObstacle,
): { segPt: Vec2; boxPt: Vec2; dist: number; n: Vec2 } {
  const c00 = v(obs.x, obs.y);
  const c10 = v(obs.x + obs.w, obs.y);
  const c11 = v(obs.x + obs.w, obs.y + obs.h);
  const c01 = v(obs.x, obs.y + obs.h);
  const edges: [Vec2, Vec2][] = [
    [c00, c10],
    [c10, c11],
    [c11, c01],
    [c01, c00],
  ];

  const mid = scale(add(a, b), 0.5);
  const insidePts = [a, b, mid].filter((p) => pointInsideAabb(p, obs));
  if (insidePts.length > 0) {
    let bestPt = insidePts[0]!;
    let bestMtv = mtvNormalForPoint(bestPt, obs);
    for (const p of insidePts) {
      const mtv = mtvNormalForPoint(p, obs);
      if (mtv.depth > bestMtv.depth) {
        bestMtv = mtv;
        bestPt = p;
      }
    }
    return {
      segPt: bestPt,
      boxPt: add(bestPt, scale(bestMtv.n, bestMtv.depth)),
      dist: -bestMtv.depth,
      n: bestMtv.n,
    };
  }

  for (const [e0, e1] of edges) {
    const hit = closestSegSeg(a, b, e0, e1);
    if (hit.crossed) {
      const mtv = mtvNormalForPoint(hit.pa, obs);
      const boxCenter = v(obs.x + obs.w / 2, obs.y + obs.h / 2);
      const outN = norm(sub(mid, boxCenter));
      const n = len(outN) > 1e-6 ? outN : mtv.n;
      return {
        segPt: hit.pa,
        boxPt: hit.pb,
        dist: -Math.max(0.2, mtv.depth),
        n,
      };
    }
  }

  let bestDist = Infinity;
  let bestSeg = a;
  let bestBox = closestPointOnAabb(a, obs);

  for (const [e0, e1] of edges) {
    const hit = closestSegSeg(a, b, e0, e1);
    if (hit.dist < bestDist) {
      bestDist = hit.dist;
      bestSeg = hit.pa;
      bestBox = hit.pb;
    }
  }
  for (const ep of [a, b]) {
    const bp = closestPointOnAabb(ep, obs);
    const d = len(sub(ep, bp));
    if (d < bestDist) {
      bestDist = d;
      bestSeg = ep;
      bestBox = bp;
    }
  }

  let n = norm(sub(bestSeg, bestBox));
  if (len(n) < 1e-7) n = v(0, -1);
  return { segPt: bestSeg, boxPt: bestBox, dist: bestDist, n };
}

/** Resolve rigid-body capsule collision against a static desk obstacle. */
export function resolvePenObstacle(
  p: PenBody,
  nib: Vec2,
  clip: Vec2,
  obs: DeskObstacle,
): StepEvent | null {
  if (p.out) return null;
  const hit = closestSegAabb(nib, clip, obs);
  const overlap = p.spec.radius - hit.dist;
  if (overlap <= 0) return null;

  p.pos = add(p.pos, scale(hit.n, overlap));

  const r = sub(hit.segPt, p.pos);
  const vp = add(p.vel, crossZ(p.omega, r));
  const vn = dot(vp, hit.n);
  if (vn >= 0) return null;

  const inertia = inertiaOf(p.spec);
  const invM = 1 / p.spec.mass;
  const invI = 1 / inertia;
  const rn = cross(r, hit.n);
  const denomN = invM + rn * rn * invI;
  if (denomN <= 1e-12) return null;

  const preKE = 0.5 * p.spec.mass * dot(p.vel, p.vel) + 0.5 * inertia * p.omega * p.omega;

  let e = Math.min(0.92, Math.max(p.spec.restitution, obs.restitution));
  let triggeredAbility: StepEvent["ability"];
  let triggeredLabel: string | undefined;

  // Sparkle Neon: Resonance Ping — 1st obstacle bounce per flick gains restitution
  if (p.spec.id === "sparkle" && p.abilityRank > 0 && !p.abilityUsedThisTurn) {
    e = Math.min(0.94, e + RESONANCE_PING_BOOST[p.abilityRank]);
    p.abilityUsedThisTurn = true;
    p.abilityPulse = 0.55;
    triggeredAbility = "resonance_ping";
    triggeredLabel = "RESONANCE PING!";
  }

  const j = (-(1 + e) * vn) / denomN;
  const Jn = scale(hit.n, j);
  p.vel = add(p.vel, scale(Jn, invM));
  p.omega += cross(r, Jn) * invI;

  const vp2 = add(p.vel, crossZ(p.omega, r));
  const tang = sub(vp2, scale(hit.n, dot(vp2, hit.n)));
  const tLen = len(tang);
  if (tLen > 1e-8) {
    const t = scale(tang, 1 / tLen);
    const rt = cross(r, t);
    const denomT = invM + rt * rt * invI;
    if (denomT > 1e-12) {
      let muObs = obs.kind === "eraser" ? 0.55 : 0.18;
      // Trimax Tank: Rail-Glide Bank — triangular rail glides cleanly along flat bumpers
      if (p.spec.id === "trimax" && p.abilityRank > 0) {
        muObs *= RAIL_GLIDE_MU_MULT[p.abilityRank];
      }
      const jt = clamp(-dot(vp2, t) / denomT, -muObs * Math.abs(j), muObs * Math.abs(j));
      const Jt = scale(t, jt);
      p.vel = add(p.vel, scale(Jt, invM));
      p.omega += cross(r, Jt) * invI;

      if (p.spec.id === "trimax" && p.abilityRank > 0 && Math.abs(dot(p.vel, t)) > 2) {
        const boost = RAIL_GLIDE_TANG_BOOST[p.abilityRank];
        const vNorm = dot(p.vel, hit.n);
        const vTang = dot(p.vel, t) * (1 + boost);
        const candVel = add(scale(hit.n, vNorm), scale(t, vTang));
        const candKE = 0.5 * p.spec.mass * dot(candVel, candVel) + 0.5 * inertia * p.omega * p.omega;
        if (candKE <= preKE * 1.0001) {
          p.vel = candVel;
        } else {
          // Energy-safe clamp: never create free kinetic energy on an obstacle bank.
          const rotKE = 0.5 * inertia * p.omega * p.omega;
          const linBudget = Math.max(0, preKE - rotKE);
          const maxLinSpeed = Math.sqrt((2 * linBudget) / p.spec.mass);
          const candLen = len(candVel);
          if (candLen > 1e-6) p.vel = scale(candVel, Math.min(1, maxLinSpeed / candLen));
        }
        p.abilityPulse = 0.45;
        if (!triggeredAbility) {
          triggeredAbility = "rail_glide";
          triggeredLabel = "RAIL GLIDE!";
        }
      }
    }
  }

  const imp = Math.abs(j);
  if (imp <= 2) return null;
  return {
    kind: "clack",
    at: hit.boxPt,
    heavy: imp > 45,
    impulse: imp,
    ability: triggeredAbility,
    label: triggeredLabel,
  };
}

/** Push an active pen cleanly out of static obstacles during placement or post-collision. */
export function pushOutOfObstacles(
  p: PenBody,
  getEnds: (body: PenBody) => { nib: Vec2; clip: Vec2 },
  obstacles: readonly DeskObstacle[],
): void {
  for (let iter = 0; iter < 4; iter++) {
    let moved = false;
    for (const obs of obstacles) {
      const { nib, clip } = getEnds(p);
      const hit = closestSegAabb(nib, clip, obs);
      const overlap = p.spec.radius + 0.08 - hit.dist;
      if (overlap > 0) {
        p.pos = add(p.pos, scale(hit.n, overlap));
        moved = true;
      }
    }
    if (!moved) break;
  }
}
