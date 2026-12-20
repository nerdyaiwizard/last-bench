import type { DeskObstacle, DeskZone } from "../desks/arenas.ts";
import { inertiaOf } from "../pens/roster.ts";
import { closestSegSeg } from "./capsule.ts";
import { add, clamp, cross, crossZ, dot, len, norm, scale, sub, v, type Vec2 } from "./vec2.ts";
import type { PenBody, StepEvent } from "./world.ts";

/** Return friction multiplier for the zone containing `pos` (1 if outside all zones). */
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

  // Check if either endpoint lies inside the box or any edge crosses the segment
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
      // Segment crosses right through the box without endpoints inside: compute MTV at midpoint of overlap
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

  // Strictly outside: minimum distance over 4 edges + 2 endpoints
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

  const invM = 1 / p.spec.mass;
  const invI = 1 / inertiaOf(p.spec);
  const rn = cross(r, hit.n);
  const denomN = invM + rn * rn * invI;
  if (denomN <= 1e-12) return null;

  const e = Math.min(0.92, Math.max(p.spec.restitution, obs.restitution));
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
      const muObs = obs.kind === "eraser" ? 0.55 : 0.18;
      const jt = clamp(-dot(vp2, t) / denomT, -muObs * Math.abs(j), muObs * Math.abs(j));
      const Jt = scale(t, jt);
      p.vel = add(p.vel, scale(Jt, invM));
      p.omega += cross(r, Jt) * invI;
    }
  }

  const imp = Math.abs(j);
  if (imp <= 2) return null;
  return { kind: "clack", at: hit.boxPt, heavy: imp > 45, impulse: imp };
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
