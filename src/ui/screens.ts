import { BOTS, nextRival, type BotDef } from "../bots/bots.ts";
import { ARENAS, isValidArenaId, type ArenaId } from "../desks/arenas.ts";
import { KEY_HELP } from "../input/keys.ts";
import type { HouseRules } from "../match/rules.ts";
import { DRILLS, type DrillDef } from "../modes/drills.ts";
import { todayIsoDate } from "../modes/daily.ts";
import type { GauntletPerk } from "../modes/gauntlet.ts";
import { ROSTER, isValidPenId, type Mods } from "../pens/roster.ts";
import {
  effectiveDailyStreak,
  totalDrillStars,
  type ControlPrefs,
  type PortraitPassMode,
  type SaveV2,
  type SightlineMode,
  type TouchMode,
} from "../storage/save.ts";
import { shareOrDownloadCard } from "./cards.ts";
import { cleanName, esc } from "./escape.ts";
import { detectSetupLegality } from "./legality.ts";

export type Mode = "practice" | "pass" | "bot" | "drills" | "daily" | "gauntlet";

export interface SetupData {
  mode: Mode;
  box: SaveV2;
  rules: HouseRules;
  botId: string;
  arenaId: ArenaId;
  p2PenId: string;
  p2Mods: Mods;
}

export interface SetupValues {
  p1Mods: Mods;
  p2Mods: Mods;
  rules: HouseRules;
  reducedMotion: boolean;
  prefs: ControlPrefs;
  botId: string;
  arenaId: ArenaId;
  p2PenId: string;
  p1Name: string;
  p2Name: string;
}

export function renderMenu(
  overlay: HTMLElement,
  box: SaveV2,
  todayIso: string,
  onSelect: (mode: Mode) => void,
  onToggleMute?: () => void,
): void {
  const beaten = box.beatenBots.length;
  const drillTotal = totalDrillStars(box);
  const dailyDone = box.daily.lastDate === todayIso;
  const dailyStreak = effectiveDailyStreak(box, todayIso);
  const stats =
    box.wins + box.losses > 0 || beaten > 0 || drillTotal > 0 || box.gauntletBest > 0
      ? `<div class="stats">
          <span><strong>${box.wins}–${box.losses}</strong> W–L</span>
          <span><strong>${box.streak}</strong> Streak</span>
          <span><strong>${beaten}/${BOTS.length}</strong> Bench</span>
          <span><strong>${drillTotal}/${DRILLS.length * 3}★</strong> Drills</span>
          <span><strong>W${box.gauntletBest}</strong> Gauntlet</span>
        </div>`
      : "";
  overlay.innerHTML = `
    <div class="panel home">
      <p class="chalk">Class 8-B · Last bench · Period 6</p>
      <h1>LAST BENCH</h1>
      <p class="tag">Two pens. Five school desks. Pull anywhere to flick, drag the barrel to place, send theirs to the floor.</p>
      ${stats}
      <div class="col">
        <button data-go="practice">Practice desk</button>
        <button data-go="pass">Pass &amp; Play</button>
        <button data-go="bot">Vs last bench</button>
      </div>
      <div class="mode-row">
        <button data-go="drills">
          <strong>Chalkboard Drills</strong>
          <span>${drillTotal}/${DRILLS.length * 3} ★</span>
        </button>
        <button data-go="daily">
          <strong>Daily Drill</strong>
          <span>${dailyDone ? `Done ✓ · ${dailyStreak}d` : `Play · ${dailyStreak}d streak`}</span>
        </button>
        <button data-go="gauntlet">
          <strong>Recess Gauntlet</strong>
          <span>Best: Wave ${box.gauntletBest}</span>
        </button>
      </div>
      <div class="menu-foot">
        <p class="hint">${esc(KEY_HELP)}</p>
        <button type="button" class="menu-mute" data-menu-mute>${box.muted ? "Sound: Off" : "Sound: On"}</button>
      </div>
    </div>`;
  overlay.querySelectorAll("button[data-go]").forEach((b) => {
    b.addEventListener("click", () => {
      const go = (b as HTMLButtonElement).dataset.go as Mode;
      if (go === "practice" || go === "pass" || go === "bot" || go === "drills" || go === "daily" || go === "gauntlet") {
        onSelect(go);
      }
    });
  });
  overlay.querySelector("[data-menu-mute]")?.addEventListener("click", () => {
    onToggleMute?.();
  });
}

