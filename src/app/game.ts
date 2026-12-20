import { BenchAudio, haptic, type MaterialVoice } from "../audio/sfx.ts";
import { BOT_TELEGRAPH_SEC, BOTS, botFighter, botShot, nextRival } from "../bots/bots.ts";
import type { ArenaId } from "../desks/arenas.ts";
import {
  clampContact,
  parseShot,
  snapAim,
  snapYaw,
  type AimPrecision,
  type ShotCommand,
} from "../input/command.ts";
import { InputController } from "../input/controller.ts";
import {
  aimStep,
  CHARGE_PER_SEC,
  CHARGE_START,
  KEY_AIM_COARSE_DPS,
  KEY_AIM_FINE_DPS,
  KEY_AIM_ULTRA_DPS,
  softAim,
} from "../input/feel.ts";
import { CONTACT_PRESETS, defaultAimDeg, powerNotch, SCROLL_KEYS } from "../input/keys.ts";
import {
  addYaw,
  canAct,
  fire,
  livePen,
  nudgePlace,
  setPlace,
  startMatch,
  stepMatch,
  trySkipKo,
  undoPlacement,
  type Fighter,
  type MatchState,
} from "../match/match.ts";
import { DEFAULT_RULES, type HouseRules } from "../match/rules.ts";
import { dailyDrillForDate, formatDailyShare, todayIsoDate } from "../modes/daily.ts";
import { DRILLS, scoreDrill, startDrillMatch, type DrillDef } from "../modes/drills.ts";
import { draftPerks, gauntletWaveSetup } from "../modes/gauntlet.ts";
import { decodeDrillHash, encodeDrillHash } from "../modes/share.ts";
import { EMPTY_MODS, penById, type Mods, type PenSpec } from "../pens/roster.ts";
import { simulatePreview, type PreviewResult } from "../physics/preview.ts";
import type { ReplayFrame } from "../physics/replay.ts";
import { createRng, hashSeed } from "../physics/rng.ts";
import { degToRad, len, radToDeg, wrapDeg, type Vec2 } from "../physics/vec2.ts";
import { contactPoint, separatePensForPlacement } from "../physics/world.ts";
import { pickOrientation, type Cam } from "../render/camera.ts";
import { drawMatch, drawReplayFrame, layoutCam, toWorld } from "../render/draw.ts";
import { losePen, recordMatchResult, winPen } from "../storage/box.ts";
import {
  addPenXp,
  loadSave,
  modsForSave,
  recordDailyClear,
  recordDrillStars,
  recordGauntletWave,
  saveState,
  type SaveV2,
} from "../storage/save.ts";
import { clearHud, renderHud } from "../ui/hud.ts";
import { resolveBotRewardNotice } from "../ui/legality.ts";
import {
  readSetupValues,
  renderDrills,
  renderGauntletDraft,
  renderMenu,
  renderResult,
  renderSetup,
  type Mode,
} from "../ui/screens.ts";

type Screen = "menu" | "setup" | "drills" | "gauntlet_draft" | "play" | "replay" | "result";

const DT = 1 / 120;

export class Game {
  private canvas: HTMLCanvasElement;
  private overlay: HTMLElement;
  private hudRoot: HTMLElement;
  private touch: HTMLElement;
  private hudActions: HTMLElement;
  private ctx: CanvasRenderingContext2D;
  private audio = new BenchAudio();
  private box: SaveV2 = loadSave();
  private screen: Screen = "menu";
  private match: MatchState | null = null;
  private attractMatch: MatchState;
  private mode: Mode = "bot";
  private rules: HouseRules = { ...DEFAULT_RULES };
  private botId = "golu";
  private arenaId: ArenaId = "teak";
  private p2PenId = "stick10";
  private p2Mods: Mods = { ...EMPTY_MODS };
  private cam: Cam = { ox: 0, oy: 0, s: 1, seat: 0, cx: 0, cy: 0, baseDeg: 0, mode: "landscape" };
  private viewW = 800;
  private viewH = 600;
  private seatTarget = 0;
  private keys = new Set<string>();
  private contactT = 0.5;
  private input = new InputController();
  private charging = false;
  private assist = true;
  private touchFine = false;
  private botWait = 0;
  private botPlanned: ShotCommand | null = null;
  private replayFrames: ReplayFrame[] = [];
  private replayTime = 0;
  private lastResultNotice = "";
  private activeDrill: DrillDef | null = null;
  private drillShotsUsed = 0;
  private drillMaxPower = 0;
  private gauntletWave = 0;
  private gauntletSpec: PenSpec | null = null;
  private gauntletMods: Mods = { ...EMPTY_MODS };
  private gauntletRng = createRng(1337);
  private acc = 0;
  private last = performance.now();
  private rafId = 0;
  private resizeObserver: ResizeObserver | null = null;
  private ac = new AbortController();

  constructor(
    canvas: HTMLCanvasElement,
    overlay: HTMLElement,
    touch: HTMLElement,
    hudActions: HTMLElement,
    hudRoot: HTMLElement,
  ) {
    this.canvas = canvas;
    this.overlay = overlay;
    this.touch = touch;
    this.hudActions = hudActions;
    this.hudRoot = hudRoot;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.ctx = ctx;
    this.audio.muted = this.box.muted;
    const nextBot = nextRival(this.box.beatenBots) ?? BOTS[0]!;
    this.botId = nextBot.id;
    this.arenaId = nextBot.arenaId;
    this.attractMatch = startMatch(
      botFighter(BOTS[0]!),
      botFighter(BOTS[1]!),
      DEFAULT_RULES,
      true,
      false,
    );

    this.bind();
    const shared = decodeDrillHash(location.hash);
    const boot = new URLSearchParams(location.search).get("play");
    if (shared) {
      this.beginDrill(shared, "drills");
    } else if (boot === "practice" || boot === "pass" || boot === "bot") {
      this.mode = boot;
      this.begin();
    } else {
      this.menu();
    }
    this.rafId = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.ac.abort();
    this.resizeObserver?.disconnect();
    this.audio.dispose();
    this.overlay.innerHTML = "";
    clearHud(this.hudRoot);
    this.touch.innerHTML = "";
    this.hudActions.innerHTML = "";
  }

  private me(): Fighter {
    const id = this.box.equipped;
    return {
      spec: penById(id),
      mods: modsForSave(this.box, id),
      name: this.mode === "pass" ? this.box.p1Name : "You",
      human: true,
    };
  }

