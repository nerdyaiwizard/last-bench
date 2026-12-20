import type { Vec2 } from "./vec2.ts";

export interface Desk {
  w: number;
  d: number;
}

export const TEAK: Desk = { w: 100, d: 52 };

export function comOut(com: Vec2, desk: Desk): boolean {
  return com.x <= 0 || com.x >= desk.w || com.y <= 0 || com.y >= desk.d;
}

/** Liang–Barsky segment-vs-AABB test: true if any part of segment [a,b] lies inside the desk. */
export function segmentIntersectsDesk(a: Vec2, b: Vec2, desk: Desk): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const checks: [number, number][] = [
    [-dx, a.x],
    [dx, desk.w - a.x],
    [-dy, a.y],
    [dy, desk.d - a.y],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

/** Distance from a point inside the desk along unit direction `dir` to the nearest lip. */
export function rayToDeskDist(origin: Vec2, dir: Vec2, desk: Desk): number {
  let best = Infinity;
  if (dir.x > 1e-9) best = Math.min(best, (desk.w - origin.x) / dir.x);
  else if (dir.x < -1e-9) best = Math.min(best, -origin.x / dir.x);
  if (dir.y > 1e-9) best = Math.min(best, (desk.d - origin.y) / dir.y);
  else if (dir.y < -1e-9) best = Math.min(best, -origin.y / dir.y);
  return Math.max(0, Number.isFinite(best) ? best : 0);
}

export function classifyPair(
  a: Vec2,
  b: Vec2,
  desk: Desk,
): "none" | "a" | "b" | "double" {
  const ao = comOut(a, desk);
  const bo = comOut(b, desk);
  if (ao && bo) return "double";
  if (ao) return "a";
  if (bo) return "b";
  return "none";
}

/** Half-over the lip with COM still on the wood is still in. */
export function hangingIn(com: Vec2, tip: Vec2, desk: Desk): boolean {
  return !comOut(com, desk) && comOut(tip, desk);
}

export interface OverhangInfo {
  ratio: number;
  edgeNormal: Vec2;
  tipOut: boolean;
}

/** Measure how precariously a pen hangs off any desk lip while its COM stays on the wood. */
export function computeOverhang(nib: Vec2, clip: Vec2, com: Vec2, desk: Desk): OverhangInfo {
  const normalFor = (p: Vec2): Vec2 => {
    if (p.x < 0) return { x: -1, y: 0 };
    if (p.x > desk.w) return { x: 1, y: 0 };
    if (p.y < 0) return { x: 0, y: -1 };
    if (p.y > desk.d) return { x: 0, y: 1 };
    return { x: 0, y: 0 };
  };
  if (comOut(com, desk)) {
    return { ratio: 1, edgeNormal: normalFor(com), tipOut: true };
  }
  const segLen = Math.hypot(clip.x - nib.x, clip.y - nib.y);
  if (segLen < 1e-6) return { ratio: 0, edgeNormal: { x: 0, y: 0 }, tipOut: false };
  const dx = clip.x - nib.x;
  const dy = clip.y - nib.y;
  let t0 = 0;
  let t1 = 1;
  const checks: [number, number][] = [
    [-dx, nib.x],
    [dx, desk.w - nib.x],
    [-dy, nib.y],
    [dy, desk.d - nib.y],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return { ratio: 1, edgeNormal: normalFor(nib), tipOut: true };
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
    }
  }
  if (t0 > t1) return { ratio: 1, edgeNormal: normalFor(nib), tipOut: true };
  const outsideFrac = Math.max(0, t0) + Math.max(0, 1 - t1);
  if (outsideFrac <= 1e-4) {
    return { ratio: 0, edgeNormal: { x: 0, y: 0 }, tipOut: false };
  }
  const outTip = t0 > 1 - t1 ? nib : clip;
  // An un-tipped pen can hang up to ~50% of its length; normalize 0..0.5 -> 0..1
  const ratio = Math.min(0.99, outsideFrac / 0.5);
  return { ratio, edgeNormal: normalFor(outTip), tipOut: true };
}
