import { add, clamp, dot, len, norm, scale, sub, v, type Vec2 } from "./vec2.ts";

export interface SegHit {
  pa: Vec2;
  pb: Vec2;
  dist: number;
  crossed: boolean;
}

/** Closest points on two finite segments. Handles crossing in 2D. */
export function closestSegSeg(p1: Vec2, q1: Vec2, p2: Vec2, q2: Vec2): SegHit {
  const d1 = sub(q1, p1);
  const d2 = sub(q2, p2);
  const r = sub(p1, p2);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  const EPS = 1e-10;
  let s: number;
  let t: number;
  if (a <= EPS && e <= EPS) {
    return { pa: p1, pb: p2, dist: len(sub(p1, p2)), crossed: false };
  }
  if (a <= EPS) {
    s = 0;
    t = clamp(f / e, 0, 1);
  } else {
    const c = dot(d1, r);
    if (e <= EPS) {
      t = 0;
      s = clamp(-c / a, 0, 1);
    } else {
      const b = dot(d1, d2);
      const denom = a * e - b * b;
      s = Math.abs(denom) > 1e-6 * a * e ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  const pa = add(p1, scale(d1, s));
  const pb = add(p2, scale(d2, t));
  const dist = len(sub(pa, pb));
  const crossed = segmentsCross(p1, q1, p2, q2);
  return { pa, pb, dist: crossed ? 0 : dist, crossed };
}

function orient(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSeg(a: Vec2, b: Vec2, c: Vec2): boolean {
  return (
    Math.min(a.x, b.x) - 1e-9 <= c.x &&
    c.x <= Math.max(a.x, b.x) + 1e-9 &&
    Math.min(a.y, b.y) - 1e-9 <= c.y &&
    c.y <= Math.max(a.y, b.y) + 1e-9
  );
}

export function segmentsCross(p1: Vec2, q1: Vec2, p2: Vec2, q2: Vec2): boolean {
  const o1 = orient(p1, q1, p2);
  const o2 = orient(p1, q1, q2);
  const o3 = orient(p2, q2, p1);
  const o4 = orient(p2, q2, q1);
  const eps = 1e-9;
  if (Math.abs(o1) <= eps && onSeg(p1, q1, p2)) return true;
  if (Math.abs(o2) <= eps && onSeg(p1, q1, q2)) return true;
  if (Math.abs(o3) <= eps && onSeg(p2, q2, p1)) return true;
  if (Math.abs(o4) <= eps && onSeg(p2, q2, q1)) return true;
  return o1 * o2 < 0 && o3 * o4 < 0;
}

export function capsuleOverlap(
  nibA: Vec2,
  clipA: Vec2,
  rA: number,
  nibB: Vec2,
  clipB: Vec2,
  rB: number,
): { n: Vec2; overlap: number; pa: Vec2; pb: Vec2 } | null {
  const hit = closestSegSeg(nibA, clipA, nibB, clipB);
  const minD = rA + rB;
  if (!hit.crossed && hit.dist >= minD - 1e-6) return null;
  let n: Vec2;
  if (hit.crossed || hit.dist < 1e-7) {
    const midA = add(nibA, scale(sub(clipA, nibA), 0.5));
    const midB = add(nibB, scale(sub(clipB, nibB), 0.5));
    n = norm(sub(midB, midA));
    if (len(n) < 1e-8) {
      const axis = sub(clipA, nibA);
      n = norm(v(-axis.y, axis.x));
      if (len(n) < 1e-8) n = v(1, 0);
    }
    // Use the minimal push along normal n from the crossing point toward B's closest endpoint projection.
    const overlap = minD + Math.max(rA, rB) * 0.25;
    return { n, overlap, pa: hit.pa, pb: hit.pb };
  }
  n = norm(sub(hit.pb, hit.pa));
  if (len(n) < 1e-8) n = v(1, 0);
  return { n, overlap: minD - hit.dist, pa: hit.pa, pb: hit.pb };
}

export interface ContactManifold {
  n: Vec2;
  overlap: number;
  contacts: Array<{ pa: Vec2; pb: Vec2 }>;
}

/** 1- or 2-point contact manifold; splits parallel broadside contacts to avoid seesaw chatter. */
export function capsuleManifold(
  nibA: Vec2,
  clipA: Vec2,
  rA: number,
  nibB: Vec2,
  clipB: Vec2,
  rB: number,
): ContactManifold | null {
  const base = capsuleOverlap(nibA, clipA, rA, nibB, clipB, rB);
  if (!base) return null;
  const dirA = sub(clipA, nibA);
  const dirB = sub(clipB, nibB);
  const lenA = len(dirA);
  const lenB = len(dirB);
  if (lenA < 1e-6 || lenB < 1e-6) {
    return { n: base.n, overlap: base.overlap, contacts: [{ pa: base.pa, pb: base.pb }] };
  }
  const uA = scale(dirA, 1 / lenA);
  const uB = scale(dirB, 1 / lenB);
  if (Math.abs(dot(uA, uB)) <= 0.96) {
    return { n: base.n, overlap: base.overlap, contacts: [{ pa: base.pa, pb: base.pb }] };
  }

  const a0 = dot(nibA, uA);
  const a1 = dot(clipA, uA);
  const b0 = dot(nibB, uA);
  const b1 = dot(clipB, uA);
  const lo = Math.max(Math.min(a0, a1), Math.min(b0, b1));
  const hi = Math.min(Math.max(a0, a1), Math.max(b0, b1));
  if (hi - lo <= 0.6) {
    return { n: base.n, overlap: base.overlap, contacts: [{ pa: base.pa, pb: base.pb }] };
  }

  const pointOnSeg = (p: Vec2, q: Vec2, sVal: number): Vec2 => {
    const p0 = dot(p, uA);
    const p1 = dot(q, uA);
    const denom = p1 - p0;
    const t = Math.abs(denom) < 1e-8 ? 0.5 : clamp((sVal - p0) / denom, 0, 1);
    return add(p, scale(sub(q, p), t));
  };

  const cLo = { pa: pointOnSeg(nibA, clipA, lo), pb: pointOnSeg(nibB, clipB, lo) };
  const cHi = { pa: pointOnSeg(nibA, clipA, hi), pb: pointOnSeg(nibB, clipB, hi) };
  const maxReach = rA + rB + 0.1;
  const contacts = [cLo, cHi].filter((c) => len(sub(c.pb, c.pa)) <= maxReach);
  if (contacts.length < 2) {
    return { n: base.n, overlap: base.overlap, contacts: [{ pa: base.pa, pb: base.pb }] };
  }
  return {
    n: base.n,
    overlap: base.overlap,
    contacts,
  };
}
