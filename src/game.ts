import { BenchAudio, haptic } from "./audio/sfx.ts";
import { BOTS, botFighter, botShot } from "./bots/bots.ts";
import {
  clampContact,
  parseShot,
  snapAim,
  snapYaw,
  type AimPrecision,
  type ShotCommand,
} from "./input/command.ts";
import {
  aimStep,
  BEAD_GRAB_R,
  CHARGE_PER_SEC,
  CHARGE_START,
  GRAB_R,
  KEY_AIM_COARSE_DPS,
  KEY_AIM_FINE_DPS,
  KEY_AIM_ULTRA_DPS,
  pullFromPointer,
  softAim,
} from "./input/feel.ts";
import {
  CONTACT_PRESETS,
  defaultAimDeg,
  KEY_HELP,
  powerNotch,
  SCROLL_KEYS,
} from "./input/keys.ts";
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
  type Fighter,
  type MatchState,
} from "./match/match.ts";
import { DEFAULT_RULES, type HouseRules } from "./match/rules.ts";
import { EMPTY_MODS, ROSTER, penById, type Mods } from "./pens/roster.ts";
import { radToDeg, wrapDeg, type Vec2 } from "./physics/vec2.ts";
import { contactPoint } from "./physics/world.ts";
import { drawMatch, layoutCam, toWorld, type AimPreview, type Cam } from "./render/draw.ts";
import { loadBox, losePen, modsFor, saveBox, winPen, type BoxSave } from "./storage/box.ts";

type Screen = "menu" | "setup" | "play" | "result";
type Mode = "practice" | "pass" | "bot";
type DragMode = "none" | "place" | "aim";

const DT = 1 / 120;

