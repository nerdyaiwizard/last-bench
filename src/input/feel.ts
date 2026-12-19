import { angleDiffDeg, clamp, wrapDeg } from "../physics/vec2.ts";
import { COARSE_YAW, FINE_YAW, ULTRA_YAW } from "./command.ts";

/** Full power pull distance in desk cm — longer = easier mid-power control. */
export const PULL_FULL = 32;
/** World grab radius for picking up your pen to place it. */
export const GRAB_R = 12;
/** World grab radius around the yellow contact bead to pull-and-aim. */
export const BEAD_GRAB_R = 3.8;
/** Start aiming after dragging this far from the bead. */
export const AIM_START = 1.2;
/** Soft assist cone (degrees). Ultra-fine (Shift) disables it. */
export const ASSIST_CONE = 10;
export const ASSIST_STRENGTH = 0.18;

export const STEP_ULTRA = ULTRA_YAW;
export const STEP_FINE = FINE_YAW;
export const STEP_COARSE = COARSE_YAW;

/** Map raw pull 0..1 into a friendlier power curve (more mid-range room). */
export function powerFromPull(raw: number): number {
  const t = clamp(raw, 0, 1);
  return Math.pow(t, 0.72);
}

export function pullFromPointer(distCm: number): number {
  if (!Number.isFinite(distCm)) return 0;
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
/** Continuous keyboard aim speed (deg/sec) while holding Left/Right. */
export const KEY_AIM_ULTRA_DPS = 12;
export const KEY_AIM_FINE_DPS = 32;
export const KEY_AIM_COARSE_DPS = 110;
