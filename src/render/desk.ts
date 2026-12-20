import { arenaById, type ArenaId, type DeskArena, type DeskObstacle, type DeskZone } from "../desks/arenas.ts";
import type { PenBody } from "../physics/world.ts";
import { v } from "../physics/vec2.ts";
import { toScreen, type Cam } from "./camera.ts";

let deskCache: { key: string; canvas: HTMLCanvasElement } | null = null;

function paintZones(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sx: number,
  sy: number,
  zones: readonly DeskZone[],
): void {
  for (const z of zones) {
    const zx = x + z.x * sx;
    const zy = y + z.y * sy;
    const zw = z.w * sx;
    const zh = z.h * sy;
    ctx.save();
    if (z.kind === "felt") {
      ctx.fillStyle = "rgba(26, 98, 56, 0.72)";
      ctx.fillRect(zx, zy, zw, zh);
      ctx.strokeStyle = "rgba(234, 217, 168, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(zx + 2, zy + 2, zw - 4, zh - 4);
      ctx.setLineDash([]);
    } else if (z.kind === "chalk") {
      ctx.fillStyle = "rgba(240, 236, 220, 0.22)";
      ctx.fillRect(zx, zy, zw, zh);
      ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
      for (let i = 0; i < 14; i++) {
        ctx.beginPath();
        ctx.arc(zx + ((i * 29) % 100) * 0.01 * zw, zy + ((i * 47) % 100) * 0.01 * zh, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const g = ctx.createRadialGradient(
        zx + zw * 0.45,
        zy + zh * 0.45,
        2,
        zx + zw * 0.5,
        zy + zh * 0.5,
        Math.max(zw, zh) * 0.65,
      );
      g.addColorStop(0, "rgba(155, 215, 255, 0.26)");
      g.addColorStop(1, "rgba(120, 190, 240, 0.06)");
      ctx.fillStyle = g;
      ctx.fillRect(zx, zy, zw, zh);
      ctx.strokeStyle = "rgba(190, 232, 255, 0.28)";
      ctx.lineWidth = 1;
      ctx.strokeRect(zx, zy, zw, zh);
    }
    ctx.restore();
  }
}

function paintObstacles(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sx: number,
  sy: number,
  obstacles: readonly DeskObstacle[],
): void {
  for (const obs of obstacles) {
    const ox = x + obs.x * sx;
    const oy = y + obs.y * sy;
    const ow = obs.w * sx;
    const oh = obs.h * sy;
    ctx.save();
    // Drop shadow
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.fillRect(ox + 2.5, oy + 3.5, ow, oh);

    if (obs.kind === "scale") {
      const sg = ctx.createLinearGradient(ox, oy, ox + ow, oy + oh);
      sg.addColorStop(0, "#cfd6df");
      sg.addColorStop(0.5, "#eef2f6");
      sg.addColorStop(1, "#9aa4b2");
      ctx.fillStyle = sg;
      ctx.fillRect(ox, oy, ow, oh);
      ctx.strokeStyle = "#36414f";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox, oy, ow, oh);
      // Ruler tick marks
      ctx.strokeStyle = "#2b3542";
      ctx.lineWidth = 1;
      const ticks = 10;
      for (let t = 1; t < ticks; t++) {
        const ty = oy + (oh * t) / ticks;
        const len = t % 2 === 0 ? ow * 0.48 : ow * 0.28;
        ctx.beginPath();
        ctx.moveTo(ox, ty);
        ctx.lineTo(ox + len, ty);
        ctx.stroke();
      }
    } else {
      // Classic two-tone rubber eraser
      ctx.fillStyle = "#f2efe9";
      ctx.fillRect(ox, oy, ow, oh);
      ctx.fillStyle = "#2b62c4";
      ctx.fillRect(ox + ow * 0.42, oy, ow * 0.58, oh);
      ctx.strokeStyle = "#1c1f24";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox, oy, ow, oh);
    }
    ctx.restore();
  }
}

