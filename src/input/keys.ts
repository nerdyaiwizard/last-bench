import { snapAim } from "./command.ts";
import { radToDeg, wrapDeg } from "../physics/vec2.ts";
import { contactPoint, type PenBody } from "../physics/world.ts";

export const KEY_HELP = [
  "WASD place",
  "Q/E yaw",
  "[ ] contact",
  "Enter aim",
  "← → aim",
  "↑ ↓ power",
  "1–5 power",
  "Space flick",
  "Shift fine 0.25°",
  "Esc cancel / skip KO",
].join(" · ");

export function defaultAimDeg(me: PenBody, them: PenBody, contactT: number, fine: boolean): number {
  const grab = contactPoint(me, contactT);
  const deg = radToDeg(Math.atan2(them.pos.y - grab.y, them.pos.x - grab.x));
  return snapAim(wrapDeg(deg), fine);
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
