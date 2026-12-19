import { clamp, snap, wrapDeg } from "../physics/vec2.ts";

export const FINE_YAW = 0.25;
export const ULTRA_YAW = 0.1;
export const COARSE_YAW = 1.5;
export const OPENING_POWER_CAP = 0.42;

export interface ShotCommand {
  place: { x: number; y: number };
  yawDeg: number;
  contactT: number;
  aimDeg: number;
  power: number;
}

export function clampContact(t: number): number {
  return clamp(t, 0, 1);
}

export type AimPrecision = "ultra" | "fine" | "coarse";

export function stepForPrecision(precision: AimPrecision | boolean = "fine"): number {
  if (precision === true || precision === "fine") return FINE_YAW;
  if (precision === "ultra") return ULTRA_YAW;
  return COARSE_YAW;
}

function snapAngle(deg: number, precision: AimPrecision | boolean = "fine"): number {
  return wrapDeg(snap(deg, stepForPrecision(precision)));
}

export function snapYaw(deg: number, precision: AimPrecision | boolean = "fine"): number {
  return snapAngle(deg, precision);
}

export function snapAim(deg: number, precision: AimPrecision | boolean = "fine"): number {
  return snapAngle(deg, precision);
}

export function cappedPower(power: number, opening: boolean, capOn: boolean): number {
  const p = clamp(power, 0, 1);
  if (opening && capOn) return Math.min(p, OPENING_POWER_CAP);
  return p;
}

function finiteOr(n: unknown, fallback: number): number {
  return typeof n === "number" && Number.isFinite(n) ? n : fallback;
}

export function parseShot(raw: Partial<ShotCommand>): ShotCommand {
  return {
    place: {
      x: finiteOr(raw.place?.x, 0),
      y: finiteOr(raw.place?.y, 0),
    },
    yawDeg: wrapDeg(finiteOr(raw.yawDeg, 0)),
    contactT: clampContact(finiteOr(raw.contactT, 0.5)),
    aimDeg: wrapDeg(finiteOr(raw.aimDeg, 0)),
    power: clamp(finiteOr(raw.power, 0), 0, 1),
  };
}

export function roundTrip(cmd: ShotCommand): ShotCommand {
  return parseShot(JSON.parse(JSON.stringify(cmd)) as ShotCommand);
}
