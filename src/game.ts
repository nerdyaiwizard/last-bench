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
  AIM_START,
  aimStep,
  CHARGE_PER_SEC,
  CHARGE_START,
  GRAB_R,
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
import { radToDeg, wrapDeg } from "./physics/vec2.ts";
import { contactPoint } from "./physics/world.ts";
import { drawMatch, layoutCam, toWorld, type AimPreview, type Cam } from "./render/draw.ts";
import { loadBox, losePen, modsFor, saveBox, winPen, type BoxSave } from "./storage/box.ts";

type Screen = "menu" | "setup" | "play" | "result";

const DT = 1 / 120;

export class Game {
  private canvas: HTMLCanvasElement;
  private overlay: HTMLElement;
  private touch: HTMLElement;
  private ctx: CanvasRenderingContext2D;
  private audio = new BenchAudio();
  private box: BoxSave = loadBox();
  private screen: Screen = "menu";
  private match: MatchState | null = null;
  private mode: "practice" | "pass" | "bot" = "bot";
  private rules: HouseRules = { ...DEFAULT_RULES };
  private botId = "golu";
  private cam: Cam = { ox: 0, oy: 0, s: 1, seat: 0 };
  private seatTarget = 0;
  private keys = new Set<string>();
  private contactT = 0.5;
  private aim: AimPreview | null = null;
  private dragging = false;
  private aiming = false;
  private charging = false;
  private assist = true;
  private pointerId: number | null = null;
  private botWait = 0;
  private acc = 0;
  private last = performance.now();

  constructor(canvas: HTMLCanvasElement, overlay: HTMLElement, touch: HTMLElement) {
    this.canvas = canvas;
    this.overlay = overlay;
    this.touch = touch;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    this.ctx = ctx;
    this.bind();
    const boot = new URLSearchParams(location.search).get("play");
    if (boot === "practice" || boot === "pass" || boot === "bot") {
      this.mode = boot;
      this.begin();
    } else {
      this.menu();
    }
    requestAnimationFrame(this.frame);
  }

