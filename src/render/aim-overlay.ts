import { parseShot, snapYaw, type AimPrecision } from "../input/command.ts";
import { CANCEL_PULL_DIST } from "../input/feel.ts";
import type { MatchState } from "../match/match.ts";
import { simulatePreview, type PreviewResult } from "../physics/preview.ts";
import { radToDeg, type Vec2 } from "../physics/vec2.ts";
import { contactPoint, type PenBody } from "../physics/world.ts";
import type { SightlineMode } from "../storage/save.ts";
import { toScreen, type Cam } from "./camera.ts";

export interface AimPreview {
  aimDeg: number;
  power: number;
  contactT: number;
}

export interface OverlayControlState {
  charging: boolean;
  assist: boolean;
  precision: AimPrecision;
  muted: boolean;
  sightline: SightlineMode;
  cancelActive: boolean;
  preview?: PreviewResult | null;
  pullLine?: { from: Vec2; to: Vec2; floating?: boolean } | null;
}

export function drawBead(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  p: PenBody,
  t: number,
  deskW: number,
  deskD: number,
  pulse: boolean,
  simClock: number,
): void {
  const pt = toScreen(cam, contactPoint(p, t), deskW, deskD);
  ctx.save();
  if (pulse) {
    const r = 10 + Math.sin(simClock * 6) * 2.5;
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

function strokePolyline(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  pts: readonly Vec2[],
  dw: number,
  dd: number,
): Vec2 | null {
  if (pts.length < 2) return null;
  ctx.beginPath();
  const s0 = toScreen(cam, pts[0]!, dw, dd);
  ctx.moveTo(s0.x, s0.y);
  let last = s0;
  for (let i = 1; i < pts.length; i++) {
    last = toScreen(cam, pts[i]!, dw, dd);
    ctx.lineTo(last.x, last.y);
  }
  ctx.stroke();
  return last;
}

export function drawAimOverlay(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  m: MatchState,
  actor: PenBody,
  aim: AimPreview | null,
  contactT: number,
  hud: OverlayControlState,
): void {
  const dw = m.world.desk.w;
  const dd = m.world.desk.d;

  if (hud.pullLine) {
    const pf = toScreen(cam, hud.pullLine.from, dw, dd);
    const pt = toScreen(cam, hud.pullLine.to, dw, dd);
    ctx.save();
    // Cancel deadzone circle around slingshot anchor
    ctx.beginPath();
    ctx.arc(pf.x, pf.y, CANCEL_PULL_DIST * cam.s, 0, Math.PI * 2);
    ctx.fillStyle = hud.cancelActive ? "rgba(226,59,46,0.28)" : "rgba(255,255,255,0.06)";
    ctx.fill();
    ctx.strokeStyle = hud.cancelActive ? "#e23b2e" : "rgba(255,210,122,0.4)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (!hud.cancelActive) {
      ctx.strokeStyle = "rgba(255,210,122,0.82)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pf.x, pf.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.fillStyle = hud.cancelActive ? "#e23b2e" : "#ffd27a";
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
    ctx.fill();
    if (hud.cancelActive) {
      ctx.font = "700 11px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#ff8a7a";
      ctx.textAlign = "center";
      ctx.fillText("× Release to cancel", pf.x, pf.y - CANCEL_PULL_DIST * cam.s - 8);
    }
    ctx.restore();
  }

  if (aim && hud.sightline !== "off") {
    const prev =
      hud.preview ??
      simulatePreview(
        m.world,
        actor.id,
        parseShot({
          place: actor.pos,
          yawDeg: snapYaw(radToDeg(actor.angle), hud.precision),
          contactT: aim.contactT,
          aimDeg: aim.aimDeg,
          power: aim.power,
        }),
        m.openingFlick,
        m.rules,
      );
    const hasHit = prev.hitAt !== null;
    const color = prev.selfOut ? "#e23b2e" : hasHit ? "#7dffb2" : "#f4e27a";

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    // Colorblind-safe dash distinctions: solid = hit, dashed = travel, dotted = danger
    ctx.setLineDash(prev.selfOut ? [3, 4] : hasHit ? [] : [7, 5]);
    const endScreen = strokePolyline(ctx, cam, prev.attackerPath, dw, dd);
    ctx.setLineDash([]);

    if (endScreen) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(endScreen.x, endScreen.y, hasHit ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (prev.hitAt) {
      const hitPt = toScreen(cam, prev.hitAt, dw, dd);
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hitPt.x, hitPt.y, 9, 0, Math.PI * 2);
      ctx.stroke();

      if (hud.sightline === "full" || (hud.sightline === "balanced" && prev.opponentPath.length > 1)) {
        const oppColor = prev.opponentOut ? "#ff7a6b" : "#7dffb2";
        ctx.strokeStyle = oppColor;
        ctx.fillStyle = oppColor;
        ctx.lineWidth = 2.3;
        ctx.setLineDash([4, 3]);
        const deflEnd = strokePolyline(ctx, cam, prev.opponentPath, dw, dd);
        ctx.setLineDash([]);
        if (deflEnd && prev.opponentPath.length >= 2) {
          const prevPt = toScreen(cam, prev.opponentPath[prev.opponentPath.length - 2]!, dw, dd);
          const ang = Math.atan2(deflEnd.y - prevPt.y, deflEnd.x - prevPt.x);
          const head = 8;
          ctx.beginPath();
          ctx.moveTo(deflEnd.x, deflEnd.y);
          ctx.lineTo(deflEnd.x - head * Math.cos(ang - 0.5), deflEnd.y - head * Math.sin(ang - 0.5));
          ctx.lineTo(deflEnd.x - head * Math.cos(ang + 0.5), deflEnd.y - head * Math.sin(ang + 0.5));
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  drawBead(ctx, cam, actor, contactT, dw, dd, m.phase === "place", m.simClock);
}
