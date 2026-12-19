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