export function renderDrills(
  overlay: HTMLElement,
  box: SaveV2,
  onPickDrill: (drill: DrillDef) => void,
  onDaily: () => void,
  onBack: () => void,
): void {
  const dailyStreak = effectiveDailyStreak(box, todayIsoDate());
  const cards = DRILLS.map((d) => {
    const s = box.drillStars[d.id] ?? 0;
    const starText = "★".repeat(s) + "☆".repeat(3 - s);
    return `<button type="button" class="drill-card" data-drill-id="${esc(d.id)}">
      <div class="pen-head"><strong>#${d.num} ${esc(d.title)}</strong><span class="stars">${starText}</span></div>
      <small>${esc(d.hint)}</small>
    </button>`;
  }).join("");

  overlay.innerHTML = `
    <div class="panel">
      <button class="back" data-back>← corridor</button>
      <h2>Chalkboard Drills (${totalDrillStars(box)}/${DRILLS.length * 3} ★)</h2>
      <p class="hint">Earn 5 ★ across any drills to unlock <strong>Max-Tip Sniper</strong>.</p>
      <div class="row">
        <button type="button" class="go" data-play-daily>Play Today's Daily Drill (${dailyStreak}d streak)</button>
      </div>
      <div class="drills-grid">${cards}</div>
    </div>`;

  overlay.querySelector("[data-back]")!.addEventListener("click", onBack);
  overlay.querySelector("[data-play-daily]")!.addEventListener("click", onDaily);
  overlay.querySelectorAll("[data-drill-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = (btn as HTMLElement).dataset.drillId!;
      const found = DRILLS.find((x) => x.id === id);
      if (found) onPickDrill(found);
    });
  });
}

export function renderGauntletDraft(
  overlay: HTMLElement,
  waveCleared: number,
  perks: GauntletPerk[],
  onPickPerk: (perk: GauntletPerk) => void,
  onQuit: () => void,
): void {
  const cards = perks
    .map(
      (p) => `<button type="button" class="perk-card" data-perk="${esc(p.id)}">
        <strong>${esc(p.name)}</strong>
        <span>${esc(p.desc)}</span>
      </button>`,
    )
    .join("");

  overlay.innerHTML = `
    <div class="panel">
      <p class="chalk">Recess Gauntlet</p>
      <h2>Wave ${waveCleared} Cleared!</h2>
      <p class="tag">Pick 1 Jugaad upgrade before Wave ${waveCleared + 1}:</p>
      <div class="perks-grid">${cards}</div>
      <div class="row">
        <button type="button" data-quit>Corridor (end run)</button>
      </div>
    </div>`;

  overlay.querySelectorAll("[data-perk]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pid = (btn as HTMLElement).dataset.perk!;
      const perk = perks.find((p) => p.id === pid);
      if (perk) onPickPerk(perk);
    });
  });
  overlay.querySelector("[data-quit]")!.addEventListener("click", onQuit);
}

function renderLadder(beatenBots: string[], selectedId: string): string {
  const next = nextRival(beatenBots);
  const items = BOTS.map((b, idx) => {
    const beaten = beatenBots.includes(b.id);
    const active = b.id === selectedId;
    const isNext = next?.id === b.id;
    const cls = ["rung", beaten ? "beaten" : "", active ? "active" : "", isNext ? "next" : ""]
      .filter(Boolean)
      .join(" ");
    return `<button type="button" class="${cls}" data-rival="${esc(b.id)}">
      <span>${idx + 1}. ${esc(b.name)}</span>
      <em>${beaten ? "✓" : isNext ? "Next" : ""}</em>
    </button>`;
  }).join("");
  return `<h3>Bench ladder (${beatenBots.length}/${BOTS.length})</h3><div class="ladder">${items}</div>`;
}

