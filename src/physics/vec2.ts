export interface Vec2 {
  x: number;
  y: number;
}

export function v(x: number, y: number): Vec2 {
  return { x, y };
}

export function copy(a: Vec2): Vec2 {
  return { x: a.x, y: a.y };
}

export function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(a: Vec2, s: number): Vec2 {
  return { x: a.x * s, y: a.y * s };
}

export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function cross(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

export function crossZ(w: number, r: Vec2): Vec2 {
  return { x: -w * r.y, y: w * r.x };
}

export function len(a: Vec2): number {
  return Math.hypot(a.x, a.y);
}

export function norm(a: Vec2): Vec2 {
  const l = len(a);
  if (l < 1e-9) return { x: 0, y: 0 };
  return { x: a.x / l, y: a.y / l };
}

export function lerp(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

export function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

export function radToDeg(r: number): number {
  return (r * 180) / Math.PI;
}

export function wrapDeg(d: number): number {
  if (!Number.isFinite(d)) return 0;
  const x = d % 360;
  return x < 0 ? x + 360 : x;
}

export function snap(n: number, step: number): number {
  if (!Number.isFinite(n) || !Number.isFinite(step) || step <= 0) return 0;
  return Math.round(n / step) * step;
}

/** Signed shortest difference a - b in (-180, 180]. */
export function angleDiffDeg(a: number, b: number): number {
  let d = wrapDeg(a - b);
  if (d > 180) d -= 360;
  return d;
}
