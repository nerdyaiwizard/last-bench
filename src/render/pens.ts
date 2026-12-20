import { rotateHandlePoint } from "../input/feel.ts";
import { endpoints, FLOOR_Z, type PenBody } from "../physics/world.ts";
import { toScreen, type Cam } from "./camera.ts";

export function drawPen(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  p: PenBody,
  deskW: number,
  deskD: number,
  simClock = 0,
  showRotateHandle = false,
): void {
  const { nib, clip } = endpoints(p);
  const a = toScreen(cam, nib, deskW, deskD);
  const b = toScreen(cam, clip, deskW, deskD);
  const r = Math.max(2, p.spec.radius * cam.s);
  const fallRatio = Math.min(1, p.fallZ / FLOOR_Z);
  const fallOffset = p.fallZ * cam.s * 0.55;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L;
  const uy = dy / L;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Ground shadow (softens and drifts away as pen drops off desk)
  const shX = 2.5 + fallRatio * 10;
  const shY = 3.5 + fallRatio * 18;
  ctx.strokeStyle = `rgba(0,0,0,${p.out ? Math.max(0.1, 0.28 - fallRatio * 0.18) : 0.32})`;
  ctx.lineWidth = r * 2.25;
  ctx.beginPath();
  ctx.moveTo(a.x + shX, a.y + shY);
  ctx.lineTo(b.x + shX, b.y + shY);
  ctx.stroke();

  // Subtle overhang teeter wobble when perched on the lip
  let wobbleX = 0;
  let wobbleY = 0;
  if (!p.out && p.overhang > 0.25) {
    const wAmp = (p.overhang - 0.25) * 1.4;
    const w = Math.sin(simClock * 18) * wAmp;
    wobbleX = -uy * w;
    wobbleY = ux * w;
  }

  ctx.translate(wobbleX, fallOffset + wobbleY);
  ctx.globalAlpha = p.out ? Math.max(0.65, 1 - fallRatio * 0.3) : 1;

  if (p.spec.hex) {
    const startX = p.snapped ? a.x + ux * r * 0.5 : a.x + ux * r * 1.8;
    const startY = p.snapped ? a.y + uy * r * 0.5 : a.y + uy * r * 1.8;
    ctx.strokeStyle = "#2b1b09";
    ctx.lineWidth = r * 2.35;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = p.spec.fill;
    ctx.lineWidth = r * 2.0;
    ctx.stroke();

    ctx.strokeStyle = p.spec.stripe;
    ctx.lineWidth = Math.max(1.2, r * 0.35);
    ctx.stroke();

    if (p.snapped) {
      ctx.fillStyle = "#e7c995";
      ctx.beginPath();
      ctx.moveTo(a.x - uy * r, a.y + ux * r);
      ctx.lineTo(a.x + ux * r * 1.2 - uy * r * 0.3, a.y + uy * r * 1.2 + ux * r * 0.3);
      ctx.lineTo(a.x - ux * r * 0.3, a.y - uy * r * 0.3);
      ctx.lineTo(a.x + ux * r * 1.4 + uy * r * 0.4, a.y + uy * r * 1.4 - ux * r * 0.4);
      ctx.lineTo(a.x + uy * r, a.y - ux * r);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = "#e7c995";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x + ux * r * 2.4 - uy * r, a.y + uy * r * 2.4 + ux * r);
      ctx.lineTo(a.x + ux * r * 2.4 + uy * r, a.y + uy * r * 2.4 - ux * r);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#1f1f24";
      ctx.beginPath();
      ctx.arc(a.x + ux * r * 0.3, a.y + uy * r * 0.3, r * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Ballpoint / gel / metal barrel with crisp outline
    ctx.strokeStyle = "#111";
    ctx.lineWidth = r * 2.25;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = p.spec.fill;
    ctx.lineWidth = r * 1.85;
    ctx.stroke();

    // Inner refill ink window on 045 & Gel Add
    if (p.spec.id === "045" || p.spec.gel) {
      ctx.strokeStyle = p.spec.gel ? "rgba(61,255,176,0.45)" : "rgba(42,98,196,0.38)";
      ctx.lineWidth = Math.max(1.5, r * 0.52);
      ctx.beginPath();
      ctx.moveTo(a.x + dx * 0.16, a.y + dy * 0.16);
      ctx.lineTo(a.x + dx * 0.72, a.y + dy * 0.72);
      ctx.stroke();
    }

    ctx.strokeStyle = p.spec.stripe;
    ctx.lineWidth = r * 0.72;
    ctx.beginPath();
    ctx.moveTo(a.x * 0.35 + b.x * 0.65, a.y * 0.35 + b.y * 0.65);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    // Ribbed grip texture for Gripper
    if (p.spec.id === "gripper") {
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = Math.max(1, r * 0.28);
      for (let g = 0; g < 4; g++) {
        const t = 0.22 + g * 0.055;
        const gx = a.x + dx * t;
        const gy = a.y + dy * t;
        ctx.beginPath();
        ctx.moveTo(gx - uy * r * 0.8, gy + ux * r * 0.8);
        ctx.lineTo(gx + uy * r * 0.8, gy - ux * r * 0.8);
        ctx.stroke();
      }
    }

    // Triangular faceted bevel highlight for Trimax Tank
    if (p.spec.crossSection === "tri") {
      ctx.strokeStyle = "rgba(244, 226, 122, 0.55)";
      ctx.lineWidth = Math.max(1.2, r * 0.34);
      ctx.beginPath();
      ctx.moveTo(a.x + dx * 0.14, a.y + dy * 0.14);
      ctx.lineTo(a.x + dx * 0.86, a.y + dy * 0.86);
      ctx.stroke();
    }

    // Glitter dots for Sparkle Neon
    if (p.spec.id === "sparkle") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
      for (let s = 0; s < 5; s++) {
        const t = 0.18 + s * 0.15;
        ctx.beginPath();
        ctx.arc(a.x + dx * t, a.y + dy * t, Math.max(1, r * 0.22), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Specular sheen along barrel top
    ctx.strokeStyle = p.spec.metal ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.28)";
    ctx.lineWidth = Math.max(1, r * 0.28);
    ctx.beginPath();
    ctx.moveTo(a.x - uy * r * 0.42, a.y + ux * r * 0.42);
    ctx.lineTo(b.x - uy * r * 0.42, b.y + ux * r * 0.42);
    ctx.stroke();
  }

  // Gold fountain nib for Hero Fountain
  if (p.spec.id === "hero" && !p.mods.doubleCap) {
    ctx.fillStyle = "#e0b72f";
    ctx.beginPath();
    ctx.moveTo(a.x - ux * r * 0.8, a.y - uy * r * 0.8);
    ctx.lineTo(a.x + ux * r * 0.9 - uy * r * 0.65, a.y + uy * r * 0.9 + ux * r * 0.65);
    ctx.lineTo(a.x + ux * r * 0.9 + uy * r * 0.65, a.y + uy * r * 0.9 - ux * r * 0.65);
    ctx.closePath();
    ctx.fill();
  }

  // Tape layers
  if (p.mods.tape > 0) {
    ctx.strokeStyle = "#dfd0a0";
    ctx.lineWidth = r * 2.45;
    const t0 = 0.34;
    const t1 = 0.34 + 0.085 * p.mods.tape;
    ctx.beginPath();
    ctx.moveTo(a.x + dx * t0, a.y + dy * t0);
    ctx.lineTo(a.x + dx * t1, a.y + dy * t1);
    ctx.stroke();
  }

  // Rubber band mod
  if (p.mods.rubber) {
    ctx.strokeStyle = "#c84b31";
    ctx.lineWidth = r * 2.35;
    ctx.beginPath();
    ctx.moveTo(a.x + dx * 0.18, a.y + dy * 0.18);
    ctx.lineTo(a.x + dx * 0.24, a.y + dy * 0.24);
    ctx.stroke();
  }

  // Coin inside barrel
  if (p.mods.coin) {
    ctx.fillStyle = "#e0b72f";
    ctx.strokeStyle = "#5c4308";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc((a.x + b.x) / 2, (a.y + b.y) / 2, r * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Clip / cap end
  ctx.fillStyle = p.spec.clip;
  ctx.beginPath();
  ctx.arc(b.x, b.y, r * 1.15, 0, Math.PI * 2);
  ctx.fill();

  if (p.mods.doubleCap) {
    ctx.fillStyle = p.spec.clip;
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(a.x, a.y, r * 1.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = "#222";
    ctx.beginPath();
    ctx.arc(a.x, a.y, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Tactile curved rotate handle just past the clip on active human turn
  if (showRotateHandle && !p.out) {
    const h = toScreen(cam, rotateHandlePoint(p), deskW, deskD);
    ctx.save();
    ctx.strokeStyle = "rgba(143, 208, 255, 0.75)";
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(h.x, h.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#12352a";
    ctx.strokeStyle = "#8fd0ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(h.x, h.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
