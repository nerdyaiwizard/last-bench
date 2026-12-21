import { cappedPower, type AimPrecision } from "../input/command.ts";
import { KEY_HELP } from "../input/keys.ts";
import type { MatchState } from "../match/match.ts";
import { rayToDeskDist } from "../physics/edge.ts";
import type { PreviewResult } from "../physics/preview.ts";
import { degToRad, radToDeg, v, wrapDeg } from "../physics/vec2.ts";
import { travelIfPower } from "../physics/world.ts";
import type { AimPreview } from "../render/aim-overlay.ts";

export interface HudViewModel {
  charging: boolean;
  assist: boolean;
  precision: AimPrecision;
  replaying: boolean;
  botThinking: boolean;
  cancelActive: boolean;
  preview?: PreviewResult | null;
}

interface HudNodes {
  p0: HTMLSpanElement;
  p1: HTMLSpanElement;
  meta: HTMLSpanElement;
  phase: HTMLDivElement;
  telemetry: HTMLDivElement;
  powerRow: HTMLDivElement;
  barFill: HTMLDivElement;
  barCap: HTMLDivElement;
  powerLabel: HTMLSpanElement;
}

const mounts = new WeakMap<HTMLElement, HudNodes>();

function ensureMount(root: HTMLElement): HudNodes {
  const existing = mounts.get(root);
  if (existing && root.children.length > 0) return existing;

  root.innerHTML = `
    <div class="hud-top">
      <div class="hud-score">
        <span data-hud-p0 class="idle"></span>
        <span class="idle">–</span>
        <span data-hud-p1 class="idle"></span>
        <span data-hud-meta class="meta"></span>
      </div>
      <div data-hud-phase class="hud-phase" aria-live="polite"></div>
      <div data-hud-telemetry class="hud-telemetry"></div>
      <div data-hud-power class="hud-power" style="display:none">
        <div class="hud-bar">
          <div data-hud-fill class="hud-bar-fill"></div>
          <div data-hud-cap class="hud-bar-cap" style="display:none"></div>
        </div>
        <span data-hud-plabel class="hud-power-label"></span>
      </div>
    </div>
    <div class="hud-help"></div>`;

  root.querySelector(".hud-help")!.textContent = KEY_HELP;
  const nodes: HudNodes = {
    p0: root.querySelector<HTMLSpanElement>("[data-hud-p0]")!,
    p1: root.querySelector<HTMLSpanElement>("[data-hud-p1]")!,
    meta: root.querySelector<HTMLSpanElement>("[data-hud-meta]")!,
    phase: root.querySelector<HTMLDivElement>("[data-hud-phase]")!,
    telemetry: root.querySelector<HTMLDivElement>("[data-hud-telemetry]")!,
    powerRow: root.querySelector<HTMLDivElement>("[data-hud-power]")!,
    barFill: root.querySelector<HTMLDivElement>("[data-hud-fill]")!,
    barCap: root.querySelector<HTMLDivElement>("[data-hud-cap]")!,
    powerLabel: root.querySelector<HTMLSpanElement>("[data-hud-plabel]")!,
  };
  mounts.set(root, nodes);
  return nodes;
}

export function clearHud(root: HTMLElement): void {
  mounts.delete(root);
  root.innerHTML = "";
}

function setText(el: Element, next: string): void {
  if (el.textContent !== next) el.textContent = next;
}

