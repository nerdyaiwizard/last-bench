import { BOTS, nextRival, type BotDef } from "../bots/bots.ts";
import { ARENAS, arenaById, isValidArenaId, type ArenaId } from "../desks/arenas.ts";
import { KEY_HELP } from "../input/keys.ts";
import type { HouseRules } from "../match/rules.ts";
import {
  arenaForTrophies,
  BENCH_ARENAS,
  collectionLevelFor,
  COLOSSEUM_SOFT_RESET_FACTOR,
  COLOSSEUM_THRESHOLD,
  DAILY_LUCKY_BOX_CAP,
  LOSS_SHIELD_THRESHOLD,
  nextArenaFor,
  ROAD_MILESTONES,
} from "../modes/benchRoad.ts";
import { DRILLS, type DrillDef } from "../modes/drills.ts";
import { todayIsoDate } from "../modes/daily.ts";
import type { GauntletPerk } from "../modes/gauntlet.ts";
import { isStoryChapterUnlocked, STORY_CHAPTERS, type StoryChapter } from "../modes/story.ts";
import {
  abilityRankForLevel,
  ARCHETYPE_INFO,
  COMMON_GROUND_LEVEL,
  formatPlayTime,
  isValidArchetypeId,
  isValidPenId,
  levelProgress,
  penById,
  ROSTER,
  type PenArchetypeId,
} from "../pens/roster.ts";
import { bracketLabel, type QueueType } from "../protocol/pvp.ts";
import {
  archetypeForPen,
  bonusMsForPen,
  dailyStreakStatus,
  levelForPen,
  playMsForPen,
  totalDrillStars,
  totalMasteryMsForPen,
  type ControlPrefs,
  type PortraitPassMode,
  type SaveV2,
  type SightlineMode,
  type TouchMode,
} from "../storage/save.ts";
import { shareOrDownloadCard } from "./cards.ts";
import { cleanName, esc } from "./escape.ts";
import { detectSetupLegality } from "./legality.ts";

export type Mode = "story" | "practice" | "pass" | "bot" | "common" | "ladder" | "drills" | "daily" | "gauntlet" | "road" | "lucky";

export interface SetupData {
  mode: Mode;
  box: SaveV2;
  rules: HouseRules;
  botId: string;
  arenaId: ArenaId;
  p2PenId: string;
}

export interface SetupValues {
  rules: HouseRules;
  reducedMotion: boolean;
  prefs: ControlPrefs;
  botId: string;
  arenaId: ArenaId;
  p2PenId: string;
  p1Name: string;
  p2Name: string;
  archetype: PenArchetypeId;
}

