import type { MatchState } from "../match/match.ts";
import { v } from "../physics/vec2.ts";
import { toScreen, type Cam } from "./camera.ts";

export function drawEffects(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  m: MatchState,
  viewW: number,
  viewH: number,
  showOnboardingCue: boolean,
): void {
  const dw = m.world.desk.w;
  const dd = m.world.desk.d;

  // Dynamic ability slick zones (Gel Add Lubricant Arc & Hero Capillary Spill)
  for (const dz of m.world.dynamicZones) {
    const center = toScreen(cam, v(dz.x + dz.w * 0.5, dz.y + dz.h * 0.5), dw, dd);
    const rw = dz.w * cam.s * 0.5;
    const rh = dz.h * cam.s * 0.5;
    const alpha = dz.turnsLeft >= 2 ? 0.42 : 0.24;
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate((cam.baseDeg * Math.PI) / 180 + cam.seat * Math.PI);
    ctx.fillStyle = dz.source === "gel" ? `rgba(61, 255, 176, ${alpha})` : `rgba(28, 72, 178, ${alpha})`;
    ctx.strokeStyle = dz.source === "gel" ? "rgba(180, 255, 224, 0.55)" : "rgba(130, 178, 255, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(6, rw), Math.max(4, rh), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  for (const st of m.world.stains) {
    const p = toScreen(cam, st, dw, dd);
    ctx.fillStyle = "rgba(18,44,110,0.36)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 10, 6, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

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

  if (m.callout && !m.ko) {
    const alpha = Math.min(1, m.callout.ttl * 1.6);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.font = `900 ${Math.max(20, Math.min(viewW, viewH) * 0.048)}px Impact, Haettenschweiler, sans-serif`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#0e1d16";
    ctx.fillStyle =
      m.callout.tone === "danger" ? "#ff8a7a" : m.callout.tone === "ink" ? "#8fd0ff" : "#f4e27a";
    const y = viewH * 0.21;
    ctx.strokeText(m.callout.text, viewW / 2, y);
    ctx.fillText(m.callout.text, viewW / 2, y);
    ctx.restore();
  }

  // First-run 5-second visual pull cue (no reading required)
  if (showOnboardingCue && (m.phase === "place" || m.phase === "aim") && m.turn === 0) {
    const pen = m.world.pens[0];
    const pScreen = toScreen(cam, pen.pos, dw, dd);
    const wave = (m.simClock * 0.9) % 1;
    const pullBack = toScreen(cam, v(pen.pos.x - 12 * wave, pen.pos.y), dw, dd);
    ctx.save();
    ctx.strokeStyle = "rgba(244, 226, 122, 0.78)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(pScreen.x, pScreen.y);
    ctx.lineTo(pullBack.x, pullBack.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(244, 226, 122, 0.9)";
    ctx.beginPath();
    ctx.arc(pullBack.x, pullBack.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = "700 12px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#f3efe4";
    ctx.fillText("Pull back to flick!", pScreen.x, pScreen.y - 22);
    ctx.restore();
  }
}
