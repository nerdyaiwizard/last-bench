import type { KoState } from "../cinema/ko.ts";
import { degToRad, type Vec2 } from "../physics/vec2.ts";

export type OrientationMode = "landscape" | "portrait" | "tabletop";

export interface Cam {
  ox: number;
  oy: number;
  s: number;
  seat: number;
  cx: number;
  cy: number;
  baseDeg: number;
  mode: OrientationMode;
}

export function pickOrientation(w: number, h: number, tabletop: boolean): OrientationMode {
  if (h > w * 1.05) {
    return tabletop ? "tabletop" : "portrait";
  }
  return "landscape";
}

export function layoutCam(
  w: number,
  h: number,
  deskW: number,
  deskD: number,
  seat: number,
  ko: KoState | null,
  hitShake = 0,
  modeOverride?: OrientationMode,
  shakePhase = 0,
): Cam {
  const mode = modeOverride ?? pickOrientation(w, h, false);
  const portraitLike = mode === "portrait" || mode === "tabletop";
  const baseDeg = portraitLike ? -90 : 0;

  let s: number;
  let cx: number;
  let cy: number;
  if (portraitLike) {
    const padX = Math.max(16, w * 0.06);
    const padTop = Math.max(158, h * 0.185);
    const padBot = Math.max(132, h * 0.155);
    s = Math.max(1, Math.min((w - padX * 2) / deskD, (h - padTop - padBot) / deskW));
    cx = w / 2;
    cy = padTop + (h - padTop - padBot) / 2;
  } else {
    const padX = Math.min(w, h) * 0.08;
    const padTop = Math.max(104, h * 0.16);
    const padBot = Math.max(46, h * 0.09);
    s = Math.max(1, Math.min((w - padX * 2) / deskW, (h - padTop - padBot) / deskD));
    cx = w / 2;
    cy = padTop + (h - padTop - padBot) / 2;
  }

  let ox = cx - (deskW * s) / 2;
  let oy = cy - (deskD * s) / 2;

  const totalRad = degToRad(baseDeg) + seat * Math.PI;
  const jx = Math.sin(shakePhase * 71.3 + 0.7);
  const jy = Math.cos(shakePhase * 89.1 + 1.9);

  if (ko) {
    s *= ko.camera.zoom;
    const focus = rotateAroundDesk(ko.camera, deskW, deskD, totalRad);
    ox = w / 2 - focus.x * s + jx * ko.shake * 5;
    oy = h / 2 - focus.y * s + jy * ko.shake * 5;
  } else if (hitShake > 0.01) {
    ox += jx * hitShake * 4;
    oy += jy * hitShake * 4;
  }

  return { ox, oy, s, seat, cx, cy, baseDeg, mode };
}

function rotateAroundDesk(p: Vec2, dw: number, dd: number, rad: number): Vec2 {
  if (Math.abs(rad) < 1e-5) return p;
  const mx = dw / 2;
  const my = dd / 2;
  const dx = p.x - mx;
  const dy = p.y - my;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: mx + dx * c - dy * s, y: my + dx * s + dy * c };
}

export function toScreen(cam: Cam, p: Vec2, deskW: number, deskD: number): Vec2 {
  const totalRad = degToRad(cam.baseDeg) + cam.seat * Math.PI;
  const q = rotateAroundDesk(p, deskW, deskD, totalRad);
  return { x: cam.ox + q.x * cam.s, y: cam.oy + q.y * cam.s };
}

export function toWorld(cam: Cam, p: Vec2, deskW: number, deskD: number): Vec2 {
  const totalRad = degToRad(cam.baseDeg) + cam.seat * Math.PI;
  const q = { x: (p.x - cam.ox) / cam.s, y: (p.y - cam.oy) / cam.s };
  return rotateAroundDesk(q, deskW, deskD, -totalRad);
}