export function renderMenu(
  overlay: HTMLElement,
  box: SaveV2,
  todayIso: string,
  onSelect: (mode: Mode) => void,
  onToggleMute?: () => void,
  onChangeQueue?: (queue: QueueType) => void,
): void {
  const beaten = box.beatenBots.length;
  const drillTotal = totalDrillStars(box);
  const dailyDone = box.daily.lastDate === todayIso;
  const dailyStatus = dailyStreakStatus(box, todayIso);
  const dailyStreak = dailyStatus.streak;
  const dailySub = dailyDone
    ? `Done ✓ · ${dailyStreak}d`
    : dailyStatus.graceActive
      ? `Grace · ${dailyStreak}d ❄`
      : `Play · ${dailyStreak}d streak`;
  const storyCleared = box.story.clearedChapters.length;
  const eqPen = penById(box.equipped);
  const eqLevel = levelForPen(box, box.equipped);
  const queue = box.onlineQueuePref;
  const legendBadge = box.benchLegend ? ` · ★ Bench Legend` : "";
  const arena = arenaForTrophies(box.trophies);
  const nextArena = nextArenaFor(box.trophies);
  const colLevel = collectionLevelFor(box.penPlayMs, box.penBonusMs);
  const colosseum = box.colosseumRating ?? 0;
  const roadFloor = arena.minTrophies;
  const roadSpan = nextArena ? Math.max(1, nextArena.minTrophies - roadFloor) : 1;
  const roadPct = nextArena ? Math.min(100, Math.round(((box.trophies - roadFloor) / roadSpan) * 100)) : 100;
  const dailyBoxesUsed = box.luckyBoxes.date === todayIso ? box.luckyBoxes.openedToday : 0;
  const luckyBtn =
    box.luckyBoxes.pending > 0
      ? `<button type="button" class="lucky-cta" data-go="lucky">Open Lucky Pencil Box (${box.luckyBoxes.pending})</button>`
      : `<span class="hint">Daily Boxes: ${dailyBoxesUsed}/${DAILY_LUCKY_BOX_CAP} (instant on win)</span>`;

  const stats =
    box.wins + box.losses > 0 ||
    beaten > 0 ||
    drillTotal > 0 ||
    box.gauntletBest > 0 ||
    storyCleared > 0 ||
    box.trophies > 0
      ? `<div class="stats">
          <span><strong>${box.trophies}</strong> 🏆</span>
          <span><strong>Lv.${colLevel}</strong> Collection</span>
          <span><strong>${box.wins}–${box.losses}</strong> W–L</span>
          <span><strong>${storyCleared}/${STORY_CHAPTERS.length}</strong> Story</span>
          <span><strong>${drillTotal}/${DRILLS.length * 3}★</strong> Drills</span>
          <span><strong>W${box.gauntletBest}</strong> Gauntlet</span>
        </div>`
      : "";

  const queueDesc =
    queue === "common"
      ? `All 10 pens open · Normalized to <strong>Lv.3 Neutral</strong> (zero playtime advantage).`
      : `Real pen: <strong>${esc(eqPen.name)} (Lv.${eqLevel})</strong> · <strong>${esc(bracketLabel("ladder", eqLevel))}</strong>`;

  overlay.innerHTML = `
    <div class="panel home">
      <p class="chalk">Class 8-B · Last bench · Period 6${legendBadge}</p>
      <h1>LAST BENCH</h1>
      <p class="tag">Pure pens. Earned physics levels. Five school desks. Pull anywhere to flick and send theirs to the floor.</p>
      ${stats}
      <section class="road-strip" aria-label="Bench Road progress">
        <div class="pen-head">
          <strong>${esc(arena.name)}${box.trophies >= COLOSSEUM_THRESHOLD ? ` · ${esc(box.seasonId)} (+${colosseum} CR)` : ""}</strong>
          <span class="pen-badge">${nextArena ? `${box.trophies}/${nextArena.minTrophies} 🏆` : `${box.trophies} 🏆`}</span>
        </div>
        <div class="lv-bar"><div class="lv-fill" style="width:${roadPct}%"></div></div>
        <div class="road-actions">
          <button type="button" data-go="road">Bench Road &amp; Milestones</button>
          ${luckyBtn}
        </div>
      </section>
      <div class="col">
        <button data-go="story" class="story-cta">Story Mode — Last Bench Chronicles (${storyCleared}/${STORY_CHAPTERS.length})</button>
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
          <span>${dailySub}</span>
        </button>
        <button data-go="gauntlet">
          <strong>Recess Gauntlet</strong>
          <span>Best: Wave ${box.gauntletBest}</span>
        </button>
      </div>
      <section class="pvp-card" aria-label="Online Battleground preview">
        <div class="pvp-head">
          <strong>Online Battleground</strong>
          <span class="pen-badge">Milestone 2 Server</span>
        </div>
        <div class="pvp-tabs" role="group" aria-label="Battleground queue">
          <button type="button" class="${queue === "ladder" ? "on" : ""}" data-queue="ladder">Ladder (Real Pen)</button>
          <button type="button" class="${queue === "common" ? "on" : ""}" data-queue="common">Common Ground (Lv.3 Equal)</button>
        </div>
        <p class="pvp-info">${queueDesc}</p>
        <button type="button" class="pvp-go" data-go="${queue}">
          ${queue === "common" ? "Practice Common Ground vs Bot" : "Practice Ladder vs Bot"}
        </button>
      </section>
      <div class="menu-foot">
        <p class="hint">${esc(KEY_HELP)}</p>
        <button type="button" class="menu-mute" data-menu-mute>${box.muted ? "Sound: Off" : "Sound: On"}</button>
      </div>
    </div>`;
  overlay.querySelectorAll("button[data-go]").forEach((b) => {
    b.addEventListener("click", () => {
      const go = (b as HTMLButtonElement).dataset.go as Mode;
      onSelect(go);
    });
  });
  overlay.querySelectorAll("button[data-queue]").forEach((b) => {
    b.addEventListener("click", () => {
      const q = (b as HTMLButtonElement).dataset.queue as QueueType;
      onChangeQueue?.(q);
    });
  });
  overlay.querySelector("[data-menu-mute]")?.addEventListener("click", () => {
    onToggleMute?.();
  });
}

