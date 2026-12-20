import { add, angleDiffDeg, clamp, scale, v, wrapDeg, type Vec2 } from "../physics/vec2.ts";
import { endpoints, type PenBody } from "../physics/world.ts";
import { COARSE_YAW, FINE_YAW, ULTRA_YAW } from "./command.ts";

/** Full power pull distance in desk cm — longer = easier mid-power control. */
export const PULL_FULL = 32;
/** Comfortable pull distance for floating pull-anywhere mobile/desktop slingshot. */
export const PULL_ANYWHERE_FULL = 24;
/** World grab radius for picking up your pen to place it. */
export const GRAB_R = 12;
/** World grab radius around the yellow contact bead to pull-and-aim. */
export const BEAD_GRAB_R = 3.8;
/** World grab radius around the yaw rotate handle just past the clip end. */
export const ROTATE_GRAB_R = 3.4;
/** Dragging back inside this radius cancels the shot instead of firing. */
export const CANCEL_PULL_DIST = 2.0;
/** Minimum swipe speed (cm/s) for direct-flick swipe mode. */
export const SWIPE_MIN_SPEED = 24;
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

export function pullFromPointer(distCm: number, fullCm = PULL_FULL): number {
  if (!Number.isFinite(distCm) || fullCm <= 0) return 0;
  return powerFromPull(distCm / fullCm);
}

/** World position of the curved yaw rotate handle just past the clip end. */
export function rotateHandlePoint(pen: PenBody): Vec2 {
  const { clip } = endpoints(pen);
  const a = v(Math.cos(pen.angle), Math.sin(pen.angle));
  return add(clip, scale(a, 2.4));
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