function renderModFields(prefix: string, mods: Mods): string {
  return `
    <div class="mods">
      <label>Tape (${mods.tape}) <input id="${prefix}tape" type="range" min="0" max="3" step="1" value="${mods.tape}"></label>
      <label><input id="${prefix}cap" type="checkbox" ${mods.doubleCap ? "checked" : ""}> Double cap</label>
      <label><input id="${prefix}coin" type="checkbox" ${mods.coin ? "checked" : ""}> Coin in barrel</label>
      <label><input id="${prefix}rubber" type="checkbox" ${mods.rubber ? "checked" : ""}> Rubber band</label>
      <label><input id="${prefix}refill" type="checkbox" ${mods.extraRefill ? "checked" : ""}> Extra refill</label>
    </div>`;
}

export function renderSetup(
  overlay: HTMLElement,
  data: SetupData,
  p1Mods: Mods,
  handlers: {
    onBack: () => void;
    onPickPen: (penId: string) => void;
    onPickRival: (botId: string) => void;
    onFixLegality?: () => void;
    onStart: () => void;
  },
): void {
  const { mode, box, rules, botId, arenaId, p2PenId, p2Mods } = data;
  const bots = BOTS.map(
    (b) =>
      `<option value="${esc(b.id)}" ${b.id === botId ? "selected" : ""}>${esc(b.name)} — ${esc(b.blurb)}</option>`,
  ).join("");
  const arenas = ARENAS.map(
    (a) =>
      `<option value="${esc(a.id)}" ${a.id === arenaId ? "selected" : ""}>${esc(a.name)} — ${esc(a.blurb)}</option>`,
  ).join("");
  const p2Pens = ROSTER.map(
    (p) =>
      `<option value="${esc(p.id)}" ${p.id === p2PenId ? "selected" : ""}>${esc(p.name)} — ${esc(p.blurb)}</option>`,
  ).join("");

  const pens = ROSTER.map((p) => {
    const owned = box.owned.includes(p.id);
    const locked = mode === "bot" && !owned;
    const xp = box.penXp[p.id] ?? 0;
    const badge = locked
      ? `<span class="pen-badge">Win it</span>`
      : xp > 0
        ? `<span class="pen-badge">${xp} XP</span>`
        : owned && mode === "bot"
          ? `<span class="pen-badge">Owned</span>`
          : "";
    return `<button class="pen ${box.equipped === p.id ? "on" : ""}" data-pen="${esc(p.id)}" ${locked ? "disabled" : ""}>
      <div class="pen-head"><strong>${esc(p.name)}</strong>${badge}</div>
      <span>${esc(p.blurb)}</span>
      <em>${esc(p.vice)}</em>
    </button>`;
  }).join("");

  const passFields =
    mode === "pass"
      ? `<h3>Players &amp; P2 setup</h3>
         <div class="names">
           <label>P1 name <input id="p1name" type="text" maxlength="16" value="${esc(box.p1Name)}"></label>
           <label>P2 name <input id="p2name" type="text" maxlength="16" value="${esc(box.p2Name)}"></label>
         </div>
         <select id="p2pen" aria-label="Player 2 pen">${p2Pens}</select>
         <h4>Player 2 Jugaad</h4>
         ${renderModFields("p2_", p2Mods)}`
      : "";

  const botSection =
    mode === "bot"
      ? `${renderLadder(box.beatenBots, botId)}
         <h3>Opposite bench</h3>
         <select id="bot">${bots}</select>`
      : "";

  const activeBot = mode === "bot" ? (BOTS.find((b) => b.id === botId) ?? BOTS[0]!) : null;
  const legalityIssue =
    mode === "practice"
      ? null
      : detectSetupLegality(
          rules,
          box.equipped,
          p1Mods,
          mode === "pass" ? p2PenId : activeBot?.penId,
          mode === "pass" ? p2Mods : activeBot?.mods,
          mode === "pass" ? "P2" : activeBot?.name,
        );

  const legalityBanner = legalityIssue
    ? `<div class="legality-warn">
         <span>⚠ ${esc(legalityIssue)}</span>
         <button type="button" data-fix-legal>Fix loadout</button>
       </div>`
    : "";

  overlay.innerHTML = `
    <div class="panel setup">
      <button class="back" data-back>← corridor</button>
      <h2>Geometry box</h2>
      ${legalityBanner}
      <div class="pens">${pens}</div>
      ${mode === "bot" ? `<p class="hint">Win a locked pen by beating its owner with <strong>Winner keeps the pen</strong> enabled — or test every pen freely in Practice &amp; Pass &amp; Play.</p>` : ""}
      <h3>${mode === "pass" ? "Player 1 Jugaad" : "Jugaad"}</h3>
      ${renderModFields("", p1Mods)}
      <h3>House rules</h3>
      <div class="mods">
        <label><input id="centre" type="checkbox" ${rules.centreOut ? "checked" : ""}> Centre-out</label>
        <label><input id="capflick" type="checkbox" ${rules.openingCap ? "checked" : ""}> Opening flick capped (42%)</label>
        <label><input id="firstko" type="checkbox" ${rules.firstTurnKoBan ? "checked" : ""}> No first-turn KO</label>
        <label><input id="nometal" type="checkbox" ${rules.noMetal ? "checked" : ""}> No metal</label>
        <label><input id="original" type="checkbox" ${rules.originalOnly ? "checked" : ""}> Original only (no coin)</label>
        <label><input id="keeps" type="checkbox" ${rules.winnerKeeps ? "checked" : ""}> Winner keeps the pen</label>
        <label><input id="hexsnap" type="checkbox" ${rules.hexSnap ? "checked" : ""}> Hex pencil snap</label>
        <label><input id="snappersists" type="checkbox" ${rules.snapPersists ? "checked" : ""}> Stub stays snapped</label>
        <label><input id="periodsix" type="checkbox" ${rules.periodSix ? "checked" : ""}> Period 6 (Sir 12s clock)</label>
        <label><input id="motion" type="checkbox" ${box.reducedMotion ? "checked" : ""}> Reduced KO motion</label>
      </div>
      <label class="inline-select">Desk surface <select id="arena">${arenas}</select></label>
      <h3>Controls &amp; Feel</h3>
      <div class="mods">
        <label class="inline-select">Touch flick
          <select id="touchmode">
            <option value="pull" ${box.prefs.touchMode === "pull" ? "selected" : ""}>Pull anywhere (precise)</option>
            <option value="swipe" ${box.prefs.touchMode === "swipe" ? "selected" : ""}>Direct swipe (arcade)</option>
          </select>
        </label>
        <label class="inline-select">Sightline
          <select id="sightline">
            <option value="balanced" ${box.prefs.sightline === "balanced" ? "selected" : ""}>Balanced</option>
            <option value="full" ${box.prefs.sightline === "full" ? "selected" : ""}>Full path</option>
            <option value="off" ${box.prefs.sightline === "off" ? "selected" : ""}>Purist (off)</option>
          </select>
        </label>
        <label class="inline-select">Portrait 2P
          <select id="passportrait">
            <option value="flip" ${box.prefs.portraitPassMode === "flip" ? "selected" : ""}>Auto-flip seat</option>
            <option value="tabletop" ${box.prefs.portraitPassMode === "tabletop" ? "selected" : ""}>Tabletop face-off</option>
          </select>
        </label>
        <label><input id="confirmfire" type="checkbox" ${box.prefs.confirmFire ? "checked" : ""}> Lock &amp; tap Flick button</label>
        <label><input id="haptics" type="checkbox" ${box.prefs.haptics ? "checked" : ""}> Haptic vibration</label>
      </div>
      ${mode !== "practice" ? `<label class="inline-select">Match length <select id="bestof"><option value="3" ${rules.bestOf === 3 ? "selected" : ""}>Best of 3 (first to 2)</option><option value="5" ${rules.bestOf === 5 ? "selected" : ""}>Best of 5 (first to 3)</option></select></label>` : ""}
      ${botSection}
      ${passFields}
      <button class="go" data-start>Sit down</button>
    </div>`;

  overlay.querySelector("[data-back]")!.addEventListener("click", handlers.onBack);
  overlay.querySelector("[data-fix-legal]")?.addEventListener("click", () => {
    handlers.onFixLegality?.();
  });
  for (const id of ["tape", "p2_tape"]) {
    const tapeInput = overlay.querySelector<HTMLInputElement>(`#${id}`);
    tapeInput?.addEventListener("input", () => {
      const label = tapeInput.parentElement;
      if (label && label.firstChild) label.firstChild.textContent = `Tape (${tapeInput.value}) `;
    });
  }
  overlay.querySelectorAll("[data-pen]").forEach((btn) => {
    btn.addEventListener("click", () => {
      handlers.onPickPen((btn as HTMLElement).dataset.pen!);
    });
  });
  overlay.querySelectorAll("[data-rival]").forEach((btn) => {
    btn.addEventListener("click", () => {
      handlers.onPickRival((btn as HTMLElement).dataset.rival!);
    });
  });
  overlay.querySelector("[data-start]")!.addEventListener("click", handlers.onStart);
}