export function renderBenchRoad(
  overlay: HTMLElement,
  box: SaveV2,
  onOpenBox: () => void,
  onBack: () => void,
): void {
  const curArena = arenaForTrophies(box.trophies);
  const colLevel = collectionLevelFor(box.penPlayMs, box.penBonusMs);
  const colosseum = box.colosseumRating ?? 0;
  const resetPct = Math.round(COLOSSEUM_SOFT_RESET_FACTOR * 100);

  const arenaRows = BENCH_ARENAS.map((a) => {
    const reached = box.trophies >= a.minTrophies;
    const isCur = curArena.id === a.id;
    return `<div class="road-node ${reached ? "reached" : ""} ${isCur ? "current" : ""}">
      <div class="pen-head">
        <strong>Arena ${a.tier} · ${esc(a.name)}</strong>
        <span class="pen-badge">${a.minTrophies} 🏆 gate</span>
      </div>
      <small>${esc(a.blurb)}</small>
    </div>`;
  }).join("");

  const milestoneRows = ROAD_MILESTONES.map((m) => {
    const claimed = box.claimedMilestones.includes(m.id);
    return `<div class="road-milestone ${claimed ? "claimed" : ""}">
      <span><strong>${m.trophies} 🏆</strong> · ${esc(m.label)}</span>
      <span class="pen-badge">${claimed ? "Claimed ✓" : "Locked"}</span>
    </div>`;
  }).join("");

  overlay.innerHTML = `
    <div class="panel">
      <button class="back" data-back>← corridor</button>
      <p class="chalk">Bench Road (Permanent 0–${COLOSSEUM_THRESHOLD}) · Colosseum ${esc(box.seasonId)} (+${colosseum} CR) · Collection Lv.${colLevel}/50</p>
      <h2>${box.trophies} 🏆 · ${esc(curArena.name)}</h2>
      <p class="hint">Loss Shield protects all players below ${LOSS_SHIELD_THRESHOLD} 🏆, and Trophy Gates lock every unlocked Desk Arena permanently. Seasonal Colosseum Rating (+CR above ${COLOSSEUM_THRESHOLD} 🏆) soft-resets to ${resetPct}% each 28-day cycle. First ${DAILY_LUCKY_BOX_CAP} daily wins drop instant Lucky Pencil Boxes — zero wait timers.</p>
      ${box.luckyBoxes.pending > 0 ? `<button type="button" class="go lucky-cta" data-open-box>Open Lucky Pencil Box (${box.luckyBoxes.pending} ready)</button>` : ""}
      <h3>Desk Arenas &amp; Colosseum</h3>
      <div class="road-list">${arenaRows}</div>
      <h3>Trophy Road Milestones</h3>
      <div class="road-list">${milestoneRows}</div>
      <p class="hint">Local Practice · Global Colosseum leaderboard arrives with Milestone 2 WebSocket server.</p>
    </div>`;

  overlay.querySelector("[data-back]")!.addEventListener("click", onBack);
  overlay.querySelector("[data-open-box]")?.addEventListener("click", onOpenBox);
}

