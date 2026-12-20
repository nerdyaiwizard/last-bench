import type { KoState } from "../cinema/ko.ts";
import type { MatchState } from "../match/match.ts";

export function drawKoOverlay(
  ctx: CanvasRenderingContext2D,
  m: MatchState,
  ko: KoState,
  w: number,
  h: number,
): void {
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
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.fillText("Click or press Esc / Space to continue", w / 2, h - 32);
      ctx.restore();
    }
  }
}