function readMods(overlay: HTMLElement, prefix: string, fallback: Mods): Mods {
  const $ = (id: string) => overlay.querySelector<HTMLInputElement>(`#${prefix}${id}`);
  if (!$("tape") && !$("cap")) return { ...fallback };
  const tapeRaw = Number($("tape")?.value ?? 0);
  const tape = (Number.isFinite(tapeRaw) ? Math.max(0, Math.min(3, Math.round(tapeRaw))) : 0) as 0 | 1 | 2 | 3;
  return {
    tape,
    doubleCap: Boolean($("cap")?.checked),
    coin: Boolean($("coin")?.checked),
    rubber: Boolean($("rubber")?.checked),
    extraRefill: Boolean($("refill")?.checked),
  };
}

export function readSetupValues(
  overlay: HTMLElement,
  prev: SetupData,
  prevP1Mods: Mods,
): SetupValues {
  const $ = (id: string) => overlay.querySelector<HTMLInputElement>(`#${id}`);
  const botEl = overlay.querySelector<HTMLSelectElement>("#bot");
  const arenaEl = overlay.querySelector<HTMLSelectElement>("#arena");
  const p2El = overlay.querySelector<HTMLSelectElement>("#p2pen");
  const bestOfVal = overlay.querySelector<HTMLSelectElement>("#bestof")?.value;
  const touchVal = overlay.querySelector<HTMLSelectElement>("#touchmode")?.value;
  const sightVal = overlay.querySelector<HTMLSelectElement>("#sightline")?.value;
  const passPortVal = overlay.querySelector<HTMLSelectElement>("#passportrait")?.value;

  const touchMode: TouchMode = touchVal === "swipe" ? "swipe" : touchVal === "pull" ? "pull" : prev.box.prefs.touchMode;
  const sightline: SightlineMode =
    sightVal === "full" || sightVal === "off" || sightVal === "balanced" ? sightVal : prev.box.prefs.sightline;
  const portraitPassMode: PortraitPassMode =
    passPortVal === "tabletop" ? "tabletop" : passPortVal === "flip" ? "flip" : prev.box.prefs.portraitPassMode;

  return {
    p1Mods: readMods(overlay, "", prevP1Mods),
    p2Mods: readMods(overlay, "p2_", prev.p2Mods),
    reducedMotion: Boolean($("motion")?.checked),
    prefs: {
      ...prev.box.prefs,
      touchMode,
      sightline,
      portraitPassMode,
      confirmFire: $("confirmfire") ? Boolean($("confirmfire")!.checked) : prev.box.prefs.confirmFire,
      haptics: $("haptics") ? Boolean($("haptics")!.checked) : prev.box.prefs.haptics,
    },
    rules: {
      ...prev.rules,
      centreOut: Boolean($("centre")?.checked),
      openingCap: Boolean($("capflick")?.checked),
      firstTurnKoBan: Boolean($("firstko")?.checked),
      noMetal: Boolean($("nometal")?.checked),
      originalOnly: Boolean($("original")?.checked),
      winnerKeeps: Boolean($("keeps")?.checked),
      hexSnap: $("hexsnap") ? Boolean($("hexsnap")!.checked) : prev.rules.hexSnap,
      snapPersists: $("snappersists") ? Boolean($("snappersists")!.checked) : prev.rules.snapPersists,
      periodSix: $("periodsix") ? Boolean($("periodsix")!.checked) : prev.rules.periodSix,
      bestOf: bestOfVal === "5" ? 5 : bestOfVal === "3" ? 3 : prev.rules.bestOf,
    },
    botId: botEl && BOTS.some((b) => b.id === botEl.value) ? botEl.value : prev.botId,
    arenaId: arenaEl && isValidArenaId(arenaEl.value) ? arenaEl.value : prev.arenaId,
    p2PenId: p2El && isValidPenId(p2El.value) ? p2El.value : prev.p2PenId,
    p1Name: $("p1name") ? cleanName($("p1name")!.value, "P1") : prev.box.p1Name,
    p2Name: $("p2name") ? cleanName($("p2name")!.value, "P2") : prev.box.p2Name,
  };
}