export function renderLuckyBoxModal(
  overlay: HTMLElement,
  state: {
    stars: 1 | 2 | 3 | 4 | 5;
    tapsLeft: number;
    penName: string;
    rewardLabel: string | null;
    pendingAfter: number;
  },
  handlers: {
    onTap: () => void;
    onDone: () => void;
    onNext?: () => void;
  },
): void {
  const starDisplay = "★".repeat(state.stars) + "☆".repeat(5 - state.stars);
  const done = state.rewardLabel !== null;
  overlay.innerHTML = `
    <div class="panel story-beat">
      <p class="chalk">Instant Drop · Zero Wait Timers</p>
      <h2>Lucky Pencil Box</h2>
      <p class="lucky-stars">${starDisplay}</p>
      ${
        done
          ? `<p class="notice">${esc(state.rewardLabel!)}</p>
             <div class="row">
               ${state.pendingAfter > 0 ? `<button type="button" class="lucky-cta" data-next-box>Open Next (${state.pendingAfter})</button>` : ""}
               <button type="button" data-done>Back to Corridor</button>
             </div>`
          : `<p class="hint">Tap to try upgrading rarity (up to 4 taps). Rewards go straight to <strong>${esc(state.penName)}</strong>.</p>
             <button type="button" class="go lucky-cta" data-tap-box>Tap Box (${state.tapsLeft} left)</button>`
      }
    </div>`;

  overlay.querySelector("[data-tap-box]")?.addEventListener("click", handlers.onTap);
  overlay.querySelector("[data-done]")?.addEventListener("click", handlers.onDone);
  overlay.querySelector("[data-next-box]")?.addEventListener("click", () => handlers.onNext?.());
}

export function renderStory(
  overlay: HTMLElement,
  box: SaveV2,
  onPickChapter: (chapter: StoryChapter) => void,
  onBack: () => void,
): void {
  const cleared = box.story.clearedChapters;
  const cards = STORY_CHAPTERS.map((ch, idx) => {
    const unlocked = isStoryChapterUnlocked(idx, cleared);
    const done = cleared.includes(ch.id);
    const rival = BOTS.find((b) => b.id === ch.botId);
    const arena = arenaById(ch.arenaId);
    const badge = done ? "Cleared ✓" : unlocked ? "Play" : "Locked";
    return `<button type="button" class="drill-card ${done ? "cleared" : ""}" data-chapter="${esc(ch.id)}" ${unlocked ? "" : "disabled"}>
      <div class="pen-head"><strong>${esc(ch.label)} · ${esc(ch.title)}</strong><span class="pen-badge">${badge}</span></div>
      <small>${esc(arena.name)} · vs ${esc(rival?.name ?? ch.botId)} [Bot] (Lv.${rival?.level ?? 1})</small>
      <small>${esc(ch.twist)}</small>
      <small class="reward-tag">Reward: ${esc(ch.rewardLabel)} + 5m bonus credit</small>
    </button>`;
  }).join("");

  overlay.innerHTML = `
    <div class="panel">
      <button class="back" data-back>← corridor</button>
      <p class="chalk">Story Mode · ${cleared.length}/${STORY_CHAPTERS.length} Chapters${box.benchLegend ? " · ★ Bench Legend" : ""}</p>
      <h2>Last Bench Chronicles</h2>
      <p class="hint">First clear of each chapter unlocks its rival's pen, awards one-time trophies, and grants <strong>+5 min bonus mastery credit</strong> (separate from verified active play hours). Replays give zero trophies.</p>
      <div class="drills-grid">${cards}</div>
    </div>`;

  overlay.querySelector("[data-back]")!.addEventListener("click", onBack);
  overlay.querySelectorAll("[data-chapter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = (btn as HTMLElement).dataset.chapter!;
      const found = STORY_CHAPTERS.find((c) => c.id === id);
      if (found) onPickChapter(found);
    });
  });
}

