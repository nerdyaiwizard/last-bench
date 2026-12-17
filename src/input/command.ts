import { clamp, snap, wrapDeg } from "../physics/vec2.ts";

export const FINE_YAW = 0.25;
export const COARSE_YAW = 1;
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

export function snapYaw(deg: number, fine: boolean): number {
  return wrapDeg(snap(deg, fine ? FINE_YAW : COARSE_YAW));
}

export function snapAim(deg: number, fine: boolean): number {
  return wrapDeg(snap(deg, fine ? FINE_YAW : COARSE_YAW));
}

export function cappedPower(power: number, opening: boolean, capOn: boolean): number {
  const p = clamp(power, 0, 1);
  if (opening && capOn) return Math.min(p, OPENING_POWER_CAP);
  return p;
}

export function parseShot(raw: Partial<ShotCommand>): ShotCommand {
  return {
    place: { x: raw.place?.x ?? 0, y: raw.place?.y ?? 0 },
    yawDeg: wrapDeg(raw.yawDeg ?? 0),
    contactT: clampContact(raw.contactT ?? 0.5),
    aimDeg: wrapDeg(raw.aimDeg ?? 0),
    power: clamp(raw.power ?? 0, 0, 1),
  };
}

export function roundTrip(cmd: ShotCommand): ShotCommand {
  return parseShot(JSON.parse(JSON.stringify(cmd)) as ShotCommand);
}