export class Game {
  private canvas: HTMLCanvasElement;
  private overlay: HTMLElement;
  private touch: HTMLElement;
  private hudActions: HTMLElement;
  private ctx: CanvasRenderingContext2D;
  private audio = new BenchAudio();
  private box: BoxSave = loadBox();
  private screen: Screen = "menu";
  private match: MatchState | null = null;
  private mode: Mode = "bot";
  private rules: HouseRules = { ...DEFAULT_RULES };
  private botId = "golu";
  private p2PenId = "stick10";
  private cam: Cam = { ox: 0, oy: 0, s: 1, seat: 0, cx: 0, cy: 0 };
  private viewW = 800;
  private viewH = 600;
  private seatTarget = 0;
  private keys = new Set<string>();
  private contactT = 0.5;
  private aim: AimPreview | null = null;
  private dragMode: DragMode = "none";
  private pullLine: { from: Vec2; to: Vec2 } | null = null;
  private charging = false;
  private assist = true;
  private pointerId: number | null = null;
  private botWait = 0;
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
  ) {
    this.canvas = canvas;
    this.overlay = overlay;
    this.touch = touch;
    this.hudActions = hudActions;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.ctx = ctx;
    this.audio.muted = this.box.muted;
    this.bind();
    const boot = new URLSearchParams(location.search).get("play");
    if (boot === "practice" || boot === "pass" || boot === "bot") {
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
  }

  private me(): Fighter {
    const id = this.box.equipped;
    return {
      spec: penById(id),
      mods: modsFor(this.box, id),
      name: this.mode === "pass" ? "P1" : "You",
      human: true,
    };
  }

  private precision(): AimPrecision {
    if (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")) return "ultra";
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
        this.releaseFlick();
      } else if (e.code === "Space") {
        this.charging = false;
      }
    }, sig);

    const clearInputs = () => {
      this.keys.clear();
      this.charging = false;
      this.dragMode = "none";
      this.pullLine = null;
      this.pointerId = null;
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
      if (this.match.phase === "aim" && this.aim && !e.shiftKey) {
        this.aim.power = Math.max(0.05, Math.min(1, this.aim.power + (e.deltaY > 0 ? -0.04 : 0.04)));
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
    window.addEventListener("resize", () => this.resize(), sig);
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas.parentElement!);
    }
    this.resize();
  }

  private toggleMute(): void {
    this.audio.muted = !this.audio.muted;
    this.box.muted = this.audio.muted;
    saveBox(this.box);
    this.syncHudActions();
    if (!this.audio.muted) this.audio.tick();
  }

  private toggleAssist(): void {
    this.assist = !this.assist;
    this.touch.querySelector("[data-assist]")?.classList.toggle("on", this.assist);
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
    const prec = this.precision();
    const step = aimStep(prec === "ultra", prec === "coarse");
    if (e.code === "KeyQ") addYaw(this.match, -step);
    if (e.code === "KeyE") addYaw(this.match, step);
    if (e.code === "BracketLeft") this.contactT = clampContact(this.contactT - 0.04);
    if (e.code === "BracketRight") this.contactT = clampContact(this.contactT + 0.04);
    const preset = CONTACT_PRESETS[e.code];
    if (preset !== undefined) this.contactT = preset;
    if (this.aim) this.aim.contactT = this.contactT;
    if (e.code === "KeyV") this.toggleAssist();
    if (e.code === "KeyR" && this.mode === "practice") {
      this.begin();
      return;
    }
    // Tap Left/Right applies exactly one crisp snapped step without softAim magnetic lockup.
    if (e.code === "ArrowLeft" && !e.repeat) {
      this.enterAim();
      if (this.aim) this.aim.aimDeg = snapAim(this.aim.aimDeg - step, prec);
      return;
    }
    if (e.code === "ArrowRight" && !e.repeat) {
      this.enterAim();
      if (this.aim) this.aim.aimDeg = snapAim(this.aim.aimDeg + step, prec);
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const notch = powerNotch(e.key);
      if (notch !== null) {
        this.enterAim();
        if (this.aim) this.aim.power = notch;
      }
    }
    if (e.code === "Tab") {
      if (this.match.phase === "aim") this.cancelAim();
      else this.enterAim();
      return;
    }
    if (e.code === "Enter") {
      if (this.match.phase === "aim" && this.aim) this.releaseFlick();
      else this.enterAim();
      return;
    }
    if (e.code === "Space") {
      this.enterAim();
      this.charging = true;
      if (this.aim) this.aim.power = CHARGE_START;
      return;
    }
    if (e.code === "Escape") this.cancelAim();
  }

  private enterAim(): void {
    if (!this.match || !canAct(this.match)) return;
    this.match.phase = "aim";
    const me = livePen(this.match);
    const them = this.match.world.pens[this.match.turn === 0 ? 1 : 0];
    if (!this.aim) {
      const raw = defaultAimDeg(me, them, this.contactT, this.precision());
      const toward = defaultAimDeg(me, them, this.contactT, "fine");
      this.aim = {
        aimDeg: softAim(raw, toward, this.assistOn()),
        power: 0.4,
        contactT: this.contactT,
      };
    } else {
      this.aim.contactT = this.contactT;
    }
  }

  private cancelAim(): void {
    if (!this.match) return;
    if (this.match.phase === "aim") this.match.phase = "place";
    this.aim = null;
    this.charging = false;
    this.dragMode = "none";
    this.pullLine = null;
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.parentElement!.getBoundingClientRect();
    this.viewW = Math.max(320, Math.round(r.width));
    this.viewH = Math.max(240, Math.round(r.height));
    this.canvas.width = Math.round(this.viewW * dpr);
    this.canvas.height = Math.round(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private cssPoint(e: PointerEvent): Vec2 {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onDown(e: PointerEvent): void {
    this.audio.resume();
    if (this.screen !== "play" || !this.match || !this.match.fighters[this.match.turn].human) return;
    if (this.match.phase === "cinema") {
      trySkipKo(this.match);
      return;
    }
    if (!canAct(this.match)) return;
    if (e.button === 2) {
      e.preventDefault();
      this.cancelAim();
      return;
    }
    if (e.button !== 0 && e.pointerType === "mouse") return;
    // Ignore secondary touches while an active drag is already captured.
    if (this.pointerId !== null) return;

    const p = this.cssPoint(e);
    const world = toWorld(this.cam, p, this.match.world.desk.w, this.match.world.desk.d);
    const pen = livePen(this.match);
    const grab = contactPoint(pen, this.contactT);
    const distBead = Math.hypot(world.x - grab.x, world.y - grab.y);
    const distBody = Math.hypot(world.x - pen.pos.x, world.y - pen.pos.y);

    if (distBead <= BEAD_GRAB_R) {
      // Grabbing the yellow contact bead starts a slingshot pull-to-aim & power flick.
      this.dragMode = "aim";
      this.pointerId = e.pointerId;
      this.canvas.setPointerCapture(e.pointerId);
      this.enterAim();
      this.pullLine = { from: grab, to: world };
      return;
    }
    if (distBody <= GRAB_R) {
      // Grabbing the pen barrel drags it cleanly anywhere on your half without accidentally firing.
      this.dragMode = "place";
      this.pointerId = e.pointerId;
      this.canvas.setPointerCapture(e.pointerId);
      this.match.phase = "place";
      this.aim = null;
      this.pullLine = null;
      return;
    }
    // Clicking empty desk aims TOWARD the clicked point.
    this.enterAim();
    if (this.aim) {
      const fwd = { x: world.x - grab.x, y: world.y - grab.y };
      const toward = defaultAimDeg(pen, this.match.world.pens[this.match.turn === 0 ? 1 : 0], this.contactT, "fine");
      const raw = wrapDeg(radToDeg(Math.atan2(fwd.y, fwd.x)));
      this.aim.aimDeg = softAim(snapAim(raw, this.precision()), toward, this.assistOn());
      this.aim.power = Math.max(this.aim.power, 0.35);
    }
  }

  private onMove(e: PointerEvent): void {
    if (this.dragMode === "none" || e.pointerId !== this.pointerId || !this.match) return;
    if (!canAct(this.match)) {
      this.onCancel(e);
      return;
    }
    const p = this.cssPoint(e);
    const world = toWorld(this.cam, p, this.match.world.desk.w, this.match.world.desk.d);
    if (this.dragMode === "place") {
      setPlace(this.match, world);
      return;
    }
    const pen = livePen(this.match);
    const grab = contactPoint(pen, this.contactT);
    const back = { x: grab.x - world.x, y: grab.y - world.y };
    const dist = Math.hypot(back.x, back.y);
    this.pullLine = { from: grab, to: world };
    if (dist < 0.8) return;
    const them = this.match.world.pens[this.match.turn === 0 ? 1 : 0];
    const toward = defaultAimDeg(pen, them, this.contactT, "fine");
    const raw = snapAim(wrapDeg(radToDeg(Math.atan2(back.y, back.x))), this.precision());
    const aimDeg = softAim(raw, toward, this.assistOn());
    const power = pullFromPointer(dist);
    this.aim = { aimDeg, power, contactT: this.contactT };
  }

  private onUp(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    const mode = this.dragMode;
    this.pointerId = null;
    this.dragMode = "none";
    this.pullLine = null;
    if (mode === "aim") this.releaseFlick();
  }

  private onCancel(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.dragMode = "none";
    this.pullLine = null;
    this.charging = false;
  }

  private releaseFlick(): void {
    if (!this.match || !this.aim || !canAct(this.match)) return;
    if (this.aim.power < 0.04) {
      this.charging = false;
      this.cancelAim();
      return;
    }
    const pen = livePen(this.match);
    const cmd: ShotCommand = parseShot({
      place: { x: pen.pos.x, y: pen.pos.y },
      yawDeg: snapYaw(radToDeg(pen.angle), this.precision()),
      contactT: this.contactT,
      aimDeg: this.aim.aimDeg,
      power: this.aim.power,
    });
    fire(this.match, cmd);
    this.aim = null;
    this.charging = false;
    this.audio.clack(false);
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
    if (this.screen !== "play" || !this.match) return;
    // Ease camera seat rotation only in Pass & Play (keeps desk stable in solo/practice).
    this.seatTarget = this.mode === "pass" ? this.match.turn : 0;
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
        if (this.aim) this.aim.power = Math.min(1, this.aim.power + CHARGE_PER_SEC * dt);
      }
      if (this.aim) {
        if (this.keys.has("ArrowLeft")) {
          this.aim.aimDeg = wrapDeg(this.aim.aimDeg - aimDps * dt);
        }
        if (this.keys.has("ArrowRight")) {
          this.aim.aimDeg = wrapDeg(this.aim.aimDeg + aimDps * dt);
        }
        if (this.keys.has("ArrowUp") || this.keys.has("Equal") || this.keys.has("NumpadAdd")) {
          this.aim.power = Math.min(1, this.aim.power + powerStep);
        }
        if (this.keys.has("ArrowDown") || this.keys.has("Minus") || this.keys.has("NumpadSubtract")) {
          this.aim.power = Math.max(0.05, this.aim.power - powerStep);
        }
        this.aim.contactT = this.contactT;
      }
    }

    if (
      this.match.phase === "place" &&
      !this.match.fighters[this.match.turn].human &&
      this.match.fighters[this.match.turn].botId
    ) {
      this.botWait += dt;
      if (this.botWait > 0.55) {
        this.botWait = 0;
        const def = BOTS.find((b) => b.id === this.match!.fighters[this.match!.turn].botId) ?? BOTS[0]!;
        const me = livePen(this.match);
        const them = this.match.world.pens[this.match.turn === 0 ? 1 : 0];
        fire(this.match, botShot(def, me, them, this.match.world));
        this.audio.clack(false);
      }
    } else {
      this.botWait = 0;
    }

    const before = this.match.ko?.phase ?? null;
    const ev = stepMatch(this.match, dt);
    if (ev.clack) this.audio.clack(ev.heavy);
    if (ev.ink) this.audio.ink();
    if (ev.snap) {
      this.audio.snap();
      haptic(55, true);
    }
    const after = this.match.ko?.phase ?? null;
    if (before !== "hitstop" && after === "hitstop") {
      this.audio.hitstop();
      haptic(40, true);
    }
    if (before !== "floor" && after === "floor") this.audio.floor();
    if (before !== "lettering" && after === "lettering") this.audio.koSting();

    const skipBtn = this.touch.querySelector<HTMLButtonElement>("[data-skip]");
    if (skipBtn) {
      skipBtn.disabled = !(this.match.phase === "cinema" && this.match.ko?.skippable);
    }

    if (this.match.phase === "over") this.result();
  }

  private paint(): void {
    if (this.screen !== "play" || !this.match) return;
    this.cam = layoutCam(
      this.viewW,
      this.viewH,
      this.match.world.desk.w,
      this.match.world.desk.d,
      this.cam.seat,
      this.match.ko,
    );
    drawMatch(this.ctx, this.match, this.cam, this.aim, this.contactT, this.viewW, this.viewH, {
      charging: this.charging,
      assist: this.assistOn(),
      precision: this.precision(),
      muted: this.audio.muted,
      pullLine: this.pullLine,
    });
  }

  private syncHudActions(): void {
    if (this.screen !== "play") {
      this.hudActions.innerHTML = "";
      return;
    }
    const resetBtn = this.mode === "practice" ? `<button data-reset title="Reset desk (R)">Reset</button>` : "";
    this.hudActions.innerHTML = `
      ${resetBtn}
      <button data-mute title="Toggle sound (M)">${this.audio.muted ? "Sound: Off" : "Sound: On"}</button>
      <button data-box>Geometry Box</button>`;
    this.hudActions.querySelector("[data-mute]")?.addEventListener("click", () => {
      this.audio.resume();
      this.toggleMute();
    });
    this.hudActions.querySelector("[data-reset]")?.addEventListener("click", () => {
      this.audio.resume();
      this.begin();
    });
    this.hudActions.querySelector("[data-box]")?.addEventListener("click", () => {
      this.audio.resume();
      this.setup(this.mode);
    });
  }

  private menu(): void {
    this.screen = "menu";
    this.match = null;
    this.aim = null;
    this.charging = false;
    this.dragMode = "none";
    this.pullLine = null;
    this.pointerId = null;
    this.keys.clear();
    this.touch.innerHTML = "";
    this.hudActions.innerHTML = "";
    this.overlay.innerHTML = `
      <div class="panel home">
        <p class="chalk">Class 8-B · Last bench · Period 6</p>
        <h1>LAST BENCH</h1>
        <p class="tag">Two pens. One teak desk. Pull the yellow bead to flick, drag the barrel to place, send theirs to the floor.</p>
        <div class="col">
          <button data-go="practice">Practice desk</button>
          <button data-go="pass">Pass &amp; Play</button>
          <button data-go="bot">Vs last bench</button>
        </div>
        <p class="hint">${KEY_HELP}</p>
      </div>`;
    this.overlay.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        this.audio.resume();
        const go = (b as HTMLButtonElement).dataset.go;
        if (go === "practice" || go === "pass" || go === "bot") this.setup(go);
      });
    });
  }

  private setup(mode: Mode): void {
    this.mode = mode;
    this.screen = "setup";
    this.charging = false;
    this.dragMode = "none";
    this.pullLine = null;
    this.pointerId = null;
    this.touch.innerHTML = "";
    this.hudActions.innerHTML = "";

    const bots = BOTS.map(
      (b) => `<option value="${b.id}" ${b.id === this.botId ? "selected" : ""}>${b.name} — ${b.blurb}</option>`,
    ).join("");
    const p2Pens = ROSTER.map(
      (p) => `<option value="${p.id}" ${p.id === this.p2PenId ? "selected" : ""}>${p.name} — ${p.blurb}</option>`,
    ).join("");

    const pens = ROSTER.map((p) => {
      const owned = this.box.owned.includes(p.id);
      const locked = mode === "bot" && !owned;
      const badge = locked ? `<span class="pen-badge">Win it</span>` : owned && mode === "bot" ? `<span class="pen-badge">Owned</span>` : "";
      return `<button class="pen ${this.box.equipped === p.id ? "on" : ""}" data-pen="${p.id}" ${locked ? "disabled" : ""}>
        <div class="pen-head"><strong>${p.name}</strong>${badge}</div>
        <span>${p.blurb}</span>
        <em>${p.vice}</em>
      </button>`;
    }).join("");

    const mods: Mods = modsFor(this.box, this.box.equipped);
    this.overlay.innerHTML = `
      <div class="panel setup">
        <button class="back" data-back>← corridor</button>
        <h2>Geometry box</h2>
        <div class="pens">${pens}</div>
        ${mode === "bot" ? `<p class="hint">Win a locked pen by beating its owner with <strong>Winner keeps the pen</strong> enabled — or test every pen freely in Practice &amp; Pass &amp; Play.</p>` : ""}
        <h3>Jugaad</h3>
        <div class="mods">
          <label>Tape (${mods.tape}) <input id="tape" type="range" min="0" max="3" step="1" value="${mods.tape}"></label>
          <label><input id="cap" type="checkbox" ${mods.doubleCap ? "checked" : ""}> Double cap</label>
          <label><input id="coin" type="checkbox" ${mods.coin ? "checked" : ""}> Coin in barrel</label>
          <label><input id="rubber" type="checkbox" ${mods.rubber ? "checked" : ""}> Rubber band</label>
          <label><input id="refill" type="checkbox" ${mods.extraRefill ? "checked" : ""}> Extra refill</label>
        </div>
        <h3>House rules</h3>
        <div class="mods">
          <label><input id="centre" type="checkbox" ${this.rules.centreOut ? "checked" : ""}> Centre-out</label>
          <label><input id="capflick" type="checkbox" ${this.rules.openingCap ? "checked" : ""}> Opening flick capped (42%)</label>
          <label><input id="firstko" type="checkbox" ${this.rules.firstTurnKoBan ? "checked" : ""}> No first-turn KO</label>
          <label><input id="nometal" type="checkbox" ${this.rules.noMetal ? "checked" : ""}> No metal</label>
          <label><input id="original" type="checkbox" ${this.rules.originalOnly ? "checked" : ""}> Original only (no coin)</label>
          <label><input id="keeps" type="checkbox" ${this.rules.winnerKeeps ? "checked" : ""}> Winner keeps the pen</label>
          <label><input id="hexsnap" type="checkbox" ${this.rules.hexSnap ? "checked" : ""}> Hex pencil snap</label>
          <label><input id="motion" type="checkbox" ${this.box.reducedMotion ? "checked" : ""}> Reduced KO motion</label>
        </div>
        ${mode === "bot" ? `<h3>Opposite bench</h3><select id="bot">${bots}</select>` : ""}
        ${mode === "pass" ? `<h3>Player 2 pen</h3><select id="p2pen">${p2Pens}</select>` : ""}
        <button class="go" data-start>Sit down</button>
      </div>`;

    this.overlay.querySelector("[data-back]")!.addEventListener("click", () => {
      this.readSetup();
      this.menu();
    });
    const tapeInput = this.overlay.querySelector<HTMLInputElement>("#tape");
    tapeInput?.addEventListener("input", () => {
      const label = tapeInput.parentElement;
      if (label && label.firstChild) label.firstChild.textContent = `Tape (${tapeInput.value}) `;
    });
    this.overlay.querySelectorAll("[data-pen]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextId = (btn as HTMLElement).dataset.pen!;
        if (this.mode === "bot" && !this.box.owned.includes(nextId)) return;
        // Persist current mods/rules/selections before switching pens so nothing is lost.
        this.readSetup();
        this.box.equipped = nextId;
        saveBox(this.box);
        this.setup(mode);
      });
    });
    this.overlay.querySelector("[data-start]")!.addEventListener("click", () => {
      this.audio.resume();
      this.readSetup();
      this.begin();
    });
  }

  private readSetup(): void {
    const $ = (id: string) => this.overlay.querySelector<HTMLInputElement>(`#${id}`);
    const tapeRaw = Number($("tape")?.value ?? 0);
    const tape = (Number.isFinite(tapeRaw) ? Math.max(0, Math.min(3, Math.round(tapeRaw))) : 0) as 0 | 1 | 2 | 3;
    const mods: Mods = {
      tape,
      doubleCap: Boolean($("cap")?.checked),
      coin: Boolean($("coin")?.checked),
      rubber: Boolean($("rubber")?.checked),
      extraRefill: Boolean($("refill")?.checked),
    };
    this.box.mods[this.box.equipped] = mods;
    this.box.reducedMotion = Boolean($("motion")?.checked);
    saveBox(this.box);
    this.rules = {
      ...this.rules,
      centreOut: Boolean($("centre")?.checked),
      openingCap: Boolean($("capflick")?.checked),
      firstTurnKoBan: Boolean($("firstko")?.checked),
      noMetal: Boolean($("nometal")?.checked),
      originalOnly: Boolean($("original")?.checked),
      winnerKeeps: Boolean($("keeps")?.checked),
      hexSnap: $("hexsnap") ? Boolean($("hexsnap")!.checked) : this.rules.hexSnap,
    };
    const bot = this.overlay.querySelector<HTMLSelectElement>("#bot");
    if (bot) this.botId = bot.value;
    const p2 = this.overlay.querySelector<HTMLSelectElement>("#p2pen");
    if (p2) this.p2PenId = p2.value;
  }

  private begin(): void {
    // Ensure equipped pen is owned when entering bot mode.
    if (this.mode === "bot" && !this.box.owned.includes(this.box.equipped)) {
      this.box.equipped = this.box.owned[0]!;
      saveBox(this.box);
    }
    const a = this.me();
    let b: Fighter;
    if (this.mode === "pass") {
      b = { spec: penById(this.p2PenId), mods: { ...EMPTY_MODS }, name: "P2", human: true };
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
    );

    // Reset all transient state cleanly on every match start / rematch.
    this.contactT = 0.5;
    this.aim = null;
    this.charging = false;
    this.dragMode = "none";
    this.pullLine = null;
    this.pointerId = null;
    this.botWait = 0;
    this.cam.seat = 0;
    this.seatTarget = 0;
    this.keys.clear();

    if (this.match.inspectFoul !== null) {
      this.result();
      return;
    }

    this.screen = "play";
    this.overlay.innerHTML = "";
    this.syncHudActions();
    this.mountTouchControls();

    if (import.meta.env.DEV && new URLSearchParams(location.search).get("demo") === "ko" && this.match) {
      this.match.openingFlick = false;
      this.match.world.pens[1].pos.x = 92;
      fire(this.match, {
        place: { x: 74, y: this.match.world.pens[0].pos.y },
        yawDeg: 0,
        contactT: 0.5,
        aimDeg: 0,
        power: 1,
      });
    }
  }

  private mountTouchControls(): void {
    this.touch.innerHTML = `
      <button data-aim>Aim</button>
      <button data-charge>Hold charge</button>
      <button data-assist class="${this.assist ? "on" : ""}">Assist</button>
      <button data-ccw>Q</button>
      <button data-cw>E</button>
      <button data-tip>Z tip</button>
      <button data-mid>X mid</button>
      <button data-clip>C clip</button>
      <button data-skip disabled>Skip KO</button>`;

    const ensureHumanAct = () =>
      Boolean(this.screen === "play" && this.match && this.match.fighters[this.match.turn].human && canAct(this.match));

    this.touch.querySelector("[data-aim]")!.addEventListener("click", () => {
      this.audio.resume();
      if (ensureHumanAct()) this.enterAim();
    });

    const chargeBtn = this.touch.querySelector<HTMLButtonElement>("[data-charge]")!;
    chargeBtn.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      this.audio.resume();
      if (!ensureHumanAct()) return;
      chargeBtn.setPointerCapture(ev.pointerId);
      this.enterAim();
      this.charging = true;
      if (this.aim) this.aim.power = CHARGE_START;
    });
    chargeBtn.addEventListener("pointerup", () => {
      if (this.charging) {
        this.charging = false;
        this.releaseFlick();
      }
    });
    chargeBtn.addEventListener("pointercancel", () => {
      this.charging = false;
    });

    this.touch.querySelector("[data-assist]")!.addEventListener("click", () => {
      this.audio.resume();
      this.toggleAssist();
    });
    this.touch.querySelector("[data-cw]")!.addEventListener("click", () => {
      this.audio.resume();
      if (!ensureHumanAct() || !this.match) return;
      const prec = this.precision();
      addYaw(this.match, aimStep(prec === "ultra", prec === "coarse"));
    });
    this.touch.querySelector("[data-ccw]")!.addEventListener("click", () => {
      this.audio.resume();
      if (!ensureHumanAct() || !this.match) return;
      const prec = this.precision();
      addYaw(this.match, -aimStep(prec === "ultra", prec === "coarse"));
    });
    this.touch.querySelector("[data-tip]")!.addEventListener("click", () => {
      this.audio.resume();
      this.contactT = 0.08;
      if (this.aim) this.aim.contactT = this.contactT;
    });
    this.touch.querySelector("[data-mid]")!.addEventListener("click", () => {
      this.audio.resume();
      this.contactT = 0.5;
      if (this.aim) this.aim.contactT = this.contactT;
    });
    this.touch.querySelector("[data-clip]")!.addEventListener("click", () => {
      this.audio.resume();
      this.contactT = 0.92;
      if (this.aim) this.aim.contactT = this.contactT;
    });
    this.touch.querySelector("[data-skip]")!.addEventListener("click", () => {
      this.audio.resume();
      if (this.match) trySkipKo(this.match);
    });
  }

  private result(): void {
    if (!this.match || this.screen === "result") return;
    this.screen = "result";
    this.charging = false;
    this.dragMode = "none";
    this.pullLine = null;
    this.pointerId = null;
    this.touch.innerHTML = "";
    this.hudActions.innerHTML = "";

    const isFoul = this.match.inspectFoul !== null;
    const youWon = this.match.winner === 0;
    let notice = "";

    if (isFoul) {
      notice = `<p class="notice">${this.match.foulReason ?? "Inspect failed. Bring a legal pen."}</p>`;
    } else if (this.match.stolen) {
      if (this.mode === "bot") {
        if (youWon) {
          winPen(this.box, this.match.stolen.id);
          notice = `<p class="notice">${this.match.stolen.name} added to your geometry box.</p>`;
        } else {
          losePen(this.box, this.match.fighters[0].spec.id);
          notice = `<p class="notice">${this.match.fighters[0].spec.name} lost to ${this.match.fighters[1].name}.</p>`;
        }
      } else if (this.mode === "pass") {
        const winnerName = this.match.fighters[this.match.winner ?? 0].name;
        notice = `<p class="notice">${winnerName} claims bragging rights to ${this.match.stolen.name}.</p>`;
      }
    }

    const title = isFoul
      ? "Cheat hai"
      : this.mode === "pass"
        ? `${this.match.fighters[this.match.winner ?? 0].name} wins!`
        : youWon
          ? "Desk hai tera"
          : "Pen gira";

    const primaryBtn = isFoul
      ? `<button data-setup>Open geometry box</button>`
      : `<button data-again>Ek aur</button>`;

    this.overlay.innerHTML = `
      <div class="panel">
        <h2>${title}</h2>
        <p>${this.match.fighters[0].name} ${this.match.scores[0]} – ${this.match.scores[1]} ${this.match.fighters[1].name}</p>
        ${notice}
        <div class="row">
          ${primaryBtn}
          <button data-setup-alt>Geometry box</button>
          <button data-back>Corridor</button>
        </div>
      </div>`;

    this.overlay.querySelector("[data-again]")?.addEventListener("click", () => {
      this.audio.resume();
      this.begin();
    });
    this.overlay.querySelector("[data-setup]")?.addEventListener("click", () => {
      this.audio.resume();
      this.setup(this.mode);
    });
    this.overlay.querySelector("[data-setup-alt]")?.addEventListener("click", () => {
      this.audio.resume();
      this.setup(this.mode);
    });
    this.overlay.querySelector("[data-back]")?.addEventListener("click", () => {
      this.audio.resume();
      this.menu();
    });
    if (isFoul) {
      this.overlay.querySelector("[data-setup-alt]")?.remove();
    }
  }
}
