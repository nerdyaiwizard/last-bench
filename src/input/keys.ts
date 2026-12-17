import { snapAim, type AimPrecision } from "./command.ts";
import { radToDeg, wrapDeg } from "../physics/vec2.ts";
import { contactPoint, type PenBody } from "../physics/world.ts";

export const KEY_HELP =
  "WASD place · Q/E yaw · [ ] / ZXC contact · Enter aim · hold Space charge · ←→ aim · ↑↓ power · 1–5 · Shift fine · Ctrl coarse · Esc";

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
  const n = Number(digit);
  if (n < 1 || n > 5) return null;
  return n / 5;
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
