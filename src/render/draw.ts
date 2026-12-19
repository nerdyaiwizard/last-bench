import type { KoState } from "../cinema/ko.ts";
import { cappedPower, type AimPrecision } from "../input/command.ts";
import { KEY_HELP } from "../input/keys.ts";
import type { MatchState } from "../match/match.ts";
import { closestSegSeg } from "../physics/capsule.ts";
import { rayToDeskDist } from "../physics/edge.ts";
import { contactPoint, endpoints, FLOOR_Z, travelIfPower, type PenBody } from "../physics/world.ts";
import { add, degToRad, len, radToDeg, scale, sub, v, wrapDeg, type Vec2 } from "../physics/vec2.ts";

export interface ControlHud {
  charging: boolean;
  assist: boolean;
  precision: AimPrecision;
  muted: boolean;
  pullLine?: { from: Vec2; to: Vec2 } | null;
}

export interface Cam {
  ox: number;
  oy: number;
  s: number;
  seat: number;
  cx: number;
  cy: number;
}

export function layoutCam(
  w: number,
  h: number,
  deskW: number,
  deskD: number,
  seat: number,
  ko: KoState | null,
  hitShake = 0,
): Cam {
  const padX = Math.min(w, h) * 0.08;
  const padTop = Math.max(104, h * 0.16);
  const padBot = Math.max(46, h * 0.09);
  let s = Math.min((w - padX * 2) / deskW, (h - padTop - padBot) / deskD);
  s = Math.max(1, s);
  const cx = w / 2;
  const cy = padTop + (h - padTop - padBot) / 2;
  let ox = cx - (deskW * s) / 2;
  let oy = cy - (deskD * s) / 2;
  if (ko) {
    s *= ko.camera.zoom;
    const focus = rotateAroundDesk(ko.camera, deskW, deskD, seat);
    ox = w / 2 - focus.x * s + (Math.random() - 0.5) * ko.shake * 10;
    oy = h / 2 - focus.y * s + (Math.random() - 0.5) * ko.shake * 10;
  } else if (hitShake > 0.01) {
    ox += (Math.random() - 0.5) * hitShake * 8;
    oy += (Math.random() - 0.5) * hitShake * 8;
  }
  return { ox, oy, s, seat, cx, cy };
}

function rotateAroundDesk(p: Vec2, dw: number, dd: number, seat: number): Vec2 {
  const theta = seat * Math.PI;
  if (Math.abs(theta) < 1e-4) return p;
  const mx = dw / 2;
  const my = dd / 2;
  const dx = p.x - mx;
  const dy = p.y - my;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return { x: mx + dx * c - dy * s, y: my + dx * s + dy * c };
}

export function toScreen(cam: Cam, p: Vec2, deskW: number, deskD: number): Vec2 {
  const q = rotateAroundDesk(p, deskW, deskD, cam.seat);
  return { x: cam.ox + q.x * cam.s, y: cam.oy + q.y * cam.s };
}

export function toWorld(cam: Cam, p: Vec2, deskW: number, deskD: number): Vec2 {
  const q = { x: (p.x - cam.ox) / cam.s, y: (p.y - cam.oy) / cam.s };
  return rotateAroundDesk(q, deskW, deskD, -cam.seat);
}

let teakCache: { key: string; canvas: HTMLCanvasElement } | null = null;