  private precision(): AimPrecision {
    if (this.touchFine || this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")) return "ultra";
    if (this.keys.has("ControlLeft") || this.keys.has("ControlRight")) return "coarse";
    return "fine";
  }

  private assistOn(): boolean {
    return this.assist && this.precision() !== "ultra";
  }

  private isFormElement(target: EventTarget | null): boolean {
    return (
      target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLButtonElement
    );
  }

  private controllerCtx() {
    const m = this.match!;
    const pen = livePen(m);
    const opponent = m.world.pens[m.turn === 0 ? 1 : 0];
    return {
      pen,
      opponent,
      contactT: this.contactT,
      precision: this.precision(),
      assist: this.assistOn(),
      touchMode: this.box.prefs.touchMode,
      confirmFire: this.box.prefs.confirmFire,
      onPlace: (pos: Vec2) => setPlace(m, pos),
      onSetYaw: (yawDeg: number) => {
        pen.angle = degToRad(yawDeg);
        separatePensForPlacement(m.world, m.turn);
      },
      onFire: (aimDeg: number, power: number) => this.fireShot(aimDeg, power),
      onEnterAim: () => {
        if (canAct(m) && m.fighters[m.turn].human) m.phase = "aim";
      },
      onEnterPlace: () => {
        if (m.phase === "aim" && m.fighters[m.turn].human) m.phase = "place";
      },
    };
  }

  private syncCam(): void {
    if (!this.match) return;
    const orient = pickOrientation(
      this.viewW,
      this.viewH,
      this.mode === "pass" && this.box.prefs.portraitPassMode === "tabletop",
    );
    this.cam = layoutCam(
      this.viewW,
      this.viewH,
      this.match.world.desk.w,
      this.match.world.desk.d,
      this.cam.seat,
      this.match.ko,
      this.match.hitShake,
      orient,
      this.match.simClock,
    );
  }

  private bind(): void {
    const sig = { signal: this.ac.signal };
    window.addEventListener("keydown", (e) => {
      if (this.screen === "setup") {
        if (e.code === "Escape") {
          this.readSetup();
          this.menu();
        } else if (e.code === "Enter" && !this.isFormElement(e.target)) {
          this.readSetup();
          this.begin();
        }
        return;
      }
      if (this.screen === "replay") {
        if (!e.repeat && (e.code === "Escape" || e.code === "Space" || e.code === "Enter")) {
          this.exitReplay();
        }
        return;
      }
      if (this.screen !== "play" || !this.match) return;
      this.audio.resume();
      this.keys.add(e.code);
      if (SCROLL_KEYS.has(e.code) && !this.isFormElement(e.target)) {
        e.preventDefault();
      }
      this.onKey(e);
    }, sig);

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
      if (
        e.code === "Space" &&
        this.charging &&
        this.screen === "play" &&
        this.match &&
        this.match.fighters[this.match.turn].human &&
        canAct(this.match)
      ) {
        this.charging = false;
        this.releaseCurrentAim();
      } else if (e.code === "Space") {
        this.charging = false;
      }
    }, sig);