export function renderHud(
  root: HTMLElement,
  m: MatchState,
  aim: AimPreview | null,
  contactT: number,
  vm: HudViewModel,
): void {
  const n = ensureMount(root);
  const p = m.world.pens[m.turn];
  const yaw = wrapDeg(radToDeg(p.angle));
  const aimDeg = aim ? aim.aimDeg : yaw;
  const p0Active = m.turn === 0 && (m.phase === "place" || m.phase === "aim");
  const p1Active = m.turn === 1 && (m.phase === "place" || m.phase === "aim");
  const cgTag = m.commonGround ? " · CG Lv.3" : "";
  const modeMeta = m.practice
    ? `PRACTICE · ${m.practiceOuts} out${m.practiceOuts === 1 ? "" : "s"}`
    : m.rules.periodSix && (m.phase === "place" || m.phase === "aim")
      ? `BO${m.rules.bestOf}${cgTag} · Sir ${m.turnTimer.toFixed(1)}s`
      : `BO${m.rules.bestOf}${cgTag}`;

  const p0Tag = !m.fighters[0].human && m.fighters[0].botId ? "[Bot] " : "";
  const p1Tag = !m.fighters[1].human && m.fighters[1].botId ? "[Bot] " : "";
  n.p0.className = p0Active ? "active" : "idle";
  setText(n.p0, `${p0Active ? "▸ " : ""}${p0Tag}${m.fighters[0].name} (L${m.world.pens[0].level})  ${m.scores[0]}`);
  n.p1.className = p1Active ? "active" : "idle";
  setText(n.p1, `${m.scores[1]}  ${p1Tag}${m.fighters[1].name} (L${m.world.pens[1].level})${p1Active ? " ◂" : ""}`);
  setText(n.meta, modeMeta);

  const phaseText = vm.replaying
    ? "REPLAY · kill-cam playback"
    : vm.botThinking
      ? `${m.fighters[m.turn].name.toUpperCase()} [BOT] · lining up shot...`
      : m.phase === "place"
        ? "PLACE · drag pen to move · pull anywhere to flick"
        : m.phase === "aim"
          ? vm.cancelActive
            ? "CANCEL · release inside ring to abort"
            : vm.charging
              ? "CHARGE · release Space to flick"
              : "AIM · release or Enter to flick · Esc cancel"
          : m.phase.toUpperCase();

  n.phase.className = vm.charging ? "hud-phase charge" : "hud-phase";
  setText(n.phase, phaseText);

  const precLabel =
    vm.precision === "ultra" ? "0.10°" : vm.precision === "coarse" ? "1.50°" : "0.25°";
  setText(
    n.telemetry,
    `yaw ${yaw.toFixed(2)}°  aim ${aimDeg.toFixed(2)}°  contact ${(contactT * 100).toFixed(0)}%  step ${precLabel}  assist ${vm.assist ? "on" : "off"}`,
  );

  if (!aim) {
    n.powerRow.style.display = "none";
    return;
  }

  n.powerRow.style.display = "flex";
  const effPower = cappedPower(aim.power, m.openingFlick, m.rules.openingCap);
  const isCapped = m.openingFlick && m.rules.openingCap && aim.power > effPower;
  const dir = v(Math.cos(degToRad(aim.aimDeg)), Math.sin(degToRad(aim.aimDeg)));
  const edgeDist = rayToDeskDist(p.pos, dir, m.world.desk);
  const travel = travelIfPower(p, effPower);
  const prev = vm.preview;
  const danger = prev ? prev.selfOut || (prev.hitAt === null && travel > edgeDist) : travel > edgeDist;

  n.barFill.className = `hud-bar-fill ${danger ? "danger" : vm.charging ? "charge" : ""}`;
  n.barFill.style.width = `${(effPower * 100).toFixed(1)}%`;

  if (isCapped) {
    const capWidth = Math.max(0, (aim.power - effPower) * 100);
    n.barCap.style.display = "block";
    n.barCap.style.left = `${(effPower * 100).toFixed(1)}%`;
    n.barCap.style.width = `${capWidth.toFixed(1)}%`;
  } else {
    n.barCap.style.display = "none";
  }

  const capTag = isCapped ? " · opening cap" : "";
  const edgeTag = danger ? " · may go off" : prev?.opponentOut ? " · K.O. line!" : "";
  n.powerLabel.className = danger ? "hud-power-label danger" : "hud-power-label";
  setText(n.powerLabel, `power ${(effPower * 100).toFixed(0)}%  travel ~${travel.toFixed(0)}cm${capTag}${edgeTag}`);
}