function paintTeakSurface(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, s: number): void {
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

  // Subtle carved bench graffiti
  ctx.fillStyle = "rgba(40,16,4,0.13)";
  ctx.font = `${Math.max(10, h * 0.045)}px "Comic Sans MS", "Segoe Print", cursive`;
  ctx.fillText("Raju  +  Meena", x + w * 0.08, y + h * 0.2);
  ctx.fillText("8-B last bench", x + w * 0.62, y + h * 0.82);

  // Subtle warm vignette bevel on the teak edges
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

function teak(ctx: CanvasRenderingContext2D, cam: Cam, dw: number, dd: number): void {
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

  // Blit cached teak surface (avoids re-stroking 12 wood-grain beziers + gradients every frame)
  const center = toScreen(cam, v(dw / 2, dd / 2), dw, dd);
  const w = dw * cam.s;
  const h = dd * cam.s;
  const cached = getTeakCanvas(w, h, cam.s);
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(cam.seat * Math.PI);
  if (cached) {
    ctx.drawImage(cached, -w / 2, -h / 2, w, h);
  } else {
    paintTeakSurface(ctx, -w / 2, -h / 2, w, h, cam.s);
  }
  ctx.restore();
}

function drawPen(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  p: PenBody,
  deskW: number,
  deskD: number,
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
  ctx.strokeStyle = `rgba(0,0,0,${p.out ? Math.max(0.1, 0.28 - fallRatio * 0.18) : 0.3})`;
  ctx.lineWidth = r * 2.25;
  ctx.beginPath();
  ctx.moveTo(a.x + shX, a.y + shY);
  ctx.lineTo(b.x + shX, b.y + shY);
  ctx.stroke();

  ctx.translate(0, fallOffset);
  ctx.globalAlpha = p.out ? Math.max(0.65, 1 - fallRatio * 0.3) : 1;

  if (p.spec.hex) {
    // Hex pencil body + flat wood/graphite tip (or jagged raw break if snapped)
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
      // Jagged raw-wood splintered end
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
      // Sharpened wood cone
      ctx.fillStyle = "#e7c995";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x + ux * r * 2.4 - uy * r, a.y + uy * r * 2.4 + ux * r);
      ctx.lineTo(a.x + ux * r * 2.4 + uy * r, a.y + uy * r * 2.4 - ux * r);
      ctx.closePath();
      ctx.fill();

      // Graphite tip
      ctx.fillStyle = "#1f1f24";
      ctx.beginPath();
      ctx.arc(a.x + ux * r * 0.3, a.y + uy * r * 0.3, r * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Standard ballpoint/gel/metal barrel with crisp outline & highlight
    ctx.strokeStyle = "#111";
    ctx.lineWidth = r * 2.25;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = p.spec.fill;
    ctx.lineWidth = r * 1.85;
    ctx.stroke();

    ctx.strokeStyle = p.spec.stripe;
    ctx.lineWidth = r * 0.72;
    ctx.beginPath();
    ctx.moveTo(a.x * 0.35 + b.x * 0.65, a.y * 0.35 + b.y * 0.65);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    // Subtle specular sheen along top edge
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = Math.max(1, r * 0.28);
    ctx.beginPath();
    ctx.moveTo(a.x - uy * r * 0.42, a.y + ux * r * 0.42);
    ctx.lineTo(b.x - uy * r * 0.42, b.y + ux * r * 0.42);
    ctx.stroke();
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
    const t0 = 0.18;
    const t1 = 0.24;
    ctx.beginPath();
    ctx.moveTo(a.x + dx * t0, a.y + dy * t0);
    ctx.lineTo(a.x + dx * t1, a.y + dy * t1);
    ctx.stroke();
  }

  // Coin inside barrel (visible inspectable cheat)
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

  // Double cap mod adds a second cap near the nib end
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
}

function drawBead(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  p: PenBody,
  t: number,
  deskW: number,
  deskD: number,
  pulse: boolean,
): void {
  const pt = toScreen(cam, contactPoint(p, t), deskW, deskD);
  ctx.save();
  if (pulse) {
    const r = 10 + Math.sin(performance.now() * 0.006) * 2.5;
    ctx.strokeStyle = "rgba(244,226,122,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#f4e27a";
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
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
  viewW: number,
  viewH: number,
  hud: ControlHud = { charging: false, assist: true, precision: "fine", muted: false, pullLine: null },
): void {
  ctx.clearRect(0, 0, viewW, viewH);
  const wall = ctx.createLinearGradient(0, 0, 0, viewH);
  wall.addColorStop(0, "#1c3a2e");
  wall.addColorStop(1, "#0b1712");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, viewW, viewH);

  const dw = m.world.desk.w;
  const dd = m.world.desk.d;
  teak(ctx, cam, dw, dd);

  for (const st of m.world.stains) {
    const p = toScreen(cam, st, dw, dd);
    ctx.fillStyle = "rgba(18,44,110,0.36)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 10, 6, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Flying broken Hex Pencil shards
  for (const sh of m.world.shards) {
    const alpha = Math.max(0, 1 - sh.life / sh.maxLife);
    const dx = Math.cos(sh.angle) * (sh.len / 2);
    const dy = Math.sin(sh.angle) * (sh.len / 2);
    const sA = toScreen(cam, v(sh.pos.x - dx, sh.pos.y - dy), dw, dd);
    const sB = toScreen(cam, v(sh.pos.x + dx, sh.pos.y + dy), dw, dd);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#2b1b09";
    ctx.lineWidth = Math.max(3, 0.85 * cam.s);
    ctx.beginPath();
    ctx.moveTo(sA.x, sA.y);
    ctx.lineTo(sB.x, sB.y);
    ctx.stroke();
    ctx.strokeStyle = sh.fill;
    ctx.lineWidth = Math.max(2, 0.65 * cam.s);
    ctx.stroke();
    ctx.fillStyle = "#1f1f24";
    ctx.beginPath();
    ctx.arc(sA.x, sA.y, Math.max(1.5, 0.25 * cam.s), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const pen of m.world.pens) drawPen(ctx, cam, pen, dw, dd);

  // Expanding shockwave rings on clacks/snaps
  for (const ring of m.world.rings) {
    const t = Math.min(1, ring.life / ring.maxLife);
    const pt = toScreen(cam, ring.pos, dw, dd);
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.78;
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = Math.max(1.2, (1 - t) * 3.5);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, (0.6 + t * ring.maxRadius) * cam.s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Impact sparks / ink droplets / wood splinters
  for (const sp of m.world.sparks) {
    const t = Math.min(1, sp.life / sp.maxLife);
    const pt = toScreen(cam, sp.pos, dw, dd);
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(1.2, sp.size * (1 - t * 0.45)), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const actor = m.world.pens[m.turn];
  if ((m.phase === "place" || m.phase === "aim") && !actor.out) {
    if (hud.pullLine) {
      const pf = toScreen(cam, hud.pullLine.from, dw, dd);
      const pt = toScreen(cam, hud.pullLine.to, dw, dd);
      ctx.save();
      ctx.strokeStyle = "rgba(255,210,122,0.75)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pf.x, pf.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ffd27a";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (aim) {
      drawAimGhost(ctx, cam, m, actor, aim, dw, dd);
    }
    drawBead(ctx, cam, actor, contactT, dw, dd, m.phase === "place");
  }

  drawHud(ctx, m, aim, contactT, viewW, viewH, hud);
  if (m.snapBanner > 0 && !m.ko) {
    const alpha = Math.min(1, m.snapBanner * 1.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.font = `900 ${Math.min(viewW, viewH) * 0.085}px Impact, Haettenschweiler, sans-serif`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#1a0904";
    ctx.fillStyle = "#f4e27a";
    ctx.strokeText("SNAP!", viewW / 2, viewH * 0.28);
    ctx.fillText("SNAP!", viewW / 2, viewH * 0.28);
    ctx.font = `700 ${Math.max(13, Math.min(viewW, viewH) * 0.026)}px "Segoe UI", sans-serif`;
    ctx.lineWidth = 3;
    ctx.fillStyle = "#f3efe4";
    ctx.strokeText("PENCIL TOOT GAYI", viewW / 2, viewH * 0.28 + 28);
    ctx.fillText("PENCIL TOOT GAYI", viewW / 2, viewH * 0.28 + 28);
    ctx.restore();
  }
  if (m.ko) drawKo(ctx, m, m.ko, viewW, viewH);
}

function drawAimGhost(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  m: MatchState,
  actor: PenBody,
  aim: AimPreview,
  dw: number,
  dd: number,
): void {
  const grab = contactPoint(actor, aim.contactT);
  const dir = v(Math.cos(degToRad(aim.aimDeg)), Math.sin(degToRad(aim.aimDeg)));
  const effPower = cappedPower(aim.power, m.openingFlick, m.rules.openingCap);
  const travel = travelIfPower(actor, effPower);
  const edgeDist = rayToDeskDist(actor.pos, dir, m.world.desk);
  const shownTravel = Math.min(travel, 96);
  const tip = add(grab, scale(dir, shownTravel));
  const them = m.world.pens[actor.id === 0 ? 1 : 0];
  const T = endpoints(them);
  const hit = closestSegSeg(grab, tip, T.nib, T.clip);
  const willHit = !them.out && hit.dist <= them.spec.radius + actor.spec.radius;
  const end = willHit ? hit.pa : tip;
  const a = toScreen(cam, grab, dw, dd);
  const b = toScreen(cam, end, dw, dd);
  const danger = !willHit && travel > edgeDist;

  ctx.save();
  ctx.strokeStyle = danger ? "#e23b2e" : willHit ? "#7dffb2" : "#f4e27a";
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = willHit ? "#7dffb2" : danger ? "#e23b2e" : "#f4e27a";
  ctx.beginPath();
  ctx.arc(b.x, b.y, willHit ? 7 : 5, 0, Math.PI * 2);
  ctx.fill();

  if (willHit) {
    const onPen = toScreen(cam, hit.pb, dw, dd);
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(onPen.x, onPen.y, 9, 0, Math.PI * 2);
    ctx.stroke();

    // Predicted opponent knockback deflection arrow (blends contact normal with shot heading).
    const sep = sub(them.pos, hit.pa);
    const sepLen = len(sep);
    const normSep = sepLen > 1e-5 ? scale(sep, 1 / sepLen) : dir;
    const rawDefl = add(scale(normSep, 0.55), scale(dir, 0.45));
    const deflLen = len(rawDefl) || 1;
    const deflDir = scale(rawDefl, 1 / deflLen);
    const themEdge = rayToDeskDist(them.pos, deflDir, m.world.desk);
    const massRatio = actor.spec.mass / (actor.spec.mass + them.spec.mass);
    const deflDist = Math.min(26, Math.max(8, travel * massRatio * 0.72));
    const deflEndWorld = add(them.pos, scale(deflDir, deflDist));
    const deflStart = toScreen(cam, them.pos, dw, dd);
    const deflEnd = toScreen(cam, deflEndWorld, dw, dd);
    const mayKo = deflDist > themEdge;
    ctx.strokeStyle = mayKo ? "#ff7a6b" : "#7dffb2";
    ctx.fillStyle = mayKo ? "#ff7a6b" : "#7dffb2";
    ctx.lineWidth = 2.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(deflStart.x, deflStart.y);
    ctx.lineTo(deflEnd.x, deflEnd.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Crisp arrowhead pointing along predicted knockback
    const ang = Math.atan2(deflEnd.y - deflStart.y, deflEnd.x - deflStart.x);
    const head = 8;
    ctx.beginPath();
    ctx.moveTo(deflEnd.x, deflEnd.y);
    ctx.lineTo(deflEnd.x - head * Math.cos(ang - 0.5), deflEnd.y - head * Math.sin(ang - 0.5));
    ctx.lineTo(deflEnd.x - head * Math.cos(ang + 0.5), deflEnd.y - head * Math.sin(ang + 0.5));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawHud(
  ctx: CanvasRenderingContext2D,
  m: MatchState,
  aim: AimPreview | null,
  contactT: number,
  width: number,
  height: number,
  control: ControlHud,
): void {
  const p = m.world.pens[m.turn];
  const yaw = wrapDeg(radToDeg(p.angle));
  const aimDeg = aim ? aim.aimDeg : yaw;

  // Scoreboard pill
  ctx.save();
  const p0Active = m.turn === 0 && (m.phase === "place" || m.phase === "aim");
  const p1Active = m.turn === 1 && (m.phase === "place" || m.phase === "aim");
  ctx.font = "700 15px 'Segoe UI', sans-serif";
  const leftLabel = `${p0Active ? "▸ " : ""}${m.fighters[0].name}  ${m.scores[0]}`;
  const midLabel = "  –  ";
  const rightLabel = `${m.scores[1]}  ${m.fighters[1].name}${p1Active ? " ◂" : ""}`;
  let sx = 18;
  ctx.fillStyle = p0Active ? "#f4e27a" : "#d7e4ff";
  ctx.fillText(leftLabel, sx, 26);
  sx += ctx.measureText(leftLabel).width;
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.fillText(midLabel, sx, 26);
  sx += ctx.measureText(midLabel).width;
  ctx.fillStyle = p1Active ? "#f4e27a" : "#d7e4ff";
  ctx.fillText(rightLabel, sx, 26);
  if (m.practice) {
    sx += ctx.measureText(rightLabel).width + 16;
    ctx.font = "600 12px ui-monospace, Consolas, monospace";
    ctx.fillStyle = "#7dffb2";
    ctx.fillText(`PRACTICE · ${m.practiceOuts} out${m.practiceOuts === 1 ? "" : "s"}`, sx, 26);
  } else {
    sx += ctx.measureText(rightLabel).width + 14;
    ctx.font = "600 11px ui-monospace, Consolas, monospace";
    ctx.fillStyle = "rgba(232,226,200,0.55)";
    ctx.fillText(`BO${m.rules.bestOf}`, sx, 25);
  }

  const phaseLabel =
    m.phase === "place"
      ? "PLACE · drag pen or WASD · pull yellow bead to flick"
      : m.phase === "aim"
        ? control.charging
          ? "CHARGE · release Space to flick"
          : "AIM · Enter flick · hold Space charge · Esc cancel"
        : m.phase.toUpperCase();
  ctx.fillStyle = control.charging ? "#ffd27a" : "#cfe8ff";
  ctx.font = "700 13px 'Segoe UI', sans-serif";
  ctx.fillText(phaseLabel, 18, 46);

  ctx.font = "12px ui-monospace, Consolas, monospace";
  ctx.fillStyle = "#8fd0ff";
  const prec =
    control.precision === "ultra" ? "0.10°" : control.precision === "coarse" ? "1.50°" : "0.25°";
  ctx.fillText(
    `yaw ${yaw.toFixed(2)}°  aim ${aimDeg.toFixed(2)}°  contact ${(contactT * 100).toFixed(0)}%  step ${prec}  assist ${control.assist ? "on" : "off"}`,
    18,
    64,
  );

  if (aim) {
    const effPower = cappedPower(aim.power, m.openingFlick, m.rules.openingCap);
    const isCapped = m.openingFlick && m.rules.openingCap && aim.power > effPower;
    const dir = v(Math.cos(degToRad(aim.aimDeg)), Math.sin(degToRad(aim.aimDeg)));
    const edgeDist = rayToDeskDist(p.pos, dir, m.world.desk);
    const travel = travelIfPower(p, effPower);
    const red = travel > edgeDist;
    const barX = 18;
    const barY = 74;
    const barW = Math.min(220, Math.max(140, width * 0.25));

    ctx.fillStyle = "#0a1a14";
    ctx.fillRect(barX, barY, barW, 13);
    ctx.fillStyle = red ? "#e23b2e" : control.charging ? "#ffd27a" : "#3dffb0";
    ctx.fillRect(barX, barY, barW * effPower, 13);
    if (isCapped) {
      ctx.fillStyle = "rgba(255,210,122,0.28)";
      ctx.fillRect(barX + barW * effPower, barY, barW * (aim.power - effPower), 13);
    }
    ctx.strokeStyle = "#ead9a8";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(barX, barY, barW, 13);
    for (let i = 1; i <= 4; i++) {
      const x = barX + (barW * i) / 5;
      ctx.strokeStyle = "rgba(255,255,255,0.3)";
      ctx.beginPath();
      ctx.moveTo(x, barY);
      ctx.lineTo(x, barY + 13);
      ctx.stroke();
    }
    ctx.fillStyle = red ? "#ff8a7a" : isCapped ? "#ffd27a" : "#d7e4ff";
    ctx.font = "11px ui-monospace, Consolas, monospace";
    const capTag = isCapped ? "  ·  opening cap" : "";
    const edgeTag = red ? "  ·  may go off" : "";
    ctx.fillText(
      `power ${(effPower * 100).toFixed(0)}%  travel ~${travel.toFixed(0)}cm${capTag}${edgeTag}`,
      barX + barW + 10,
      barY + 10,
    );
  }

  // Bottom single-line help, clipped gracefully if viewport is narrow
  ctx.fillStyle = "rgba(232,226,200,0.48)";
  ctx.font = "11px 'Segoe UI', sans-serif";
  const maxTextW = Math.max(200, width - 36);
  const fullHelp = KEY_HELP;
  ctx.fillText(fullHelp, 18, height - 12, maxTextW);
  ctx.restore();
}

function drawKo(ctx: CanvasRenderingContext2D, m: MatchState, ko: KoState, w: number, h: number): void {
  if (ko.phase === "hitstop") {
    ctx.fillStyle = `rgba(255,240,220,${0.09 + ko.shake * 0.14})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (ko.phase === "lettering" || ko.phase === "winner") {
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.fillRect(0, 0, w, h);
    const slam = ko.phase === "lettering" ? 1.15 - Math.min(ko.t, 0.18) * 0.8 : 1;
    ctx.save();
    ctx.translate(w / 2, h * 0.42);
    ctx.scale(slam, slam);
    ctx.fillStyle = "#f3efe4";
    ctx.strokeStyle = "#1a0904";
    ctx.lineWidth = Math.max(6, Math.min(w, h) * 0.014);
    ctx.textAlign = "center";
    ctx.font = `900 ${Math.min(w, h) * 0.16}px Impact, Haettenschweiler, sans-serif`;
    ctx.strokeText(ko.lettering, 0, 0);
    ctx.fillText(ko.lettering, 0, 0);
    const subText =
      ko.phase === "winner" && ko.loserId !== "both"
        ? `${m.fighters[ko.loserId === 0 ? 1 : 0].name.toUpperCase()} WINS`
        : ko.sub;
    ctx.font = `700 ${Math.min(w, h) * 0.048}px "Segoe UI", sans-serif`;
    ctx.lineWidth = 4;
    ctx.strokeText(subText, 0, Math.min(w, h) * 0.085);
    ctx.fillStyle = "#f4e27a";
    ctx.fillText(subText, 0, Math.min(w, h) * 0.085);
    ctx.restore();

    if (ko.skippable) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.font = "600 12px 'Segoe UI', sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.68)";
      ctx.fillText("Click or press Esc / Space to continue", w / 2, h - 32);
      ctx.restore();
    }
  }
}

export function dist2(a: Vec2, b: Vec2): number {
  return len(sub(a, b));
}