export function renderStoryBeat(
  overlay: HTMLElement,
  chapter: StoryChapter,
  onStart: () => void,
  onBack: () => void,
): void {
  const rival = BOTS.find((b) => b.id === chapter.botId);
  const arena = arenaById(chapter.arenaId);
  overlay.innerHTML = `
    <div class="panel story-beat">
      <button class="back" data-back>← chapters</button>
      <p class="chalk">${esc(chapter.label)} · ${esc(arena.name)}</p>
      <h2>${esc(chapter.title)}</h2>
      <div class="chalkboard-quote">
        <p>${esc(chapter.intro[0])}</p>
        <p>${esc(chapter.intro[1])}</p>
      </div>
      <p class="hint">Rival: <strong>${esc(rival?.name ?? chapter.botId)} [Bot]</strong> (${esc(penById(rival?.penId ?? "045").name)}, Lv.${rival?.level ?? 1}${rival && rival.archetype !== "neutral" ? ` ${esc(ARCHETYPE_INFO[rival.archetype].name)}` : ""}) · ${esc(chapter.twist)}</p>
      <p class="hint">First-clear reward: <strong>${esc(chapter.rewardLabel)}</strong> + 5m bonus mastery credit</p>
      <button class="go" data-start-chapter>Sit down</button>
    </div>`;

  overlay.querySelector("[data-back]")!.addEventListener("click", onBack);
  overlay.querySelector("[data-start-chapter]")!.addEventListener("click", onStart);
}