    const clearInputs = () => {
      this.keys.clear();
      this.charging = false;
      this.input.cancelAim();
      if (this.match && this.match.phase === "aim") this.match.phase = "place";
      this.audio.updateTension(0, false);
      this.audio.updateSlide(0, false);
    };
    window.addEventListener("blur", clearInputs, sig);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) clearInputs();
      this.last = performance.now();
    }, sig);

    this.canvas.addEventListener("wheel", (e) => {
      if (!this.match || this.screen !== "play" || !canAct(this.match)) return;
      if (!this.match.fighters[this.match.turn].human) return;
      e.preventDefault();
      const prec = this.precision();
      if (this.match.phase === "aim" && this.input.aim && !e.shiftKey) {
        this.input.setAim({
          ...this.input.aim,
          power: Math.max(0.05, Math.min(1, this.input.aim.power + (e.deltaY > 0 ? -0.04 : 0.04))),
        });
        return;
      }
      const step = aimStep(prec === "ultra", prec === "coarse");
      addYaw(this.match, e.deltaY > 0 ? step : -step);
    }, { passive: false, signal: this.ac.signal });

    this.canvas.addEventListener("pointerdown", (e) => this.onDown(e), sig);
    this.canvas.addEventListener("pointermove", (e) => this.onMove(e), sig);
    this.canvas.addEventListener("pointerup", (e) => this.onUp(e), sig);
    this.canvas.addEventListener("pointercancel", (e) => this.onCancel(e), sig);
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault(), sig);
    window.addEventListener("hashchange", () => {
      const shared = decodeDrillHash(window.location.hash);
      if (shared) this.beginDrill(shared, "drills");
    }, sig);
    window.addEventListener("resize", () => this.resize(), sig);
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas.parentElement!);
    }
    this.resize();
  }

  private toggleMute(): void {
    this.audio.setMuted(!this.audio.muted);
    this.box.muted = this.audio.muted;
    saveState(this.box);
    if (this.screen === "menu") {
      renderMenu(this.overlay, this.box, todayIsoDate(), (go) => {
        this.audio.resume();
        this.onMenuSelect(go);
      }, () => {
        this.audio.resume();
        this.toggleMute();
      });
    } else {
      this.syncHudActions();
    }
    if (!this.audio.muted) this.audio.tick();
  }

  private toggleAssist(): void {
    this.assist = !this.assist;
    this.touch.querySelector("[data-assist]")?.classList.toggle("on", this.assist);
    this.audio.tick();
  }

  private toggleTouchFine(): void {
    this.touchFine = !this.touchFine;
    this.touch.querySelector("[data-fine]")?.classList.toggle("on", this.touchFine);
    this.audio.tick();
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.match) return;
    if (e.code === "KeyM" && !e.repeat) {
      this.toggleMute();
      return;
    }
    if (e.repeat && (e.code === "Space" || e.code === "Enter" || e.code === "Tab")) return;
    if (this.match.phase === "cinema") {
      if (e.code === "Escape" || e.code === "Space" || e.code === "Enter") trySkipKo(this.match);
      return;
    }
    if (!this.match.fighters[this.match.turn].human || !canAct(this.match)) return;

    if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") {
      e.preventDefault();
      undoPlacement(this.match);
      return;
    }

    const modKey = e.ctrlKey || e.metaKey || e.altKey;
    const prec = this.precision();
    const step = aimStep(prec === "ultra", prec === "coarse");
    if (!modKey) {
      if (e.code === "KeyQ") addYaw(this.match, -step);
      if (e.code === "KeyE") addYaw(this.match, step);
      if (e.code === "BracketLeft") this.setContact(this.contactT - 0.04);
      if (e.code === "BracketRight") this.setContact(this.contactT + 0.04);
      const preset = CONTACT_PRESETS[e.code];
      if (preset !== undefined) this.setContact(preset);
      if (e.code === "KeyV") this.toggleAssist();
      if (e.code === "KeyR" && (this.mode === "practice" || this.mode === "drills" || this.mode === "daily")) {
        if (this.activeDrill && (this.mode === "drills" || this.mode === "daily")) {
          this.beginDrill(this.activeDrill, this.mode);
        } else {
          this.begin();
        }
        return;
      }
    }
    if (e.code === "ArrowLeft" && !e.repeat) {
      this.enterAim();
      if (this.input.aim) {
        this.input.setAim({ ...this.input.aim, aimDeg: snapAim(this.input.aim.aimDeg - step, prec) });
      }
      return;
    }
    if (e.code === "ArrowRight" && !e.repeat) {
      this.enterAim();
      if (this.input.aim) {
        this.input.setAim({ ...this.input.aim, aimDeg: snapAim(this.input.aim.aimDeg + step, prec) });
      }
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const notch = powerNotch(e.key);
      if (notch !== null) {
        this.enterAim();
        if (this.input.aim) this.input.setAim({ ...this.input.aim, power: notch });
      }
    }
    if (e.code === "Tab") {
      if (this.match.phase === "aim") this.cancelAim();
      else this.enterAim();
      return;
    }
    if (e.code === "Enter") {
      if (this.match.phase === "aim" && this.input.aim) this.releaseCurrentAim();
      else this.enterAim();
      return;
    }
    if (e.code === "Space") {
      this.enterAim();
      this.charging = true;
      if (this.input.aim) this.input.setAim({ ...this.input.aim, power: CHARGE_START });
      return;
    }
    if (e.code === "Escape") this.cancelAim();
  }

  private setContact(t: number): void {
    this.contactT = clampContact(t);
    if (this.input.aim) {
      this.input.setAim({ ...this.input.aim, contactT: this.contactT });
    }
    this.syncTouchActiveStates();
  }

  private enterAim(): void {
    if (!this.match || !canAct(this.match)) return;
    this.match.phase = "aim";
    const me = livePen(this.match);
    const them = this.match.world.pens[this.match.turn === 0 ? 1 : 0];
    if (!this.input.aim) {
      const raw = defaultAimDeg(me, them, this.contactT, this.precision());
      const toward = defaultAimDeg(me, them, this.contactT, "fine");
      this.input.setAim({
        aimDeg: softAim(raw, toward, this.assistOn()),
        power: 0.4,
        contactT: this.contactT,
      });
    } else {
      this.input.setAim({ ...this.input.aim, contactT: this.contactT });
    }
  }

  private cancelAim(): void {
    if (!this.match) return;
    if (this.match.phase === "aim") this.match.phase = "place";
    this.input.cancelAim();
    this.charging = false;
    this.audio.updateTension(0, false);
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.parentElement!.getBoundingClientRect();
    this.viewW = Math.max(320, Math.round(r.width));
    this.viewH = Math.max(240, Math.round(r.height));
    this.canvas.width = Math.round(this.viewW * dpr);
    this.canvas.height = Math.round(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.syncCam();
  }

  private cssPoint(e: PointerEvent): Vec2 {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onDown(e: PointerEvent): void {
    this.audio.resume();
    if (this.screen === "replay") {
      this.exitReplay();
      return;
    }
    if (this.screen !== "play" || !this.match || !this.match.fighters[this.match.turn].human) return;
    if (this.match.phase === "cinema") {
      trySkipKo(this.match);
      return;
    }
    if (!canAct(this.match)) return;

    this.syncCam();
    const prevId = this.input.activePointerId;
    const client = this.cssPoint(e);
    const world = toWorld(this.cam, client, this.match.world.desk.w, this.match.world.desk.d);
    const ctx = this.controllerCtx();
    this.input.pointerDown(
      {
        pointerId: e.pointerId,
        button: e.button,
        pointerType: e.pointerType,
        world,
        client,
        nowMs: performance.now(),
      },
      ctx,
    );
    if (e.button === 2) {
      this.charging = false;
      this.audio.updateTension(0, false);
      if (prevId !== null) {
        try {
          if (this.canvas.hasPointerCapture(prevId)) this.canvas.releasePointerCapture(prevId);
        } catch {
          /* ignore */
        }
      }
      return;
    }
    if (this.input.activePointerId === e.pointerId) {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        /* ignore synthetic test pointer capture failures */
      }
    }
  }

  private onMove(e: PointerEvent): void {
    if (!this.match || this.screen !== "play") return;
    this.syncCam();
    const client = this.cssPoint(e);
    const world = toWorld(this.cam, client, this.match.world.desk.w, this.match.world.desk.d);

    if (this.input.activePointerId === null) {
      if (this.match.fighters[this.match.turn].human && canAct(this.match)) {
        const role = this.input.hoverCursor(world, livePen(this.match), this.contactT);
        this.canvas.style.cursor = role === "rotate" ? "ew-resize" : role;
      } else {
        this.canvas.style.cursor = "default";
      }
      return;
    }
    if (e.pointerId !== this.input.activePointerId) return;
    if (!canAct(this.match)) {
      this.onCancel(e);
      return;
    }

    this.input.pointerMove(
      {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        world,
        client,
        nowMs: performance.now(),
      },
      this.controllerCtx(),
    );

    if (this.input.dragKind === "pull" && this.input.aim) {
      const tick = this.audio.updateTension(this.input.aim.power, !this.input.cancelActive);
      if (tick !== null) haptic(10, false, this.box.prefs.haptics);
    }
  }

  private onUp(e: PointerEvent): void {
    if (!this.match || e.pointerId !== this.input.activePointerId) return;
    if (this.screen !== "play" || !canAct(this.match) || !this.match.fighters[this.match.turn].human) {
      this.onCancel(e);
      return;
    }
    this.syncCam();
    const client = this.cssPoint(e);
    const world = toWorld(this.cam, client, this.match.world.desk.w, this.match.world.desk.d);
    this.audio.updateTension(0, false);
    this.input.pointerUp(
      {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        world,
        client,
        nowMs: performance.now(),
      },
      this.controllerCtx(),
    );
  }

  private onCancel(e: PointerEvent): void {
    if (e.pointerId !== this.input.activePointerId) return;
    this.input.pointerCancel(e.pointerId);
    this.charging = false;
    this.audio.updateTension(0, false);
  }

  private releaseCurrentAim(): void {
    if (!this.input.aim) return;
    const { aimDeg, power } = this.input.aim;
    this.fireShot(aimDeg, power);
  }

  private fireShot(aimDeg: number, power: number): void {
    if (!this.match || !canAct(this.match)) return;
    if (power < 0.04) {
      this.cancelAim();
      return;
    }
    const pen = livePen(this.match);
    const cmd: ShotCommand = parseShot({
      place: { x: pen.pos.x, y: pen.pos.y },
      yawDeg: snapYaw(radToDeg(pen.angle), this.precision()),
      contactT: this.contactT,
      aimDeg,
      power,
    });
    if (!this.box.onboarded) {
      this.box.onboarded = true;
      saveState(this.box);
    }
    if (this.mode === "drills" || this.mode === "daily") {
      this.drillShotsUsed += 1;
      this.drillMaxPower = Math.max(this.drillMaxPower, power);
    }
    fire(this.match, cmd);
    this.input.cancelAim();
    this.charging = false;
    this.audio.updateTension(0, false);
    this.audio.clack(false, materialFor(pen.spec));
  }

  private frame = (now: number): void => {
    const raw = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    this.acc += raw;
    while (this.acc >= DT) {
      this.tick(DT);
      this.acc -= DT;
    }
    this.paint();
    this.rafId = requestAnimationFrame(this.frame);
  };

  private tick(dt: number): void {
    if (this.screen === "menu") {
      this.tickAttract(dt);
      return;
    }
    if (this.screen === "replay") {
      this.replayTime += dt * 0.72;
      const lastT = this.replayFrames[this.replayFrames.length - 1]?.t ?? 1;
      if (this.replayTime > lastT + 0.6) this.replayTime = 0;
      return;
    }
    if (this.screen !== "play" || !this.match) return;

    const orient = pickOrientation(
      this.viewW,
      this.viewH,
      this.mode === "pass" && this.box.prefs.portraitPassMode === "tabletop",
    );
    this.seatTarget = this.mode === "pass" && orient !== "tabletop" ? this.match.turn : 0;
    const seatBlend = 1 - Math.exp(-7 * dt);
    this.cam.seat += (this.seatTarget - this.cam.seat) * seatBlend;

    if (this.match.fighters[this.match.turn].human && canAct(this.match)) {
      const prec = this.precision();
      const placeStep = (prec === "ultra" ? 0.7 : prec === "coarse" ? 3.2 : 1.6) * dt * 60;
      if (this.keys.has("KeyW")) nudgePlace(this.match, 0, -placeStep);
      if (this.keys.has("KeyS")) nudgePlace(this.match, 0, placeStep);
      if (this.keys.has("KeyA")) nudgePlace(this.match, -placeStep, 0);
      if (this.keys.has("KeyD")) nudgePlace(this.match, placeStep, 0);
      const aimDps =
        prec === "ultra" ? KEY_AIM_ULTRA_DPS : prec === "coarse" ? KEY_AIM_COARSE_DPS : KEY_AIM_FINE_DPS;
      const powerStep = (prec === "ultra" ? 0.18 : prec === "coarse" ? 0.55 : 0.32) * dt;
      if (
        this.keys.has("ArrowUp") ||
        this.keys.has("ArrowDown") ||
        this.keys.has("Equal") ||
        this.keys.has("NumpadAdd") ||
        this.keys.has("Minus") ||
        this.keys.has("NumpadSubtract")
      ) {
        this.enterAim();
      }
      if (this.charging) {
        this.enterAim();
        if (this.input.aim) {
          const nextP = Math.min(1, this.input.aim.power + CHARGE_PER_SEC * dt);
          this.input.setAim({ ...this.input.aim, power: nextP });
          const tick = this.audio.updateTension(nextP, true);
          if (tick !== null) haptic(10, false, this.box.prefs.haptics);
        }
      }
      if (this.input.aim) {
        let nextAim = this.input.aim.aimDeg;
        let nextPow = this.input.aim.power;
        if (this.keys.has("ArrowLeft")) nextAim = wrapDeg(nextAim - aimDps * dt);
        if (this.keys.has("ArrowRight")) nextAim = wrapDeg(nextAim + aimDps * dt);
        if (this.keys.has("ArrowUp") || this.keys.has("Equal") || this.keys.has("NumpadAdd")) {
          nextPow = Math.min(1, nextPow + powerStep);
        }
        if (this.keys.has("ArrowDown") || this.keys.has("Minus") || this.keys.has("NumpadSubtract")) {
          nextPow = Math.max(0.05, nextPow - powerStep);
        }
        this.input.setAim({ aimDeg: nextAim, power: nextPow, contactT: this.contactT });
      }
    }

    // Fair telegraphed bot turn
    if (
      this.match.phase === "place" &&
      !this.match.fighters[this.match.turn].human &&
      this.match.fighters[this.match.turn].botId
    ) {
      if (!this.botPlanned) {
        const def = BOTS.find((b) => b.id === this.match!.fighters[this.match!.turn].botId) ?? BOTS[0]!;
        const me = livePen(this.match);
        const them = this.match.world.pens[this.match.turn === 0 ? 1 : 0];
        this.botPlanned = botShot(def, me, them, this.match.world, this.rules, Math.random, this.match.openingFlick);
        this.botWait = 0;
      }
      this.botWait += dt;
      if (this.botWait >= 0.25 && this.botPlanned) {
        setPlace(this.match, this.botPlanned.place);
      }
      if (this.botWait >= BOT_TELEGRAPH_SEC && this.botPlanned) {
        const cmd = this.botPlanned;
        this.botPlanned = null;
        this.botWait = 0;
        fire(this.match, cmd);
        this.audio.clack(false, materialFor(livePen(this.match).spec));
      }
    } else {
      this.botWait = 0;
      this.botPlanned = null;
    }

    const before = this.match.ko?.phase ?? null;
    const ev = stepMatch(this.match, dt);
    if (ev.turnExpired) this.resetTransient();

    // Slide foley from highest on-desk pen speed
    if (this.match.phase === "rolling") {
      let maxSpd = 0;
      let anyHex = false;
      for (const pen of this.match.world.pens) {
        if (!pen.out) {
          const s = len(pen.vel);
          if (s > maxSpd) {
            maxSpd = s;
            anyHex = pen.spec.hex;
          }
        }
      }
      this.audio.updateSlide(maxSpd, anyHex);
    } else {
      this.audio.updateSlide(0, false);
    }

    if (ev.clack) {
      const mat: MaterialVoice = this.match.world.pens.some((p) => p.spec.metal)
        ? "metal"
        : this.match.world.pens.some((p) => p.spec.hex)
          ? "wood"
          : "plastic";
      this.audio.clack(ev.heavy, mat);
    }
    if (ev.ink) this.audio.ink();
    if (ev.teeter) this.audio.teeter();
    if (ev.nearSave) this.audio.edgeSave();
    if (ev.snap) {
      this.audio.snap();
      haptic(55, true, this.box.prefs.haptics);
    }
    const after = this.match.ko?.phase ?? null;
    if (before !== "hitstop" && after === "hitstop") {
      this.audio.hitstop();
      haptic(40, true, this.box.prefs.haptics);
    }
    if (before !== "floor" && after === "floor") this.audio.floor();
    if (before !== "lettering" && after === "lettering") this.audio.koSting();

    const skipBtn = this.touch.querySelector<HTMLButtonElement>("[data-skip]");
    if (skipBtn) {
      skipBtn.disabled = !(this.match.phase === "cinema" && this.match.ko?.skippable);
    }
    const flickBtn = this.touch.querySelector<HTMLButtonElement>("[data-flick]");
    if (flickBtn) {
      flickBtn.disabled = !(this.match.fighters[this.match.turn].human && canAct(this.match) && this.input.aim !== null);
    }

    if (this.match.phase === "over") {
      this.audio.updateSlide(0, false);
      this.result();
    }
  }

  private tickAttract(dt: number): void {
    const m = this.attractMatch;
    if (m.phase === "place") {
      this.botWait += dt;
      if (this.botWait > 0.7) {
        this.botWait = 0;
        const bIdx = m.turn;
        const def = BOTS[bIdx]!;
        const me = livePen(m);
        const them = m.world.pens[bIdx === 0 ? 1 : 0];
        fire(m, botShot(def, me, them, m.world, DEFAULT_RULES));
      }
    }
    stepMatch(m, dt);
    if (m.phase === "over") {
      this.attractMatch = startMatch(botFighter(BOTS[0]!), botFighter(BOTS[1]!), DEFAULT_RULES, true, false);
    }
  }

  private paint(): void {
    if (this.screen === "menu") {
      const cam = layoutCam(
        this.viewW,
        this.viewH,
        this.attractMatch.world.desk.w,
        this.attractMatch.world.desk.d,
        0,
        null,
        0,
        undefined,
        this.attractMatch.simClock,
      );
      drawMatch(this.ctx, this.attractMatch, cam, null, 0.5, this.viewW, this.viewH);
      return;
    }

    if (this.screen === "replay" && this.match && this.replayFrames.length > 0) {
      const orient = pickOrientation(
        this.viewW,
        this.viewH,
        this.mode === "pass" && this.box.prefs.portraitPassMode === "tabletop",
      );
      const cam = layoutCam(
        this.viewW,
        this.viewH,
        this.match.world.desk.w,
        this.match.world.desk.d,
        this.cam.seat,
        null,
        0,
        orient,
      );
      let chosen = this.replayFrames[this.replayFrames.length - 1]!;
      for (const f of this.replayFrames) {
        if (f.t >= this.replayTime) {
          chosen = f;
          break;
        }
      }
      drawReplayFrame(this.ctx, this.match, chosen, cam, this.viewW, this.viewH);
      renderHud(this.hudRoot, this.match, null, this.contactT, {
        charging: false,
        assist: this.assistOn(),
        precision: this.precision(),
        replaying: true,
        botThinking: false,
        cancelActive: false,
      });
      return;
    }

    if (this.screen !== "play" || !this.match) return;
    this.syncCam();

    let botTelegraph: { from: Vec2; to: Vec2 } | null = null;
    if (this.botPlanned && this.botWait >= 0.25) {
      const pen = livePen(this.match);
      const pt = contactPoint(pen, this.botPlanned.contactT);
      const prog = clamp01((this.botWait - 0.25) / (BOT_TELEGRAPH_SEC - 0.25));
      const ang = degToRad(this.botPlanned.aimDeg);
      const pullDist = this.botPlanned.power * 16 * prog;
      botTelegraph = {
        from: pt,
        to: { x: pt.x - Math.cos(ang) * pullDist, y: pt.y - Math.sin(ang) * pullDist },
      };
    }

    let preview: PreviewResult | null = null;
    const actor = livePen(this.match);
    if (
      this.input.aim &&
      this.match.fighters[this.match.turn].human &&
      (this.match.phase === "place" || this.match.phase === "aim") &&
      this.box.prefs.sightline !== "off"
    ) {
      preview = simulatePreview(
        this.match.world,
        actor.id,
        parseShot({
          place: actor.pos,
          yawDeg: snapYaw(radToDeg(actor.angle), this.precision()),
          contactT: this.input.aim.contactT,
          aimDeg: this.input.aim.aimDeg,
          power: this.input.aim.power,
        }),
        this.match.openingFlick,
        this.match.rules,
      );
    }

    drawMatch(this.ctx, this.match, this.cam, this.input.aim, this.contactT, this.viewW, this.viewH, {
      charging: this.charging,
      assist: this.assistOn(),
      precision: this.precision(),
      muted: this.audio.muted,
      sightline: this.box.prefs.sightline,
      cancelActive: this.input.cancelActive,
      showOnboardingCue: !this.box.onboarded && this.match.shotsThisRound === 0,
      preview,
      botTelegraph,
      pullLine: this.input.pullLine,
    });

    renderHud(this.hudRoot, this.match, this.input.aim, this.contactT, {
      charging: this.charging,
      assist: this.assistOn(),
      precision: this.precision(),
      replaying: false,
      botThinking: Boolean(this.botPlanned),
      cancelActive: this.input.cancelActive,
      preview,
    });
  }

  private syncHudActions(): void {
    if (this.screen === "replay") {
      this.hudActions.innerHTML = `<button data-exit-replay>Exit Replay</button>`;
      this.hudActions.querySelector("[data-exit-replay]")?.addEventListener("click", () => {
        this.exitReplay();
      });
      return;
    }
    if (this.screen !== "play") {
      this.hudActions.innerHTML = "";
      return;
    }
    const resetBtn =
      this.mode === "practice" || this.mode === "drills" || this.mode === "daily"
        ? `<button data-reset title="Reset desk (R)">Reset</button>`
        : "";
    const shareSetupBtn =
      this.mode === "practice" ? `<button data-copy-setup title="Copy shareable drill link">Copy Setup</button>` : "";
    const boxLabel =
      this.mode === "drills" || this.mode === "daily" || this.mode === "gauntlet" ? "Corridor" : "Geometry Box";
    this.hudActions.innerHTML = `
      ${resetBtn}
      ${shareSetupBtn}
      <button data-mute title="Toggle sound (M)">${this.audio.muted ? "Sound: Off" : "Sound: On"}</button>
      <button data-box>${boxLabel}</button>`;
    this.hudActions.querySelector("[data-mute]")?.addEventListener("click", () => {
      this.audio.resume();
      this.toggleMute();
    });
    this.hudActions.querySelector("[data-reset]")?.addEventListener("click", () => {
      this.audio.resume();
      if (this.activeDrill && (this.mode === "drills" || this.mode === "daily")) {
        this.beginDrill(this.activeDrill, this.mode);
      } else {
        this.begin();
      }
    });
    const copySetupEl = this.hudActions.querySelector<HTMLButtonElement>("[data-copy-setup]");
    copySetupEl?.addEventListener("click", async () => {
      if (!this.match) return;
      const hash = encodeDrillHash({
        title: "Practice Setup",
        arenaId: this.match.world.arenaId,
        p1Pen: this.match.fighters[0].spec.id,
        p2Pen: this.match.fighters[1].spec.id,
        p1Pos: this.match.world.pens[0].pos,
        p1YawDeg: radToDeg(this.match.world.pens[0].angle),
        p2Pos: this.match.world.pens[1].pos,
        p2YawDeg: radToDeg(this.match.world.pens[1].angle),
      });
      const url = `${location.origin}${location.pathname}${hash}`;
      try {
        await navigator.clipboard?.writeText(url);
        copySetupEl.textContent = "Link Copied!";
      } catch {
        location.hash = hash;
        copySetupEl.textContent = "Hash Set!";
      }
    });
    this.hudActions.querySelector("[data-box]")?.addEventListener("click", () => {
      this.audio.resume();
      if (this.mode === "drills" || this.mode === "daily" || this.mode === "gauntlet") {
        this.menu();
      } else {
        this.setup(this.mode);
      }
    });
  }

  private resetTransient(): void {
    this.input.cancelAim();
    this.charging = false;
    this.touchFine = false;
    this.botWait = 0;
    this.botPlanned = null;
    this.keys.clear();
    this.audio.updateTension(0, false);
    this.audio.updateSlide(0, false);
  }

  private menu(): void {
    this.screen = "menu";
    this.match = null;
    this.activeDrill = null;
    this.resetTransient();
    clearHud(this.hudRoot);
    this.touch.innerHTML = "";
    this.hudActions.innerHTML = "";
    renderMenu(
      this.overlay,
      this.box,
      todayIsoDate(),
      (go) => {
        this.audio.resume();
        this.onMenuSelect(go);
      },
      () => {
        this.audio.resume();
        this.toggleMute();
      },
    );
  }

  private onMenuSelect(go: Mode): void {
    if (go === "drills") {
      this.openDrills();
    } else if (go === "daily") {
      this.beginDrill(dailyDrillForDate(todayIsoDate()), "daily");
    } else if (go === "gauntlet") {
      this.startGauntlet();
    } else {
      this.setup(go);
    }
  }

  private openDrills(): void {
    this.mode = "drills";
    this.screen = "drills";
    this.resetTransient();
    clearHud(this.hudRoot);
    this.touch.innerHTML = "";
    this.hudActions.innerHTML = "";
    renderDrills(
      this.overlay,
      this.box,
      (drill) => {
        this.audio.resume();
        this.beginDrill(drill, "drills");
      },
      () => {
        this.audio.resume();
        this.beginDrill(dailyDrillForDate(todayIsoDate()), "daily");
      },
      () => this.menu(),
    );
  }

  private beginDrill(drill: DrillDef, mode: "drills" | "daily"): void {
    this.mode = mode;
    this.activeDrill = drill;
    this.drillShotsUsed = 0;
    this.drillMaxPower = 0;
    const mods = mode === "daily" ? EMPTY_MODS : modsForSave(this.box, drill.p1Pen);
    this.match = startDrillMatch(drill, this.box.reducedMotion, mods);
    this.contactT = 0.5;
    this.cam.seat = 0;
    this.seatTarget = 0;
    this.resetTransient();
    this.syncCam();
    this.screen = "play";
    this.overlay.innerHTML = "";
    clearHud(this.hudRoot);
    this.syncHudActions();
    this.mountTouchControls();
  }

  private startGauntlet(): void {
    this.mode = "gauntlet";
    this.gauntletWave = 1;
    this.gauntletSpec = { ...penById(this.box.equipped) };
    this.gauntletMods = modsForSave(this.box, this.box.equipped);
    this.gauntletRng = createRng(hashSeed(`${todayIsoDate()}:${this.box.wins}:${Date.now()}`));
    this.launchGauntletWave();
  }

  private launchGauntletWave(): void {
    const { arenaId, bot, rivalScale } = gauntletWaveSetup(this.gauntletWave, this.gauntletRng);
    const playerFighter: Fighter = {
      spec: this.gauntletSpec ?? penById(this.box.equipped),
      mods: { ...this.gauntletMods },
      name: "You",
      human: true,
    };
    const rivalFighter = botFighter(bot);
    rivalFighter.spec = {
      ...rivalFighter.spec,
      mass: rivalFighter.spec.mass * (1 + (rivalScale - 1) * 0.5),
      maxSpeed: rivalFighter.spec.maxSpeed * (1 + (rivalScale - 1) * 0.4),
    };
    this.match = startMatch(
      playerFighter,
      rivalFighter,
      { ...DEFAULT_RULES, bestOf: 3, winnerKeeps: false, openingCap: false },
      this.box.reducedMotion,
      true,
      false,
      arenaId,
    );
    this.match.singleKo = true;
    this.contactT = 0.5;
    this.cam.seat = 0;
    this.seatTarget = 0;
    this.resetTransient();
    this.syncCam();
    this.screen = "play";
    this.overlay.innerHTML = "";
    clearHud(this.hudRoot);
    this.syncHudActions();
    this.mountTouchControls();
  }

  private setup(mode: Mode): void {
    this.mode = mode;
    this.screen = "setup";
    this.resetTransient();
    this.hudRoot.innerHTML = "";
    this.touch.innerHTML = "";
    this.hudActions.innerHTML = "";
    renderSetup(
      this.overlay,
      {
        mode,
        box: this.box,
        rules: this.rules,
        botId: this.botId,
        arenaId: this.arenaId,
        p2PenId: this.p2PenId,
        p2Mods: this.p2Mods,
      },
      modsForSave(this.box, this.box.equipped),
      {
        onBack: () => {
          this.readSetup();
          this.menu();
        },
        onPickPen: (nextId) => {
          if (this.mode === "bot" && !this.box.owned.includes(nextId)) return;
          this.readSetup();
          this.box.equipped = nextId;
          saveState(this.box);
          this.setup(mode);
        },
        onPickRival: (rivalId) => {
          this.readSetup();
          this.botId = rivalId;
          const rival = BOTS.find((b) => b.id === rivalId);
          if (rival) this.arenaId = rival.arenaId;
          this.setup(mode);
        },
        onFixLegality: () => {
          this.readSetup();
          const p1Spec = penById(this.box.equipped);
          if (this.rules.noMetal && p1Spec.metal) {
            this.box.equipped = this.box.owned.find((id) => !penById(id).metal) ?? "045";
          }
          if (this.rules.originalOnly) {
            const m1 = modsForSave(this.box, this.box.equipped);
            m1.coin = false;
            this.box.mods[this.box.equipped] = m1;
            this.p2Mods.coin = false;
          }
          if (this.mode === "pass" && this.rules.noMetal && penById(this.p2PenId).metal) {
            this.p2PenId = "045";
          }
          if (this.mode === "bot") {
            const rival = BOTS.find((b) => b.id === this.botId);
            if (rival && this.rules.noMetal && penById(rival.penId).metal) {
              this.rules.noMetal = false;
            }
          }
          saveState(this.box);
          this.setup(mode);
        },
        onStart: () => {
          this.audio.resume();
          this.readSetup();
          this.begin();
        },
      },
    );
  }

  private readSetup(): void {
    const vals = readSetupValues(
      this.overlay,
      {
        mode: this.mode,
        box: this.box,
        rules: this.rules,
        botId: this.botId,
        arenaId: this.arenaId,
        p2PenId: this.p2PenId,
        p2Mods: this.p2Mods,
      },
      modsForSave(this.box, this.box.equipped),
    );
    this.box.mods[this.box.equipped] = vals.p1Mods;
    this.box.reducedMotion = vals.reducedMotion;
    this.box.prefs = vals.prefs;
    this.box.p1Name = vals.p1Name;
    this.box.p2Name = vals.p2Name;
    this.p2Mods = vals.p2Mods;
    this.rules = vals.rules;
    this.botId = vals.botId;
    this.arenaId = vals.arenaId;
    this.p2PenId = vals.p2PenId;
    saveState(this.box);
  }

  private begin(): void {
    if (this.mode === "bot" && !this.box.owned.includes(this.box.equipped)) {
      this.box.equipped = this.box.owned[0]!;
      saveState(this.box);
    }
    const a = this.me();
    let b: Fighter;
    if (this.mode === "pass") {
      b = { spec: penById(this.p2PenId), mods: { ...this.p2Mods }, name: this.box.p2Name, human: true };
    } else if (this.mode === "practice") {
      b = { spec: penById("045"), mods: { ...EMPTY_MODS }, name: "Parked 045", human: false };
    } else {
      b = botFighter(BOTS.find((x) => x.id === this.botId) ?? BOTS[0]!);
    }
    this.match = startMatch(
      a,
      b,
      this.rules,
      this.box.reducedMotion,
      this.mode !== "practice",
      this.mode === "practice",
      this.arenaId,
    );

    this.contactT = 0.5;
    this.cam.seat = 0;
    this.seatTarget = 0;
    this.resetTransient();
    this.syncCam();

    if (this.match.inspectFoul !== null) {
      this.result();
      return;
    }

    this.screen = "play";
    this.overlay.innerHTML = "";
    clearHud(this.hudRoot);
    this.syncHudActions();
    this.mountTouchControls();
  }

  private syncTouchActiveStates(): void {
    this.touch.querySelector("[data-tip]")?.classList.toggle("on", this.contactT < 0.25);
    this.touch.querySelector("[data-mid]")?.classList.toggle("on", this.contactT >= 0.25 && this.contactT <= 0.75);
    this.touch.querySelector("[data-clip]")?.classList.toggle("on", this.contactT > 0.75);
  }

  private mountTouchControls(): void {
    this.touch.innerHTML = `
      <div class="seg" role="group" aria-label="Hit spot">
        <button data-tip>Tip</button>
        <button data-mid class="on">Mid</button>
        <button data-clip>Clip</button>
      </div>
      <button data-fine class="${this.touchFine ? "on" : ""}">0.1° Fine</button>
      <button data-assist class="${this.assist ? "on" : ""}">Assist</button>
      <button data-undo>Undo</button>
      <button data-charge>Hold charge</button>
      <button data-flick class="primary" disabled>Flick!</button>
      <button data-skip disabled>Skip KO</button>`;

    const ensureHumanAct = () =>
      Boolean(this.screen === "play" && this.match && this.match.fighters[this.match.turn].human && canAct(this.match));

    this.touch.querySelector("[data-tip]")!.addEventListener("click", () => {
      this.audio.resume();
      this.setContact(0.08);
    });
    this.touch.querySelector("[data-mid]")!.addEventListener("click", () => {
      this.audio.resume();
      this.setContact(0.5);
    });
    this.touch.querySelector("[data-clip]")!.addEventListener("click", () => {
      this.audio.resume();
      this.setContact(0.92);
    });
    this.touch.querySelector("[data-fine]")!.addEventListener("click", () => {
      this.audio.resume();
      this.toggleTouchFine();
    });
    this.touch.querySelector("[data-assist]")!.addEventListener("click", () => {
      this.audio.resume();
      this.toggleAssist();
    });
    this.touch.querySelector("[data-undo]")!.addEventListener("click", () => {
      this.audio.resume();
      if (!ensureHumanAct() || !this.match) return;
      undoPlacement(this.match);
      this.cancelAim();
    });
    this.touch.querySelector("[data-flick]")!.addEventListener("click", () => {
      this.audio.resume();
      if (ensureHumanAct()) this.releaseCurrentAim();
    });

    const chargeBtn = this.touch.querySelector<HTMLButtonElement>("[data-charge]")!;
    let chargePtrId: number | null = null;
    chargeBtn.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      this.audio.resume();
      if (!ensureHumanAct() || chargePtrId !== null) return;
      chargePtrId = ev.pointerId;
      try {
        chargeBtn.setPointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
      this.enterAim();
      this.charging = true;
      if (this.input.aim) this.input.setAim({ ...this.input.aim, power: CHARGE_START });
    });
    chargeBtn.addEventListener("pointerup", (ev) => {
      if (ev.pointerId !== chargePtrId) return;
      chargePtrId = null;
      if (this.charging) {
        this.charging = false;
        this.audio.updateTension(0, false);
        this.releaseCurrentAim();
      }
    });
    chargeBtn.addEventListener("pointercancel", (ev) => {
      if (ev.pointerId !== chargePtrId) return;
      chargePtrId = null;
      this.charging = false;
      this.audio.updateTension(0, false);
    });

    this.touch.querySelector("[data-skip]")!.addEventListener("click", () => {
      this.audio.resume();
      if (this.match) trySkipKo(this.match);
    });
  }

  private startReplay(): void {
    if (!this.match || this.match.lastKoReplay.length === 0) return;
    this.replayFrames = this.match.lastKoReplay;
    this.replayTime = 0;
    this.screen = "replay";
    this.overlay.innerHTML = "";
    this.touch.innerHTML = "";
    this.syncHudActions();
  }

  private exitReplay(): void {
    this.screen = "result";
    clearHud(this.hudRoot);
    this.hudActions.innerHTML = "";
    this.showResultOverlay();
  }

  private result(): void {
    if (!this.match || this.screen === "result") return;
    this.screen = "result";
    this.resetTransient();
    clearHud(this.hudRoot);
    this.touch.innerHTML = "";
    this.hudActions.innerHTML = "";

    const isFoul = this.match.inspectFoul !== null;
    const youWon = this.match.winner === 0;
    this.lastResultNotice = "";

    if (!isFoul && this.mode === "gauntlet") {
      if (youWon) {
        recordGauntletWave(this.box, this.gauntletWave);
        this.screen = "gauntlet_draft";
        const perks = draftPerks(this.gauntletRng, this.gauntletMods);
        renderGauntletDraft(
          this.overlay,
          this.gauntletWave,
          perks,
          (perk) => {
            const base = this.gauntletSpec ?? penById(this.box.equipped);
            const applied = perk.apply(base, this.gauntletMods);
            this.gauntletSpec = applied.spec;
            this.gauntletMods = applied.mods;
            this.gauntletWave += 1;
            this.launchGauntletWave();
          },
          () => this.menu(),
        );
        return;
      }
      const cleared = Math.max(0, this.gauntletWave - 1);
      const wasSparkleOwned = this.box.owned.includes("sparkle");
      recordGauntletWave(this.box, cleared);
      const unlockedSparkle = !wasSparkleOwned && this.box.owned.includes("sparkle");
      this.lastResultNotice = `Cleared ${cleared} wave${cleared === 1 ? "" : "s"} · Best: Wave ${this.box.gauntletBest}${unlockedSparkle ? " · Sparkle Neon unlocked!" : ""}`;
      this.showResultOverlay();
      return;
    }

    if (!isFoul && (this.mode === "drills" || this.mode === "daily") && this.activeDrill) {
      if (youWon) {
        const stars = scoreDrill(this.drillShotsUsed, this.drillMaxPower, this.activeDrill);
        if (this.activeDrill.id !== "shared-drill") {
          recordDrillStars(this.box, this.activeDrill.id, stars);
        }
        if (this.mode === "daily") {
          recordDailyClear(this.box, todayIsoDate());
          this.lastResultNotice = formatDailyShare(
            todayIsoDate(),
            stars,
            this.drillShotsUsed,
            this.drillMaxPower * 100,
          );
        } else {
          this.lastResultNotice = `${"★".repeat(stars)}${"☆".repeat(3 - stars)} · ${this.drillShotsUsed} flick${this.drillShotsUsed === 1 ? "" : "s"} · ${Math.round(this.drillMaxPower * 100)}% power`;
        }
      } else {
        this.lastResultNotice = "Your pen went off the desk — try again!";
      }
      this.showResultOverlay();
      return;
    }

    if (isFoul) {
      this.lastResultNotice = this.match.foulReason ?? "Inspect failed. Bring a legal pen.";
    } else if (this.mode === "bot") {
      recordMatchResult(this.box, youWon, this.match.fighters[1].botId);
      addPenXp(this.box, this.match.fighters[0].spec.id, youWon ? 100 : 25);
      if (this.match.stolen) {
        if (youWon) {
          const alreadyOwned = this.box.owned.includes(this.match.stolen.id);
          this.lastResultNotice = resolveBotRewardNotice(this.match.stolen, alreadyOwned);
          if (alreadyOwned) addPenXp(this.box, this.match.fighters[0].spec.id, 150);
          else winPen(this.box, this.match.stolen.id);
        } else {
          const canLose = this.box.owned.length > 1;
          losePen(this.box, this.match.fighters[0].spec.id);
          this.lastResultNotice = canLose
            ? `${this.match.fighters[0].spec.name} lost to ${this.match.fighters[1].name}.`
            : `${this.match.fighters[0].spec.name} spared (last pen in geometry box).`;
        }
      }
    } else if (this.match.stolen && this.mode === "pass") {
      const winnerName = this.match.fighters[this.match.winner ?? 0].name;
      this.lastResultNotice = `${winnerName} claims bragging rights to ${this.match.stolen.name}.`;
    }
    this.showResultOverlay();
  }

  private showResultOverlay(): void {
    if (!this.match) return;
    const isFoul = this.match.inspectFoul !== null;
    const youWon = this.match.winner === 0;
    const notice = this.lastResultNotice;
    let statsLine = "";
    let nextBot = null;

    if (!isFoul && this.mode === "bot") {
      statsLine = `Record: ${this.box.wins}–${this.box.losses} · Streak: ${this.box.streak} · Bench: ${this.box.beatenBots.length}/${BOTS.length}`;
      if (youWon) nextBot = nextRival(this.box.beatenBots);
    }

    let nextDrill: DrillDef | null = null;
    if (!isFoul && this.mode === "drills" && youWon && this.activeDrill && this.activeDrill.num > 0) {
      nextDrill = DRILLS.find((d) => d.num === this.activeDrill!.num + 1) ?? null;
    }

    const gauntletCleared = Math.max(0, this.gauntletWave - 1);
    const title = isFoul
      ? "Cheat hai"
      : this.mode === "gauntlet"
        ? `Gauntlet Over · Cleared ${gauntletCleared} wave${gauntletCleared === 1 ? "" : "s"}`
        : this.mode === "daily"
          ? youWon
            ? "Daily Cleared!"
            : "Daily Missed"
          : this.mode === "drills"
            ? youWon
              ? this.activeDrill && this.activeDrill.num > 0
                ? `Drill #${this.activeDrill.num} Cleared!`
                : "Drill Cleared!"
              : "Drill Failed"
            : this.mode === "pass"
              ? `${this.match.fighters[this.match.winner ?? 0].name} wins!`
              : youWon
                ? "Desk hai tera"
                : "Pen gira";

    const shareText =
      this.mode === "daily" && youWon
        ? notice
        : `Last Bench (Class 8-B): ${this.match.fighters[0].name} ${this.match.scores[0]}–${this.match.scores[1]} ${this.match.fighters[1].name} · ${title}`;

    renderResult(
      this.overlay,
      {
        title,
        p1Name: this.match.fighters[0].name,
        p2Name: this.match.fighters[1].name,
        scores: this.match.scores,
        notice,
        isFoul,
        statsLine,
        nextBot,
        shareText,
        hasReplay: this.match.lastKoReplay.length > 0,
        nextDrillLabel: nextDrill ? `Next: #${nextDrill.num} ${nextDrill.title} →` : undefined,
      },
      {
        onAgain: () => {
          this.audio.resume();
          if (this.mode === "gauntlet") this.startGauntlet();
          else if ((this.mode === "drills" || this.mode === "daily") && this.activeDrill) {
            this.beginDrill(this.activeDrill, this.mode);
          } else {
            this.begin();
          }
        },
        onSetup: () => {
          this.audio.resume();
          if (this.mode === "drills") this.openDrills();
          else if (this.mode === "daily" || this.mode === "gauntlet") this.menu();
          else this.setup(this.mode);
        },
        onMenu: () => {
          this.audio.resume();
          this.menu();
        },
        onNextRival: (rivalId) => {
          this.audio.resume();
          this.botId = rivalId;
          const rival = BOTS.find((b) => b.id === rivalId);
          if (rival) this.arenaId = rival.arenaId;
          this.begin();
        },
        onReplay: () => {
          this.audio.resume();
          this.startReplay();
        },
        onNextDrill: () => {
          if (!nextDrill) return;
          this.audio.resume();
          this.beginDrill(nextDrill, "drills");
        },
      },
    );
  }
}

function materialFor(spec: { metal: boolean; hex: boolean }): MaterialVoice {
  if (spec.metal) return "metal";
  if (spec.hex) return "wood";
  return "plastic";
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
