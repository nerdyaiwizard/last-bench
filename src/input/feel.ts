import { angleDiffDeg, clamp, wrapDeg } from "../physics/vec2.ts";

/** Full power pull distance in desk cm — longer = easier mid-power control. */
export const PULL_FULL = 32;
/** World grab radius for picking up your pen. */
export const GRAB_R = 12;
/** Start aiming after dragging this far from the bead. */
export const AIM_START = 1.6;
/** Soft assist cone (degrees). Ultra-fine (Shift) disables it. */
export const ASSIST_CONE = 10;
export const ASSIST_STRENGTH = 0.18;

export const STEP_ULTRA = 0.1;
export const STEP_FINE = 0.25;
export const STEP_COARSE = 1.5;

/** Map raw pull 0..1 into a friendlier power curve (more mid-range room). */
export function powerFromPull(raw: number): number {
  const t = clamp(raw, 0, 1);
  return Math.pow(t, 0.72);
}

export function pullFromPointer(distCm: number): number {
  return powerFromPull(distCm / PULL_FULL);
}

/** Soft pull toward a target heading when inside the assist cone. */
export function softAim(aimDeg: number, targetDeg: number, enabled: boolean): number {
  if (!enabled) return wrapDeg(aimDeg);
  const d = angleDiffDeg(targetDeg, aimDeg);
  if (Math.abs(d) > ASSIST_CONE) return wrapDeg(aimDeg);
  return wrapDeg(aimDeg + d * ASSIST_STRENGTH);
}

export function aimStep(ultra: boolean, coarse: boolean): number {
  if (ultra) return STEP_ULTRA;
  if (coarse) return STEP_COARSE;
  return STEP_FINE;
}

/** Charge rate while holding Space: full charge in ~0.85s. */
export const CHARGE_PER_SEC = 1.15;
export const CHARGE_START = 0.12;
