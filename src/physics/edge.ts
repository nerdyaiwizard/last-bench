import type { Vec2 } from "./vec2.ts";

export interface Desk {
  w: number;
  d: number;
}

export const TEAK: Desk = { w: 100, d: 52 };

export type OutResult = "in" | "out";

export function comOut(com: Vec2, desk: Desk): boolean {
  return com.x <= 0 || com.x >= desk.w || com.y <= 0 || com.y >= desk.d;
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