function paintArenaSurface(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  s: number,
  arena: DeskArena,
): void {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, arena.palette.top);
  g.addColorStop(0.45, arena.palette.mid);
  g.addColorStop(1, arena.palette.bot);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.strokeStyle = arena.palette.grain;
  ctx.lineWidth = 1.25;
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    const yy = y + 10 + (h / 12) * i + Math.sin(i * 2.1) * 5;
    ctx.moveTo(x, yy);
    ctx.bezierCurveTo(x + w * 0.25, yy + 8, x + w * 0.6, yy - 7, x + w, yy + 3);
    ctx.stroke();
  }

  const sun = ctx.createLinearGradient(x, y, x + w * 0.72, y + h * 0.85);
  sun.addColorStop(0, "rgba(255,244,204,0.14)");
  sun.addColorStop(0.5, "rgba(255,244,204,0.04)");
  sun.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(x, y, w, h);

  if (arena.id !== "lab") {
    ctx.fillStyle = "rgba(40,16,4,0.13)";
    ctx.font = `${Math.max(10, h * 0.045)}px "Comic Sans MS", "Segoe Print", cursive`;
    ctx.fillText("Raju  +  Meena", x + w * 0.08, y + h * 0.2);
    ctx.fillText("8-B last bench", x + w * 0.62, y + h * 0.82);
  }

  const sx = w / arena.w;
  const sy = h / arena.d;
  paintZones(ctx, x, y, sx, sy, arena.zones);
  paintObstacles(ctx, x, y, sx, sy, arena.obstacles);

  const edgeGlow = ctx.createLinearGradient(x, y, x, y + h);
  edgeGlow.addColorStop(0, "rgba(255,235,200,0.14)");
  edgeGlow.addColorStop(0.08, "rgba(255,235,200,0)");
  edgeGlow.addColorStop(0.92, "rgba(0,0,0,0)");
  edgeGlow.addColorStop(1, "rgba(0,0,0,0.16)");
  ctx.fillStyle = edgeGlow;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  const bw = Math.max(3, s * 0.45);
  ctx.strokeStyle = arena.palette.border;
  ctx.lineWidth = bw;
  ctx.strokeRect(x + bw * 0.5, y + bw * 0.5, w - bw, h - bw);
  ctx.strokeStyle = "rgba(255,220,170,0.22)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + bw + 1, y + bw + 1, w - bw * 2 - 2, h - bw * 2 - 2);

  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 8]);
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + 6);
  ctx.lineTo(x + w / 2, y + h - 6);
  ctx.stroke();
  ctx.setLineDash([]);
}

function getArenaCanvas(w: number, h: number, s: number, arena: DeskArena): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);
  const pw = Math.max(1, Math.round(w * dpr));
  const ph = Math.max(1, Math.round(h * dpr));
  const key = `${arena.id}:${pw}x${ph}@${dpr}`;
  if (deskCache && deskCache.key === key) return deskCache.canvas;
  const off = document.createElement("canvas");
  off.width = pw;
  off.height = ph;
  const octx = off.getContext("2d");
  if (!octx) return null;
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  paintArenaSurface(octx, 0, 0, w, h, s, arena);
  deskCache = { key, canvas: off };
  return off;
}

export function drawDesk(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  dw: number,
  dd: number,
  pens: readonly PenBody[],
  simClock: number,
  arenaId: ArenaId = "teak",
): void {
  const arena = arenaById(arenaId);
  const corners = [
    toScreen(cam, v(0, 0), dw, dd),
    toScreen(cam, v(dw, 0), dw, dd),
    toScreen(cam, v(dw, dd), dw, dd),
    toScreen(cam, v(0, dd), dw, dd),
  ];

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
  const cached = getArenaCanvas(w, h, cam.s, arena);
  const totalRad = (cam.baseDeg * Math.PI) / 180 + cam.seat * Math.PI;
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(totalRad);
  if (cached) {
    ctx.drawImage(cached, -w / 2, -h / 2, w, h);
  } else {
    paintArenaSurface(ctx, -w / 2, -h / 2, w, h, cam.s, arena);
  }

  const maxOverhang = Math.max(...pens.map((p) => (p.out ? 0 : p.overhang)));
  if (maxOverhang > 0.22) {
    const pulse = 0.22 + 0.14 * Math.sin(simClock * 10);
    ctx.strokeStyle = `rgba(226, 59, 46, ${pulse * Math.min(1, maxOverhang)})`;
    ctx.lineWidth = Math.max(3, cam.s * 0.45);
    ctx.strokeRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
  }
  ctx.restore();

  ctx.save();
  ctx.fillStyle = "rgba(255, 248, 220, 0.14)";
  for (let i = 0; i < 8; i++) {
    const mx = (i * 19.3 + simClock * (0.9 + (i % 3) * 0.25)) % dw;
    const my = (i * 11.7 + Math.sin(simClock * 0.7 + i) * 3.5 + dd) % dd;
    const pt = toScreen(cam, v(mx, my), dw, dd);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.2 + (i % 2) * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