  private me(): Fighter {
    return {
      spec: penById(this.box.equipped),
      mods: modsFor(this.box, this.box.equipped),
      name: "You",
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

  private bind(): void {
    window.addEventListener("keydown", (e) => {
      this.audio.resume();
      this.keys.add(e.code);
      if (SCROLL_KEYS.has(e.code)) e.preventDefault();
      if (this.screen !== "play" || !this.match) return;
      this.onKey(e);
    });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
      if (e.code === "Space" && this.charging) {
        this.charging = false;
        this.releaseFlick();
      }
    });
    this.canvas.addEventListener("wheel", (e) => {
      if (!this.match || this.screen !== "play" || !canAct(this.match)) return;
      e.preventDefault();
      const prec = this.precision();
      if (this.match.phase === "aim" && this.aim && !e.shiftKey) {
        this.aim.power = Math.max(0.05, Math.min(1, this.aim.power + (e.deltaY > 0 ? -0.04 : 0.04)));
        return;
      }
      addYaw(this.match, e.deltaY > 0 ? aimStep(prec === "ultra", prec === "coarse") : -aimStep(prec === "ultra", prec === "coarse"));
    }, { passive: false });
    this.canvas.addEventListener("pointerdown", (e) => this.onDown(e));
    this.canvas.addEventListener("pointermove", (e) => this.onMove(e));
    this.canvas.addEventListener("pointerup", (e) => this.onUp(e));
    this.canvas.addEventListener("pointercancel", (e) => this.onUp(e));
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.match) return;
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
    if (e.code === "KeyV") {
      this.assist = !this.assist;
      this.audio.tick();
    }
    const notch = powerNotch(e.key);
    if (notch !== null) {
      this.enterAim();
      if (this.aim) this.aim.power = notch;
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
      if (this.aim && this.aim.power < CHARGE_START) this.aim.power = CHARGE_START;
      return;
    }
    if (e.code === "Escape") this.cancelAim();
  }

  private enterAim(): void {
    if (!this.match || !canAct(this.match)) return;
    this.match.phase = "aim";
    const me = livePen(this.match);
    const them = this.match.world.pens[this.match.turn === 0 ? 1 : 0];
    const raw = this.aim?.aimDeg ?? defaultAimDeg(me, them, this.contactT, this.precision());
    const toward = defaultAimDeg(me, them, this.contactT, "fine");
    this.aim = {
      aimDeg: softAim(raw, toward, this.assistOn()),
      power: this.aim?.power ?? 0.4,
      contactT: this.contactT,
    };
  }

  private cancelAim(): void {
    if (!this.match) return;
    if (this.match.phase === "aim") this.match.phase = "place";
    this.aim = null;
    this.charging = false;
  }

  private resize(): void {
    const dpr = Math.min(devicePixelRatio, 2);
    const r = this.canvas.parentElement!.getBoundingClientRect();
    this.canvas.width = Math.max(320, r.width) * dpr;
    this.canvas.height = Math.max(240, r.height) * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private cssPoint(e: PointerEvent): { x: number; y: number } {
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
    if (this.match.phase !== "place" && this.match.phase !== "aim") return;
    if (e.button === 2) {
      e.preventDefault();
      this.cancelAim();
      return;
    }
    const p = this.cssPoint(e);
    const world = toWorld(this.cam, p, this.match.world.desk.w, this.match.world.desk.d);
    const pen = livePen(this.match);
    const grab = contactPoint(pen, this.contactT);
    const nearGrab = (world.x - grab.x) ** 2 + (world.y - grab.y) ** 2 <= GRAB_R * GRAB_R;
    const nearPen = (world.x - pen.pos.x) ** 2 + (world.y - pen.pos.y) ** 2 <= GRAB_R * GRAB_R;
    if (!nearGrab && !nearPen) {
      // Click desk: lock aim toward that point. Hold Space to charge, or pull the pen to set power.
      this.enterAim();
      if (this.aim) {
        const back = { x: grab.x - world.x, y: grab.y - world.y };
        const toward = defaultAimDeg(pen, this.match.world.pens[this.match.turn === 0 ? 1 : 0], this.contactT, "fine");
        const raw = wrapDeg(radToDeg(Math.atan2(back.y, back.x)));
        this.aim.aimDeg = softAim(snapAim(raw, this.precision()), toward, this.assistOn());
        this.aim.power = Math.max(this.aim.power, 0.3);
      }
      return;
    }
    this.dragging = true;
    this.aiming = false;
    this.pointerId = e.pointerId;
    this.canvas.setPointerCapture(e.pointerId);
    this.match.phase = "place";
  }

  private onMove(e: PointerEvent): void {
    if (!this.dragging || e.pointerId !== this.pointerId || !this.match) return;
    const p = this.cssPoint(e);
    const world = toWorld(this.cam, p, this.match.world.desk.w, this.match.world.desk.d);
    const pen = livePen(this.match);
    if (!this.aiming) {
      const grab = contactPoint(pen, this.contactT);
      const d = Math.hypot(world.x - grab.x, world.y - grab.y);
      if (d > AIM_START) {
        this.aiming = true;
        this.match.phase = "aim";
      } else {
        setPlace(this.match, world);
        return;
      }
    }
    const grab = contactPoint(pen, this.contactT);
    const back = { x: grab.x - world.x, y: grab.y - world.y };
    const them = this.match.world.pens[this.match.turn === 0 ? 1 : 0];
    const toward = defaultAimDeg(pen, them, this.contactT, "fine");
    const raw = snapAim(wrapDeg(radToDeg(Math.atan2(back.y, back.x))), this.precision());
    const aimDeg = softAim(raw, toward, this.assistOn());
    const power = pullFromPointer(Math.hypot(back.x, back.y));
    this.aim = { aimDeg, power, contactT: this.contactT };
  }

  private onUp(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.dragging = false;
    if (this.aiming) this.releaseFlick();
    this.aiming = false;
  }

  private releaseFlick(): void {
    if (!this.match || !this.aim) return;
    if (this.aim.power < 0.04) {
      this.charging = false;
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
    const raw = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.acc += raw;
    while (this.acc >= DT) {
      this.tick(DT);
      this.acc -= DT;
    }
    this.paint();
    requestAnimationFrame(this.frame);
  };

  private tick(dt: number): void {
    if (this.screen !== "play" || !this.match) return;
    this.seatTarget = this.match.turn;
    this.cam.seat += (this.seatTarget - this.cam.seat) * 0.08;

    if (this.match.fighters[this.match.turn].human && canAct(this.match)) {
      const prec = this.precision();
      const placeStep = (prec === "ultra" ? 0.7 : prec === "coarse" ? 3.2 : 1.6) * dt * 60;
      if (this.keys.has("KeyW")) nudgePlace(this.match, 0, -placeStep);
      if (this.keys.has("KeyS")) nudgePlace(this.match, 0, placeStep);
      if (this.keys.has("KeyA")) nudgePlace(this.match, -placeStep, 0);
      if (this.keys.has("KeyD")) nudgePlace(this.match, placeStep, 0);
      const aStep = aimStep(prec === "ultra", prec === "coarse");
      const powerStep = (prec === "ultra" ? 0.18 : prec === "coarse" ? 0.55 : 0.32) * dt;
      if (
        this.keys.has("ArrowLeft") ||
        this.keys.has("ArrowRight") ||
        this.keys.has("ArrowUp") ||
        this.keys.has("ArrowDown")
      ) {
        this.enterAim();
      }
      if (this.charging) {
        this.enterAim();
        if (this.aim) this.aim.power = Math.min(1, this.aim.power + CHARGE_PER_SEC * dt);
      }
      if (this.aim) {
        const me = livePen(this.match);
        const them = this.match.world.pens[this.match.turn === 0 ? 1 : 0];
        const toward = defaultAimDeg(me, them, this.contactT, "fine");
        if (this.keys.has("ArrowLeft")) {
          this.aim.aimDeg = softAim(snapAim(this.aim.aimDeg - aStep, prec), toward, this.assistOn());
        }
        if (this.keys.has("ArrowRight")) {
          this.aim.aimDeg = softAim(snapAim(this.aim.aimDeg + aStep, prec), toward, this.assistOn());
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

    if (this.mode === "practice" && this.match.turn === 1 && this.match.phase === "place") {
      this.match.turn = 0;
      return;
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
    const after = this.match.ko?.phase ?? null;
    if (before !== "hitstop" && after === "hitstop") {
      this.audio.hitstop();
      haptic(40, true);
    }
    if (before !== "floor" && after === "floor") this.audio.floor();
    if (before !== "lettering" && after === "lettering") this.audio.koSting();
    if (this.match.phase === "over") this.result();
  }

  private paint(): void {
    if (this.screen !== "play" || !this.match) return;
    const cssW = this.canvas.width / Math.min(devicePixelRatio, 2);
    const cssH = this.canvas.height / Math.min(devicePixelRatio, 2);
    this.cam = layoutCam(
      cssW,
      cssH,
      this.match.world.desk.w,
      this.match.world.desk.d,
      this.cam.seat,
      this.match.ko,
    );
    drawMatch(this.ctx, this.match, this.cam, this.aim, this.contactT, {
      charging: this.charging,
      assist: this.assistOn(),
      precision: this.precision(),
    });
  }

  private menu(): void {
    this.screen = "menu";
    this.match = null;
    this.overlay.innerHTML = `
      <div class="panel home">
        <p class="chalk">Class 8-B · Last bench · Period 6</p>
        <h1>LAST BENCH</h1>
        <p class="tag">Two pens. One teak desk. Flick yours, keep it on, send theirs to the floor.</p>
        <div class="col">
          <button data-go="practice">Practice desk</button>
          <button data-go="pass">Pass & Play</button>
          <button data-go="bot">Vs last bench</button>
        </div>
        <p class="hint">${KEY_HELP}</p>
      </div>`;
    this.touch.innerHTML = "";
    this.overlay.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        this.audio.resume();
        const go = (b as HTMLButtonElement).dataset.go;
        if (go === "practice" || go === "pass" || go === "bot") this.setup(go);
      });
    });
  }

  private setup(mode: "practice" | "pass" | "bot"): void {
    this.mode = mode;
    this.screen = "setup";
    const bots = BOTS.map(
      (b) => `<option value="${b.id}" ${b.id === this.botId ? "selected" : ""}>${b.name} — ${b.blurb}</option>`,
    ).join("");
    const pens = ROSTER.map(
        (p) =>
          `<button class="pen ${this.box.equipped === p.id ? "on" : ""}" data-pen="${p.id}">
            <strong>${p.name}</strong><span>${p.blurb}</span><em>${p.vice}</em>
          </button>`,
      )
      .join("");
    const mods: Mods = modsFor(this.box, this.box.equipped);
    this.overlay.innerHTML = `
      <div class="panel setup">
        <button class="back" data-back>← corridor</button>
        <h2>Geometry box</h2>
        <div class="pens">${pens}</div>
        <h3>Jugaad</h3>
        <div class="mods">
          <label>Tape <input id="tape" type="range" min="0" max="3" step="1" value="${mods.tape}"></label>
          <label><input id="cap" type="checkbox" ${mods.doubleCap ? "checked" : ""}> Double cap</label>
          <label><input id="coin" type="checkbox" ${mods.coin ? "checked" : ""}> Coin in barrel</label>
          <label><input id="rubber" type="checkbox" ${mods.rubber ? "checked" : ""}> Rubber band</label>
        </div>
        <h3>House rules</h3>
        <div class="mods">
          <label><input id="centre" type="checkbox" ${this.rules.centreOut ? "checked" : ""}> Centre-out</label>
          <label><input id="capflick" type="checkbox" ${this.rules.openingCap ? "checked" : ""}> Opening flick capped</label>
          <label><input id="firstko" type="checkbox" ${this.rules.firstTurnKoBan ? "checked" : ""}> No first-turn KO</label>
          <label><input id="nometal" type="checkbox" ${this.rules.noMetal ? "checked" : ""}> No metal</label>
          <label><input id="original" type="checkbox" ${this.rules.originalOnly ? "checked" : ""}> Original pens only</label>
          <label><input id="keeps" type="checkbox" ${this.rules.winnerKeeps ? "checked" : ""}> Winner keeps the pen</label>
          <label><input id="motion" type="checkbox" ${this.box.reducedMotion ? "checked" : ""}> Reduced KO motion</label>
        </div>
        ${mode === "bot" ? `<h3>Opposite bench</h3><select id="bot">${bots}</select>` : ""}
        <button class="go" data-start>Sit down</button>
      </div>`;
    this.overlay.querySelector("[data-back]")!.addEventListener("click", () => this.menu());
    this.overlay.querySelectorAll("[data-pen]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.box.equipped = (btn as HTMLElement).dataset.pen!;
        saveBox(this.box);
        this.setup(mode);
      });
    });
    const start = () => {
      this.readSetup();
      this.begin();
    };
    this.overlay.querySelector("[data-start]")!.addEventListener("click", start);
  }

  private readSetup(): void {
    const $ = (id: string) => this.overlay.querySelector<HTMLInputElement>(`#${id}`);
    const mods: Mods = {
      tape: Number($("tape")?.value ?? 0) as 0 | 1 | 2 | 3,
      doubleCap: Boolean($("cap")?.checked),
      coin: Boolean($("coin")?.checked),
      rubber: Boolean($("rubber")?.checked),
      extraRefill: false,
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
    };
    const bot = this.overlay.querySelector<HTMLSelectElement>("#bot");
    if (bot) this.botId = bot.value;
  }

  private begin(): void {
    const a = this.me();
    let b: Fighter;
    if (this.mode === "pass") {
      b = { spec: penById("stick10"), mods: { ...EMPTY_MODS }, name: "P2", human: true };
    } else if (this.mode === "practice") {
      b = { spec: penById("045"), mods: { ...EMPTY_MODS }, name: "Parked 045", human: false, botId: "practice" };
    } else {
      b = botFighter(BOTS.find((x) => x.id === this.botId) ?? BOTS[0]!);
    }
    this.match = startMatch(a, b, this.rules, this.box.reducedMotion, this.mode !== "practice");
    if (this.mode === "practice") {
      this.match.fighters[1].human = false;
      this.match.fighters[1].botId = undefined;
    }
    this.screen = "play";
    this.contactT = 0.5;
    this.aim = null;
    this.overlay.innerHTML = this.match.inspectFoul !== null
      ? `<div class="panel"><h2>Cheat hai</h2><p>Inspect failed. Sit down with a legal pen.</p><button data-back>Back</button></div>`
      : "";
    this.overlay.querySelector("[data-back]")?.addEventListener("click", () => this.menu());
    this.touch.innerHTML = `
      <button data-aim>Aim</button>
      <button data-charge>Hold charge</button>
      <button data-assist class="${this.assist ? "on" : ""}">Assist</button>
      <button data-ccw>Q</button>
      <button data-cw>E</button>
      <button data-tip>Z tip</button>
      <button data-mid>X mid</button>
      <button data-clip>C clip</button>
      <button data-skip>Skip KO</button>`;
    this.touch.querySelector("[data-aim]")!.addEventListener("click", () => this.enterAim());
    const chargeBtn = this.touch.querySelector("[data-charge]") as HTMLButtonElement;
    chargeBtn.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      this.enterAim();
      this.charging = true;
      if (this.aim && this.aim.power < CHARGE_START) this.aim.power = CHARGE_START;
    });
    chargeBtn.addEventListener("pointerup", () => {
      if (this.charging) {
        this.charging = false;
        this.releaseFlick();
      }
    });
    chargeBtn.addEventListener("pointerleave", () => {
      if (this.charging) {
        this.charging = false;
        this.releaseFlick();
      }
    });
    this.touch.querySelector("[data-assist]")!.addEventListener("click", () => {
      this.assist = !this.assist;
      (this.touch.querySelector("[data-assist]") as HTMLButtonElement).classList.toggle("on", this.assist);
    });
    this.touch.querySelector("[data-cw]")!.addEventListener("click", () => {
      const prec = this.precision();
      this.match && addYaw(this.match, aimStep(prec === "ultra", prec === "coarse"));
    });
    this.touch.querySelector("[data-ccw]")!.addEventListener("click", () => {
      const prec = this.precision();
      this.match && addYaw(this.match, -aimStep(prec === "ultra", prec === "coarse"));
    });
    this.touch.querySelector("[data-tip]")!.addEventListener("click", () => {
      this.contactT = 0.08;
      if (this.aim) this.aim.contactT = this.contactT;
    });
    this.touch.querySelector("[data-mid]")!.addEventListener("click", () => {
      this.contactT = 0.5;
      if (this.aim) this.aim.contactT = this.contactT;
    });
    this.touch.querySelector("[data-clip]")!.addEventListener("click", () => {
      this.contactT = 0.92;
      if (this.aim) this.aim.contactT = this.contactT;
    });
    this.touch.querySelector("[data-skip]")!.addEventListener("click", () => this.match && trySkipKo(this.match));
    if (new URLSearchParams(location.search).get("demo") === "ko" && this.match) {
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

  private result(): void {
    if (!this.match || this.screen === "result") return;
    this.screen = "result";
    const w = this.match.winner;
    const youWon = w === 0;
    if (this.match.stolen && youWon) winPen(this.box, this.match.stolen.id);
    if (this.match.stolen && !youWon) losePen(this.box, this.match.fighters[0].spec.id);
    const title = this.match.inspectFoul !== null ? "Cheat hai" : youWon ? "Desk hai tera" : "Pen gira";
    this.overlay.innerHTML = `
      <div class="panel">
        <h2>${title}</h2>
        <p>${this.match.scores[0]} – ${this.match.scores[1]}</p>
        <button data-again>Ek aur</button>
        <button data-back>Corridor</button>
      </div>`;
    this.overlay.querySelector("[data-again]")!.addEventListener("click", () => this.begin());
    this.overlay.querySelector("[data-back]")!.addEventListener("click", () => this.menu());
  }
}

