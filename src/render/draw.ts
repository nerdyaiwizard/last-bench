import type { KoState } from "../cinema/ko.ts";
import { KEY_HELP } from "../input/keys.ts";
import type { MatchState } from "../match/match.ts";
import { contactPoint, endpoints, travelIfPower, type PenBody } from "../physics/world.ts";
import { add, degToRad, len, radToDeg, scale, sub, v, wrapDeg, type Vec2 } from "../physics/vec2.ts";

export interface Cam {
  ox: number;
  oy: number;
  s: number;
  seat: number;
}

export function layoutCam(
  w: number,
  h: number,
  deskW: number,
  deskD: number,
  seat: number,
  ko: KoState | null,
): Cam {
  const pad = Math.min(w, h) * 0.08;
  let s = Math.min((w - pad * 2) / deskW, (h - pad * 2.4) / deskD);
  let ox = (w - deskW * s) / 2;
  let oy = (h - deskD * s) / 2 + 12;
  if (ko) {
    s *= ko.camera.zoom;
    const focus = worldFlip(ko.camera, deskW, deskD, seat);
    ox = w / 2 - focus.x * s + (Math.random() - 0.5) * ko.shake * 10;
    oy = h / 2 - focus.y * s + (Math.random() - 0.5) * ko.shake * 10;
  }
  return { ox, oy, s, seat };
}

function worldFlip(p: Vec2, dw: number, dd: number, seat: number): Vec2 {
  if (seat < 0.5) return p;
  return { x: dw - p.x, y: dd - p.y };
}

export function toScreen(cam: Cam, p: Vec2, deskW: number, deskD: number): Vec2 {
  const q = worldFlip(p, deskW, deskD, cam.seat);
  return { x: cam.ox + q.x * cam.s, y: cam.oy + q.y * cam.s };
}

export function toWorld(cam: Cam, p: Vec2, deskW: number, deskD: number): Vec2 {
  const q = { x: (p.x - cam.ox) / cam.s, y: (p.y - cam.oy) / cam.s };
  return worldFlip(q, deskW, deskD, cam.seat);
}

function teak(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, "#c7924a");
  g.addColorStop(0.45, "#a56a32");
  g.addColorStop(1, "#7a4a1e");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = "rgba(70,30,8,0.14)";
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 11; i++) {
    ctx.beginPath();
    const yy = y + 12 + (h / 12) * i + Math.sin(i * 2.1) * 6;
    ctx.moveTo(x, yy);
    ctx.bezierCurveTo(x + w * 0.25, yy + 8, x + w * 0.6, yy - 7, x + w, yy + 3);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(40,16,4,0.12)";
  ctx.font = `${Math.max(10, h * 0.04)}px "Comic Sans MS", "Segoe Print", cursive`;
  ctx.fillText("Raju  +  Meena", x + w * 0.08, y + h * 0.22);
  ctx.fillText("8-B last bench", x + w * 0.62, y + h * 0.78);
  ctx.restore();
  ctx.strokeStyle = "#4a2a10";
  ctx.lineWidth = 4;
  ctx.strokeRect(x, y, w, h);
}

