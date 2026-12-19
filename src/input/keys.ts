import { snapAim, type AimPrecision } from "./command.ts";
import { radToDeg, wrapDeg } from "../physics/vec2.ts";
import { contactPoint, type PenBody } from "../physics/world.ts";

export const KEY_HELP =
  "WASD / drag pen place · pull bead flick · click desk aim · Q/E yaw · ZXC contact · hold Space charge · Enter flick · ←→ aim · ↑↓/1–5 power · V assist · M mute · Esc cancel";

export function defaultAimDeg(
  me: PenBody,
  them: PenBody,
  contactT: number,
  precision: AimPrecision = "fine",
): number {
  const grab = contactPoint(me, contactT);
  const deg = radToDeg(Math.atan2(them.pos.y - grab.y, them.pos.x - grab.x));
  return snapAim(wrapDeg(deg), precision);
}

export function powerNotch(digit: string): number | null {
  if (!/^[1-5]$/.test(digit)) return null;
  return Number(digit) / 5;
}

export const SCROLL_KEYS = new Set([
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Tab",
]);

export const CONTACT_PRESETS: Record<string, number> = {
  KeyZ: 0.08,
  KeyX: 0.5,
  KeyC: 0.92,
};