export function renderDrills(
  overlay: HTMLElement,
  box: SaveV2,
  onPickDrill: (drill: DrillDef) => void,
  onDaily: () => void,
  onBack: () => void,
): void {
  const dailyStatus = dailyStreakStatus(box, todayIsoDate());
  const dailyStreak = dailyStatus.streak;
  const dailyBtnLabel = dailyStatus.graceActive
    ? `Play Today's Daily Drill (${dailyStreak}d ❄ grace)`
    : `Play Today's Daily Drill (${dailyStreak}d streak)`;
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
        <button type="button" class="go" data-play-daily>${dailyBtnLabel}</button>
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
      <p class="tag">Pick 1 desk/physics tuning modifier before Wave ${waveCleared + 1}:</p>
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
      <span>${idx + 1}. ${esc(b.name)} (L${b.level})</span>
      <em>${beaten ? "✓" : isNext ? "Next" : ""}</em>
    </button>`;
  }).join("");
  return `<h3>Bench ladder (${beatenBots.length}/${BOTS.length})</h3><div class="ladder">${items}</div>`;
}

function renderMasteryPanel(box: SaveV2, penId: string, isCommonGround: boolean): string {
  const spec = penById(penId);
  const activeMs = playMsForPen(box, penId);
  const bonusMs = bonusMsForPen(box, penId);
  const totalMs = totalMasteryMsForPen(box, penId);
  const prog = levelProgress(totalMs);
  const effLevel = isCommonGround ? COMMON_GROUND_LEVEL : prog.level;
  const effRank = abilityRankForLevel(effLevel);
  const activeArch = isCommonGround ? "neutral" : archetypeForPen(box, penId);

  const rankBadge =
    effRank === 0
      ? `Dormant (unlocks at Lv.2 · 30m)`
      : `Rank ${effRank === 1 ? "I" : effRank === 2 ? "II" : "III"} Active`;
  const activeDesc =
    effRank === 0 ? spec.ability.ranks[0] : spec.ability.ranks[effRank - 1]!;

  const timeDetail =
    bonusMs > 0
      ? `${formatPlayTime(activeMs)} active + ${formatPlayTime(bonusMs)} bonus`
      : `${formatPlayTime(activeMs)} active`;

  const barText = isCommonGround
    ? `Common Ground equalized · Lv.3 Neutral (real progress: ${timeDetail}, Lv.${prog.level})`
    : prog.nextThresholdMs === null
      ? `Lv.5 · ${prog.title} · ${timeDetail} (MAX)`
      : `Lv.${prog.level} · ${prog.title} · ${timeDetail} / ${formatPlayTime(prog.nextThresholdMs)} total`;

  const pct = isCommonGround ? 100 : Math.round(prog.ratio * 100);
  const archDisabled = isCommonGround || prog.level < 4;

  const archOptions = (["neutral", "striker", "anchor"] as PenArchetypeId[])
    .map(
      (id) =>
        `<option value="${id}" ${activeArch === id ? "selected" : ""}>${esc(ARCHETYPE_INFO[id].name)} — ${esc(ARCHETYPE_INFO[id].desc)}</option>`,
    )
    .join("");

  return `
    <section class="mastery-box" aria-label="Pen mastery and signature ability">
      <div class="pen-head">
        <strong>${esc(spec.name)} · ${esc(spec.role)}</strong>
        <span class="pen-badge">Lv.${effLevel}</span>
      </div>
      <div class="lv-bar"><div class="lv-fill" style="width:${pct}%"></div></div>
      <p class="hint">${esc(barText)}</p>
      <div class="ability-card">
        <div class="pen-head">
          <strong>${esc(spec.ability.name)}</strong>
          <span class="pen-badge">${esc(rankBadge)}</span>
        </div>
        <p class="ability-basis">${esc(spec.ability.physicsBasis)}</p>
        <p class="ability-effect">${esc(activeDesc)}</p>
        <p class="ability-counter"><em>Counterplay:</em> ${esc(spec.ability.counterplay)}</p>
      </div>
      <label class="inline-select">Lv.4 Tuning
        <select id="archetype" ${archDisabled ? "disabled" : ""}>${archOptions}</select>
      </label>
      ${
        isCommonGround
          ? `<p class="hint">Locked to Neutral in Common Ground so duels test pure aim &amp; strategy.</p>`
          : prog.level < 4
            ? `<p class="hint">Reach Lv.4 (6.0h total mastery) to unlock Striker &amp; Anchor trade-off tunings.</p>`
            : ""
      }
    </section>`;
}

export function renderSetup(
  overlay: HTMLElement,
  data: SetupData,
  handlers: {
    onBack: () => void;
    onPickPen: (penId: string) => void;
    onPickRival: (botId: string) => void;
    onFixLegality?: () => void;
    onStart: () => void;
  },
): void {
  const { mode, box, rules, botId, arenaId, p2PenId } = data;
  const isCommon = mode === "common";
  const lockUnowned = mode === "bot" || mode === "ladder";

  const bots = BOTS.map(
    (b) =>
      `<option value="${esc(b.id)}" ${b.id === botId ? "selected" : ""}>${esc(b.name)} [Bot] (Lv.${b.level}) — ${esc(b.blurb)}</option>`,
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
    const locked = lockUnowned && !owned;
    const lv = isCommon ? COMMON_GROUND_LEVEL : levelForPen(box, p.id);
    const badge = locked
      ? `<span class="pen-badge">Locked</span>`
      : `<span class="pen-badge">${isCommon ? "CG Lv.3" : `Lv.${lv}`}</span>`;
    return `<button class="pen ${box.equipped === p.id ? "on" : ""}" data-pen="${esc(p.id)}" ${locked ? "disabled" : ""}>
      <div class="pen-head"><strong>${esc(p.name)}</strong>${badge}</div>
      <span>${esc(p.role)} · ${esc(p.blurb)}</span>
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
         <select id="p2pen" aria-label="Player 2 pen">${p2Pens}</select>`
      : "";

  const botSection =
    mode === "bot" || mode === "ladder" || mode === "common"
      ? `${mode === "bot" ? renderLadder(box.beatenBots, botId) : ""}
         <h3>Opposite bench (AI Bot)</h3>
         <select id="bot">${bots}</select>`
      : "";

  const activeBot =
    mode === "bot" || mode === "ladder" || mode === "common"
      ? (BOTS.find((b) => b.id === botId) ?? BOTS[0]!)
      : null;
  const legalityIssue =
    mode === "practice"
      ? null
      : detectSetupLegality(
          rules,
          box.equipped,
          mode === "pass" ? p2PenId : activeBot?.penId,
          mode === "pass" ? "P2" : activeBot?.name,
        );

  const modeBanner = isCommon
    ? `<p class="notice">Common Ground — All 10 pens unlocked and normalized to <strong>Lv.3 Neutral</strong> (equal skill cap).</p>`
    : mode === "ladder"
      ? `<p class="notice">Ladder Practice — Using your real pen level &amp; tuning. <strong>${esc(bracketLabel("ladder", levelForPen(box, box.equipped)))}</strong>.</p>`
      : "";

  const legalityBanner = legalityIssue
    ? `<div class="legality-warn">
         <span>⚠ ${esc(legalityIssue)}</span>
         <button type="button" data-fix-legal>Fix loadout</button>
       </div>`
    : "";

  overlay.innerHTML = `
    <div class="panel setup">
      <button class="back" data-back>← corridor</button>
      <h2>${isCommon ? "Common Ground Setup" : mode === "ladder" ? "Ladder Setup" : "Geometry box"}</h2>
      ${modeBanner}
      ${legalityBanner}
      <div class="pens">${pens}</div>
      ${lockUnowned ? `<p class="hint">Unlock locked pens via Story Mode, Drills, Recess Gauntlet, or <strong>Winner keeps the pen</strong>.</p>` : ""}
      ${renderMasteryPanel(box, box.equipped, isCommon)}
      <h3>House rules</h3>
      <div class="mods">
        <label><input id="centre" type="checkbox" ${rules.centreOut ? "checked" : ""}> Centre-out</label>
        <label><input id="capflick" type="checkbox" ${rules.openingCap ? "checked" : ""}> Opening flick capped (42%)</label>
        <label><input id="firstko" type="checkbox" ${rules.firstTurnKoBan ? "checked" : ""}> No first-turn KO</label>
        <label><input id="nometal" type="checkbox" ${rules.noMetal ? "checked" : ""}> No metal</label>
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

export function readSetupValues(
  overlay: HTMLElement,
  prev: SetupData,
): SetupValues {
  const $ = (id: string) => overlay.querySelector<HTMLInputElement>(`#${id}`);
  const botEl = overlay.querySelector<HTMLSelectElement>("#bot");
  const arenaEl = overlay.querySelector<HTMLSelectElement>("#arena");
  const p2El = overlay.querySelector<HTMLSelectElement>("#p2pen");
  const archEl = overlay.querySelector<HTMLSelectElement>("#archetype");
  const bestOfVal = overlay.querySelector<HTMLSelectElement>("#bestof")?.value;
  const touchVal = overlay.querySelector<HTMLSelectElement>("#touchmode")?.value;
  const sightVal = overlay.querySelector<HTMLSelectElement>("#sightline")?.value;
  const passPortVal = overlay.querySelector<HTMLSelectElement>("#passportrait")?.value;

  const touchMode: TouchMode = touchVal === "swipe" ? "swipe" : touchVal === "pull" ? "pull" : prev.box.prefs.touchMode;
  const sightline: SightlineMode =
    sightVal === "full" || sightVal === "off" || sightVal === "balanced" ? sightVal : prev.box.prefs.sightline;
  const portraitPassMode: PortraitPassMode =
    passPortVal === "tabletop" ? "tabletop" : passPortVal === "flip" ? "flip" : prev.box.prefs.portraitPassMode;
  const archetype: PenArchetypeId =
    archEl && !archEl.disabled && isValidArchetypeId(archEl.value)
      ? archEl.value
      : (prev.box.penArchetype[prev.box.equipped] ?? "neutral");

  return {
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
    archetype,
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
    outroLines?: [string, string];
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
  const outroHtml = opts.outroLines
    ? `<div class="chalkboard-quote"><p>${esc(opts.outroLines[0])}</p><p>${esc(opts.outroLines[1])}</p></div>`
    : "";

  overlay.innerHTML = `
    <div class="panel">
      <h2>${esc(opts.title)}</h2>
      <p>${esc(opts.p1Name)} ${opts.scores[0]} – ${opts.scores[1]} ${esc(opts.p2Name)}</p>
      ${outroHtml}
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