function drawPen(ctx: CanvasRenderingContext2D, cam: Cam, p: PenBody, deskW: number, deskD: number, ghost = false): void {
  const { nib, clip } = endpoints(p);
  const a = toScreen(cam, nib, deskW, deskD);
  const b = toScreen(cam, clip, deskW, deskD);
  const r = p.spec.radius * cam.s;
  const fall = p.fallZ * cam.s * 0.55;
  ctx.save();
  ctx.translate(0, fall);
  ctx.globalAlpha = ghost ? 0.35 : p.out && p.fallZ > 20 ? 0.85 : 1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (p.spec.hex) {
    ctx.strokeStyle = p.spec.fill;
    ctx.lineWidth = r * 2.1;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.strokeStyle = p.spec.stripe;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    ctx.strokeStyle = "#111";
    ctx.lineWidth = r * 2.2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.strokeStyle = p.spec.fill;
    ctx.lineWidth = r * 1.9;
    ctx.stroke();
    ctx.strokeStyle = p.spec.stripe;
    ctx.lineWidth = r * 0.7;
    ctx.beginPath();
    ctx.moveTo(a.x * 0.35 + b.x * 0.65, a.y * 0.35 + b.y * 0.65);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.fillStyle = p.spec.clip;
  ctx.beginPath();
  ctx.arc(b.x, b.y, r * 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#222";
  ctx.beginPath();
  ctx.arc(a.x, a.y, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  if (p.mods.tape > 0) {
    ctx.strokeStyle = "#d8c48a";
    ctx.lineWidth = r * 2.4;
    const t0 = 0.35;
    const t1 = 0.35 + 0.08 * p.mods.tape;
    ctx.beginPath();
    ctx.moveTo(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0);
    ctx.lineTo(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1);
    ctx.stroke();
  }
  if (p.mods.coin) {
    ctx.fillStyle = "#c9a227";
    ctx.beginPath();
    ctx.arc((a.x + b.x) / 2, (a.y + b.y) / 2, r * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBead(ctx: CanvasRenderingContext2D, cam: Cam, p: PenBody, t: number, deskW: number, deskD: number): void {
  const pt = toScreen(cam, contactPoint(p, t), deskW, deskD);
  ctx.fillStyle = "#f4e27a";
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

export interface AimPreview {
  aimDeg: number;
  power: number;
  contactT: number;
}

export function drawMatch(
  ctx: CanvasRenderingContext2D,
  m: MatchState,
  cam: Cam,
  aim: AimPreview | null,
  contactT: number,
): void {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  const wall = ctx.createLinearGradient(0, 0, 0, height);
  wall.addColorStop(0, "#1c3a2e");
  wall.addColorStop(1, "#0e1c16");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, width, height);

  const dw = m.world.desk.w;
  const dd = m.world.desk.d;
  const origin = toScreen(cam, v(0, 0), dw, dd);
  const corner = toScreen(cam, v(dw, dd), dw, dd);
  const x = Math.min(origin.x, corner.x);
  const y = Math.min(origin.y, corner.y);
  const w = Math.abs(corner.x - origin.x);
  const h = Math.abs(corner.y - origin.y);

  teak(ctx, x, y, w, h);

  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  const midA = toScreen(cam, v(dw / 2, 0), dw, dd);
  const midB = toScreen(cam, v(dw / 2, dd), dw, dd);
  ctx.moveTo(midA.x, midA.y);
  ctx.lineTo(midB.x, midB.y);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const st of m.world.stains) {
    const p = toScreen(cam, st, dw, dd);
    ctx.fillStyle = "rgba(20,40,90,0.35)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 10, 6, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const pen of m.world.pens) drawPen(ctx, cam, pen, dw, dd);

  const actor = m.world.pens[m.turn];
  if ((m.phase === "place" || m.phase === "aim") && !actor.out) {
    drawBead(ctx, cam, actor, contactT, dw, dd);
  }

  if (aim && (m.phase === "aim" || m.phase === "place")) {
    const grab = contactPoint(actor, aim.contactT);
    const dir = v(Math.cos(degToRad(aim.aimDeg)), Math.sin(degToRad(aim.aimDeg)));
    const ghostLen = 18 + aim.power * 28;
    const tip = add(grab, scale(dir, ghostLen));
    const a = toScreen(cam, grab, dw, dd);
    const b = toScreen(cam, tip, dw, dd);
    ctx.strokeStyle = travelIfPower(actor, aim.power) > 48 ? "#e23b2e" : "#f4e27a";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawHud(ctx, m, aim, contactT, width);
  if (m.ko) drawKo(ctx, m.ko, width, height);
}

function drawHud(
  ctx: CanvasRenderingContext2D,
  m: MatchState,
  aim: AimPreview | null,
  contactT: number,
  width: number,
): void {
  const p = m.world.pens[m.turn];
  const yaw = wrapDeg(radToDeg(p.angle));
  const aimDeg = aim ? aim.aimDeg : yaw;
  ctx.fillStyle = "#d7e4ff";
  ctx.font = "700 15px 'Segoe UI', sans-serif";
  ctx.fillText(`${m.fighters[0].name}  ${m.scores[0]}  –  ${m.scores[1]}  ${m.fighters[1].name}`, 18, 28);
  ctx.font = "12px ui-monospace, Consolas, monospace";
  ctx.fillStyle = "#8fd0ff";
  ctx.fillText(
    `yaw ${yaw.toFixed(2)}°   aim ${aimDeg.toFixed(2)}°   contact ${(contactT * 100).toFixed(0)}%   ${m.phase}   P${m.turn + 1}`,
    18,
    48,
  );
  if (aim) {
    const red = travelIfPower(p, aim.power) > 52;
    ctx.fillStyle = red ? "#ff5a4a" : "#f4e27a";
    ctx.fillRect(18, 58, 160 * aim.power, 8);
    ctx.strokeStyle = "#111";
    ctx.strokeRect(18, 58, 160, 8);
    if (red) {
      ctx.fillStyle = "#ff5a4a";
      ctx.fillText("you'll go off too", 186, 66);
    }
  }
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "11px 'Segoe UI', sans-serif";
  ctx.fillText(KEY_HELP + " · drag to place · pull to flick", 18, ctx.canvas.height - 16);
  void width;
}

function drawKo(ctx: CanvasRenderingContext2D, ko: KoState, w: number, h: number): void {
  if (ko.phase === "hitstop") {
    ctx.fillStyle = `rgba(255,240,220,${0.08 + ko.shake * 0.12})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (ko.phase === "lettering" || ko.phase === "winner") {
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(0, 0, w, h);
    const slam = ko.phase === "lettering" ? 1.15 - Math.min(ko.t, 0.18) * 0.8 : 1;
    ctx.save();
    ctx.translate(w / 2, h * 0.42);
    ctx.scale(slam, slam);
    ctx.fillStyle = "#f3efe4";
    ctx.strokeStyle = "#1a0904";
    ctx.lineWidth = 10;
    ctx.textAlign = "center";
    ctx.font = `900 ${Math.min(w, h) * 0.16}px Impact, Haettenschweiler, sans-serif`;
    ctx.strokeText(ko.lettering, 0, 0);
    ctx.fillText(ko.lettering, 0, 0);
    ctx.font = `700 ${Math.min(w, h) * 0.045}px "Segoe UI", sans-serif`;
    ctx.lineWidth = 4;
    ctx.strokeText(ko.sub, 0, Math.min(w, h) * 0.08);
    ctx.fillStyle = "#f4e27a";
    ctx.fillText(ko.sub, 0, Math.min(w, h) * 0.08);
    ctx.restore();
  }
}

export function dist2(a: Vec2, b: Vec2): number {
  return len(sub(a, b));
}