export function renderResult(
  overlay: HTMLElement,
  opts: {
    title: string;
    p1Name: string;
    p2Name: string;
    scores: [number, number];
    notice: string;
    isFoul: boolean;
    statsLine: string;
    nextBot: BotDef | null;
    shareText: string;
    hasReplay?: boolean;
    nextDrillLabel?: string;
  },
  handlers: {
    onAgain: () => void;
    onSetup: () => void;
    onMenu: () => void;
    onNextRival: (botId: string) => void;
    onReplay?: () => void;
    onNextDrill?: () => void;
  },
): void {
  const primaryBtn = opts.isFoul
    ? `<button data-setup>Open geometry box</button>`
    : `<button data-again>Ek aur</button>`;
  const nextBtn =
    !opts.isFoul && opts.nextBot
      ? `<button data-next="${esc(opts.nextBot.id)}">Next rival: ${esc(opts.nextBot.name)} →</button>`
      : "";
  const nextDrillBtn =
    !opts.isFoul && opts.nextDrillLabel
      ? `<button data-next-drill>${esc(opts.nextDrillLabel)}</button>`
      : "";
  const replayBtn = !opts.isFoul && opts.hasReplay ? `<button data-replay>▶ Watch Replay</button>` : "";
  const shareBtn = !opts.isFoul ? `<button data-share>Copy result</button>` : "";
  const cardBtn = !opts.isFoul ? `<button data-card>Save Card (PNG)</button>` : "";
  const setupAlt = !opts.isFoul ? `<button data-setup>Geometry box</button>` : "";

  overlay.innerHTML = `
    <div class="panel">
      <h2>${esc(opts.title)}</h2>
      <p>${esc(opts.p1Name)} ${opts.scores[0]} – ${opts.scores[1]} ${esc(opts.p2Name)}</p>
      ${opts.statsLine ? `<p class="hint">${esc(opts.statsLine)}</p>` : ""}
      ${opts.notice ? `<p class="notice">${esc(opts.notice)}</p>` : ""}
      <div class="row">
        ${primaryBtn}
        ${nextBtn}
        ${nextDrillBtn}
        ${replayBtn}
        ${shareBtn}
        ${cardBtn}
        ${setupAlt}
        <button data-back>Corridor</button>
      </div>
    </div>`;

  overlay.querySelector("[data-again]")?.addEventListener("click", handlers.onAgain);
  overlay.querySelector("[data-setup]")?.addEventListener("click", handlers.onSetup);
  overlay.querySelector("[data-back]")?.addEventListener("click", handlers.onMenu);
  overlay.querySelector("[data-replay]")?.addEventListener("click", () => handlers.onReplay?.());
  overlay.querySelector("[data-next-drill]")?.addEventListener("click", () => handlers.onNextDrill?.());
  const nextEl = overlay.querySelector<HTMLButtonElement>("[data-next]");
  nextEl?.addEventListener("click", () => handlers.onNextRival(nextEl.dataset.next!));
  const shareEl = overlay.querySelector<HTMLButtonElement>("[data-share]");
  shareEl?.addEventListener("click", async () => {
    try {
      await navigator.clipboard?.writeText(opts.shareText);
      shareEl.textContent = "Copied!";
    } catch {
      shareEl.textContent = "Share ready";
    }
  });
  const cardEl = overlay.querySelector<HTMLButtonElement>("[data-card]");
  cardEl?.addEventListener("click", async () => {
    try {
      const outcome = await shareOrDownloadCard(
        {
          title: opts.title,
          p1Name: opts.p1Name,
          p2Name: opts.p2Name,
          scores: opts.scores,
          subLine: opts.notice || opts.statsLine,
        },
        opts.shareText,
      );
      cardEl.textContent =
        outcome === "shared"
          ? "Shared!"
          : outcome === "downloaded"
            ? "Saved PNG!"
            : outcome === "copied"
              ? "Copied!"
              : outcome === "aborted"
                ? "Save Card (PNG)"
                : "Copy failed";
    } catch {
      cardEl.textContent = "Share failed";
    }
  });
}
