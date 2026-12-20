import type { DeskObstacle, DeskZone } from "../desks/arenas.ts";
import { inertiaOf } from "../pens/roster.ts";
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

function closestPointOnAabb(pt: Vec2, rect: DeskObstacle): Vec2 {
  return {
    x: clamp(pt.x, rect.x, rect.x + rect.w),
    y: clamp(pt.y, rect.y, rect.y + rect.h),
  };
}

/** Find closest pair between segment [a, b] and axis-aligned rectangle `obs`. */
export function closestSegAabb(
  a: Vec2,
  b: Vec2,
  obs: DeskObstacle,
): { segPt: Vec2; boxPt: Vec2; dist: number; n: Vec2 } {
  const seg = sub(b, a);
  const segLenSq = dot(seg, seg);
  const candidates = new Set<number>([0, 0.25, 0.5, 0.75, 1]);
  if (segLenSq > 1e-8) {
    for (const cx of [obs.x, obs.x + obs.w]) {
      if (Math.abs(seg.x) > 1e-8) candidates.add(clamp((cx - a.x) / seg.x, 0, 1));
    }
    for (const cy of [obs.y, obs.y + obs.h]) {
      if (Math.abs(seg.y) > 1e-8) candidates.add(clamp((cy - a.y) / seg.y, 0, 1));
    }
  }

  let bestT = 0;
  let bestDist = Infinity;
  let bestBox = closestPointOnAabb(a, obs);

  for (const t of candidates) {
    const p = add(a, scale(seg, t));
    const boxP = closestPointOnAabb(p, obs);
    const d = len(sub(p, boxP));
    if (d < bestDist) {
      bestDist = d;
      bestT = t;
      bestBox = boxP;
    }
  }

  // Refine around bestT with golden-like small neighborhood
  let lo = Math.max(0, bestT - 0.12);
  let hi = Math.min(1, bestT + 0.12);
  for (let i = 0; i < 6; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    const p1 = add(a, scale(seg, m1));
    const p2 = add(a, scale(seg, m2));
    const d1 = len(sub(p1, closestPointOnAabb(p1, obs)));
    const d2 = len(sub(p2, closestPointOnAabb(p2, obs)));
    if (d1 < d2) {
      hi = m2;
      if (d1 < bestDist) {
        bestDist = d1;
        bestT = m1;
        bestBox = closestPointOnAabb(p1, obs);
      }
    } else {
      lo = m1;
      if (d2 < bestDist) {
        bestDist = d2;
        bestT = m2;
        bestBox = closestPointOnAabb(p2, obs);
      }
    }
  }

  const segPt = add(a, scale(seg, bestT));
  let n = norm(sub(segPt, bestBox));
  if (len(n) < 1e-7) {
    // Segment center penetrated inside box: pick nearest box face outward normal
    const left = Math.abs(segPt.x - obs.x);
    const right = Math.abs(obs.x + obs.w - segPt.x);
    const top = Math.abs(segPt.y - obs.y);
    const bot = Math.abs(obs.y + obs.h - segPt.y);
    const m = Math.min(left, right, top, bot);
    n = m === left ? v(-1, 0) : m === right ? v(1, 0) : m === top ? v(0, -1) : v(0, 1);
    bestDist = -m;
  }

  return { segPt, boxPt: bestBox, dist: bestDist, n };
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

  // Push pen outside obstacle along outward normal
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

  // Tangential friction against obstacle surface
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

/** Push an active pen cleanly out of static obstacles during placement. */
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
      const overlap = p.spec.radius + 0.15 - hit.dist;
      if (overlap > 0) {
        p.pos = add(p.pos, scale(hit.n, overlap));
        moved = true;
      }
    }
    if (!moved) break;
  }
}
