import { cappedPower, parseShot, snapYaw, type AimPrecision } from "../input/command.ts";
import { KEY_HELP } from "../input/keys.ts";
import type { MatchState } from "../match/match.ts";
import { rayToDeskDist } from "../physics/edge.ts";
import { simulatePreview } from "../physics/preview.ts";
import { degToRad, radToDeg, v, wrapDeg } from "../physics/vec2.ts";
import { travelIfPower } from "../physics/world.ts";
import type { AimPreview } from "../render/aim-overlay.ts";
import { esc } from "./escape.ts";

export interface HudViewModel {
  charging: boolean;
  assist: boolean;
  precision: AimPrecision;
  replaying: boolean;
  botThinking: boolean;
  cancelActive: boolean;
}

export function renderHud(
  root: HTMLElement,
  m: MatchState,
  aim: AimPreview | null,
  contactT: number,
  vm: HudViewModel,
): void {
  const p = m.world.pens[m.turn];
  const yaw = wrapDeg(radToDeg(p.angle));
  const aimDeg = aim ? aim.aimDeg : yaw;
  const p0Active = m.turn === 0 && (m.phase === "place" || m.phase === "aim");
  const p1Active = m.turn === 1 && (m.phase === "place" || m.phase === "aim");
  const modeMeta = m.practice
    ? `PRACTICE · ${m.practiceOuts} out${m.practiceOuts === 1 ? "" : "s"}`
    : `BO${m.rules.bestOf}`;

  const phaseText = vm.replaying
    ? "REPLAY · kill-cam playback"
    : vm.botThinking
      ? `${m.fighters[m.turn].name.toUpperCase()} · lining up shot...`
      : m.phase === "place"
        ? "PLACE · drag pen to move · pull anywhere to flick"
        : m.phase === "aim"
          ? vm.cancelActive
            ? "CANCEL · release inside ring to abort"
            : vm.charging
              ? "CHARGE · release Space to flick"
              : "AIM · release or Enter to flick · Esc cancel"
          : m.phase.toUpperCase();

  const precLabel =
    vm.precision === "ultra" ? "0.10°" : vm.precision === "coarse" ? "1.50°" : "0.25°";

  let powerHtml = "";
  if (aim) {
    const effPower = cappedPower(aim.power, m.openingFlick, m.rules.openingCap);
    const isCapped = m.openingFlick && m.rules.openingCap && aim.power > effPower;
    const dir = v(Math.cos(degToRad(aim.aimDeg)), Math.sin(degToRad(aim.aimDeg)));
    const edgeDist = rayToDeskDist(p.pos, dir, m.world.desk);
    const travel = travelIfPower(p, effPower);
    const cmd = parseShot({
      place: p.pos,
      yawDeg: snapYaw(yaw, vm.precision),
      contactT: aim.contactT,
      aimDeg: aim.aimDeg,
      power: aim.power,
    });
    const prev = simulatePreview(m.world, m.turn, cmd, m.openingFlick, m.rules, 64);
    const danger = prev.selfOut || (prev.hitAt === null && travel > edgeDist);
    const fillCls = danger ? "danger" : vm.charging ? "charge" : "";
    const capWidth = isCapped ? Math.max(0, (aim.power - effPower) * 100) : 0;
    const capTag = isCapped ? " · opening cap" : "";
    const edgeTag = danger ? " · may go off" : prev.opponentOut ? " · K.O. line!" : "";

    powerHtml = `
      <div class="hud-power">
        <div class="hud-bar">
          <div class="hud-bar-fill ${fillCls}" style="width:${(effPower * 100).toFixed(1)}%"></div>
          ${isCapped ? `<div class="hud-bar-cap" style="left:${(effPower * 100).toFixed(1)}%;width:${capWidth.toFixed(1)}%"></div>` : ""}
        </div>
        <span class="hud-power-label ${danger ? "danger" : ""}">power ${(effPower * 100).toFixed(0)}%  travel ~${travel.toFixed(0)}cm${capTag}${edgeTag}</span>
      </div>`;
  }

  root.innerHTML = `
    <div class="hud-top">
      <div class="hud-score">
        <span class="${p0Active ? "active" : "idle"}">${p0Active ? "▸ " : ""}${esc(m.fighters[0].name)}  ${m.scores[0]}</span>
        <span class="idle">–</span>
        <span class="${p1Active ? "active" : "idle"}">${m.scores[1]}  ${esc(m.fighters[1].name)}${p1Active ? " ◂" : ""}</span>
        <span class="meta">${esc(modeMeta)}</span>
      </div>
      <div class="hud-phase ${vm.charging ? "charge" : ""}" aria-live="polite">${esc(phaseText)}</div>
      <div class="hud-telemetry">yaw ${yaw.toFixed(2)}°  aim ${aimDeg.toFixed(2)}°  contact ${(contactT * 100).toFixed(0)}%  step ${precLabel}  assist ${vm.assist ? "on" : "off"}</div>
      ${powerHtml}
    </div>
    <div class="hud-help">${esc(KEY_HELP)}</div>`;
}
