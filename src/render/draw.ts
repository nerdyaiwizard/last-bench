import type { AimPrecision } from "../input/command.ts";
import type { MatchState } from "../match/match.ts";
import type { PreviewResult } from "../physics/preview.ts";
import type { ReplayFrame } from "../physics/replay.ts";
import { v, type Vec2 } from "../physics/vec2.ts";
import type { PenBody } from "../physics/world.ts";
import type { SightlineMode } from "../storage/save.ts";
import { drawAimOverlay, type AimPreview, type OverlayControlState } from "./aim-overlay.ts";
import { layoutCam, pickOrientation, toScreen, toWorld, type Cam, type OrientationMode } from "./camera.ts";
import { drawDesk } from "./desk.ts";
import { drawEffects } from "./fx.ts";
import { drawKoOverlay } from "./ko-overlay.ts";
import { drawPen } from "./pens.ts";

export { layoutCam, pickOrientation, toScreen, toWorld, type Cam, type OrientationMode, type AimPreview };

export interface ControlHud {
  charging: boolean;
  assist: boolean;
  precision: AimPrecision;
  muted: boolean;
  sightline?: SightlineMode;
  cancelActive?: boolean;
  showOnboardingCue?: boolean;
  preview?: PreviewResult | null;
  botTelegraph?: { from: Vec2; to: Vec2 } | null;
  pullLine?: { from: Vec2; to: Vec2; floating?: boolean } | null;
}

function paintBackdrop(ctx: CanvasRenderingContext2D, viewW: number, viewH: number): void {
  ctx.clearRect(0, 0, viewW, viewH);
  const wall = ctx.createLinearGradient(0, 0, 0, viewH);
  wall.addColorStop(0, "#1c3a2e");
  wall.addColorStop(1, "#0b1712");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, viewW, viewH);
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
  paintBackdrop(ctx, viewW, viewH);
  const dw = m.world.desk.w;
  const dd = m.world.desk.d;
  drawDesk(ctx, cam, dw, dd, m.world.pens, m.simClock, m.world.arenaId);

  const actor = m.world.pens[m.turn];
  const humanTurn =
    m.fighters[m.turn].human && (m.phase === "place" || m.phase === "aim") && !actor.out;

  for (const pen of m.world.pens) {
    drawPen(
      ctx,
      cam,
      pen,
      dw,
      dd,
      m.simClock,
      humanTurn && pen.id === actor.id,
    );
  }

  drawEffects(ctx, cam, m, viewW, viewH, Boolean(hud.showOnboardingCue));

  // Visual telegraph when AI bot pulls back before firing
  if (hud.botTelegraph) {
    const pf = toScreen(cam, hud.botTelegraph.from, dw, dd);
    const pt = toScreen(cam, hud.botTelegraph.to, dw, dd);
    ctx.save();
    ctx.strokeStyle = "rgba(255, 138, 122, 0.85)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pf.x, pf.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#ff8a7a";
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (humanTurn) {
    const overlayState: OverlayControlState = {
      charging: hud.charging,
      assist: hud.assist,
      precision: hud.precision,
      muted: hud.muted,
      sightline: hud.sightline ?? "balanced",
      cancelActive: Boolean(hud.cancelActive),
      preview: hud.preview,
      pullLine: hud.pullLine,
    };
    drawAimOverlay(ctx, cam, m, actor, aim, contactT, overlayState);
  }

  if (m.ko) {
    drawKoOverlay(ctx, m, m.ko, viewW, viewH);
  }
}

/** Render a deterministic Kill-Cam Replay frame using the live match pen specs & desk. */
export function drawReplayFrame(
  ctx: CanvasRenderingContext2D,
  m: MatchState,
  frame: ReplayFrame,
  cam: Cam,
  viewW: number,
  viewH: number,
): void {
  paintBackdrop(ctx, viewW, viewH);
  const dw = m.world.desk.w;
  const dd = m.world.desk.d;
  const replayPens: [PenBody, PenBody] = [
    {
      ...m.world.pens[0],
      spec: { ...m.fighters[0].spec, length: frame.pens[0].length },
      pos: frame.pens[0].pos,
      angle: frame.pens[0].angle,
      fallZ: frame.pens[0].fallZ,
      fallPitch: frame.pens[0].fallPitch,
      overhang: frame.pens[0].overhang,
      out: frame.pens[0].out,
      snapped: frame.pens[0].snapped,
    },
    {
      ...m.world.pens[1],
      spec: { ...m.fighters[1].spec, length: frame.pens[1].length },
      pos: frame.pens[1].pos,
      angle: frame.pens[1].angle,
      fallZ: frame.pens[1].fallZ,
      fallPitch: frame.pens[1].fallPitch,
      overhang: frame.pens[1].overhang,
      out: frame.pens[1].out,
      snapped: frame.pens[1].snapped,
    },
  ];
  drawDesk(ctx, cam, dw, dd, replayPens, frame.t, m.world.arenaId);
  for (const dz of m.world.dynamicZones) {
    const center = toScreen(cam, v(dz.x + dz.w * 0.5, dz.y + dz.h * 0.5), dw, dd);
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate((cam.baseDeg * Math.PI) / 180 + cam.seat * Math.PI);
    ctx.fillStyle = dz.source === "gel" ? "rgba(61, 255, 176, 0.28)" : "rgba(28, 72, 178, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(6, dz.w * cam.s * 0.5), Math.max(4, dz.h * cam.s * 0.5), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const st of m.world.stains) {
    const p = toScreen(cam, st, dw, dd);
    ctx.fillStyle = "rgba(18,44,110,0.36)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 10, 6, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const sh of frame.shards) {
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
    ctx.restore();
  }
  drawPen(ctx, cam, replayPens[0], dw, dd, frame.t, false);
  drawPen(ctx, cam, replayPens[1], dw, dd, frame.t, false);

  ctx.save();
  ctx.fillStyle = "rgba(226, 59, 46, 0.9)";
  ctx.font = "800 12px ui-monospace, Consolas, monospace";
  ctx.fillText("● KILL-CAM REPLAY", 18, viewH - 22);
  ctx.restore();
}
