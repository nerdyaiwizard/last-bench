import type { PenBody } from "../physics/world.ts";
import { v } from "../physics/vec2.ts";
import { toScreen, type Cam } from "./camera.ts";

let teakCache: { key: string; canvas: HTMLCanvasElement } | null = null;

function paintTeakSurface(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  s: number,
): void {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, "#cc964e");
  g.addColorStop(0.45, "#a56a32");
  g.addColorStop(1, "#74441a");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Wood grain lines
  ctx.strokeStyle = "rgba(65,26,6,0.16)";
  ctx.lineWidth = 1.25;
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    const yy = y + 10 + (h / 12) * i + Math.sin(i * 2.1) * 5;
    ctx.moveTo(x, yy);
    ctx.bezierCurveTo(x + w * 0.25, yy + 8, x + w * 0.6, yy - 7, x + w, yy + 3);
    ctx.stroke();
  }

  // Warm afternoon window sunbeam across desk
  const sun = ctx.createLinearGradient(x, y, x + w * 0.72, y + h * 0.85);
  sun.addColorStop(0, "rgba(255,244,204,0.16)");
  sun.addColorStop(0.5, "rgba(255,244,204,0.04)");
  sun.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(x, y, w, h);

  // Subtle carved bench graffiti
  ctx.fillStyle = "rgba(40,16,4,0.13)";
  ctx.font = `${Math.max(10, h * 0.045)}px "Comic Sans MS", "Segoe Print", cursive`;
  ctx.fillText("Raju  +  Meena", x + w * 0.08, y + h * 0.2);
  ctx.fillText("8-B last bench", x + w * 0.62, y + h * 0.82);

  // Warm vignette bevel on teak edges
  const edgeGlow = ctx.createLinearGradient(x, y, x, y + h);
  edgeGlow.addColorStop(0, "rgba(255,235,200,0.14)");
  edgeGlow.addColorStop(0.08, "rgba(255,235,200,0)");
  edgeGlow.addColorStop(0.92, "rgba(0,0,0,0)");
  edgeGlow.addColorStop(1, "rgba(0,0,0,0.16)");
  ctx.fillStyle = edgeGlow;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // Outer carved desk border
  const bw = Math.max(3, s * 0.45);
  ctx.strokeStyle = "#46260d";
  ctx.lineWidth = bw;
  ctx.strokeRect(x + bw * 0.5, y + bw * 0.5, w - bw, h - bw);
  ctx.strokeStyle = "rgba(255,220,170,0.22)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + bw + 1, y + bw + 1, w - bw * 2 - 2, h - bw * 2 - 2);

  // Midline chalk dash
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 8]);
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + 6);
  ctx.lineTo(x + w / 2, y + h - 6);
  ctx.stroke();
  ctx.setLineDash([]);
}

function getTeakCanvas(w: number, h: number, s: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);
  const pw = Math.max(1, Math.round(w * dpr));
  const ph = Math.max(1, Math.round(h * dpr));
  const key = `${pw}x${ph}@${dpr}`;
  if (teakCache && teakCache.key === key) return teakCache.canvas;
  const off = document.createElement("canvas");
  off.width = pw;
  off.height = ph;
  const octx = off.getContext("2d");
  if (!octx) return null;
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  paintTeakSurface(octx, 0, 0, w, h, s);
  teakCache = { key, canvas: off };
  return off;
}

export function drawDesk(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  dw: number,
  dd: number,
  pens: readonly PenBody[],
  simClock: number,
): void {
  const corners = [
    toScreen(cam, v(0, 0), dw, dd),
    toScreen(cam, v(dw, 0), dw, dd),
    toScreen(cam, v(dw, dd), dw, dd),
    toScreen(cam, v(0, dd), dw, dd),
  ];

  // Floor drop shadow beneath the desk
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(corners[0]!.x + 10, corners[0]!.y + 18);
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i]!.x + 10, corners[i]!.y + 18);
  ctx.closePath();
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fill();
  ctx.restore();

  const center = toScreen(cam, v(dw / 2, dd / 2), dw, dd);
  const w = dw * cam.s;
  const h = dd * cam.s;
  const cached = getTeakCanvas(w, h, cam.s);
  const totalRad = (cam.baseDeg * Math.PI) / 180 + cam.seat * Math.PI;
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(totalRad);
  if (cached) {
    ctx.drawImage(cached, -w / 2, -h / 2, w, h);
  } else {
    paintTeakSurface(ctx, -w / 2, -h / 2, w, h, cam.s);
  }

  // Danger lip highlight when a pen teeters on the edge
  const maxOverhang = Math.max(...pens.map((p) => (p.out ? 0 : p.overhang)));
  if (maxOverhang > 0.22) {
    const pulse = 0.22 + 0.14 * Math.sin(simClock * 10);
    ctx.strokeStyle = `rgba(226, 59, 46, ${pulse * Math.min(1, maxOverhang)})`;
    ctx.lineWidth = Math.max(3, cam.s * 0.45);
    ctx.strokeRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
  }
  ctx.restore();

  // Gentle floating afternoon chalk dust motes (deterministic from simClock)
  ctx.save();
  ctx.fillStyle = "rgba(255, 248, 220, 0.14)";
  for (let i = 0; i < 8; i++) {
    const mx = ((i * 19.3 + simClock * (0.9 + (i % 3) * 0.25)) % dw);
    const my = ((i * 11.7 + Math.sin(simClock * 0.7 + i) * 3.5 + dd) % dd);
    const pt = toScreen(cam, v(mx, my), dw, dd);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.2 + (i % 2) * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
