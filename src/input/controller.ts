import { angleDiffDeg, clamp, radToDeg, wrapDeg, type Vec2 } from "../physics/vec2.ts";
import { contactPoint, type PenBody } from "../physics/world.ts";
import type { TouchMode } from "../storage/save.ts";
import { snapAim, snapYaw, type AimPrecision } from "./command.ts";
import {
  BEAD_GRAB_R,
  CANCEL_PULL_DIST,
  GRAB_R,
  PULL_ANYWHERE_FULL,
  PULL_FULL,
  pullFromPointer,
  ROTATE_GRAB_R,
  rotateHandlePoint,
  softAim,
  SWIPE_MIN_SPEED,
} from "./feel.ts";
import { defaultAimDeg } from "./keys.ts";

export interface AimState {
  aimDeg: number;
  power: number;
  contactT: number;
}

export type DragKind = "none" | "place" | "rotate" | "pull" | "swipe";

export interface PointerSample {
  pointerId: number;
  button?: number;
  pointerType: string;
  world: Vec2;
  client: Vec2;
  nowMs: number;
}

export interface ControllerContext {
  pen: PenBody;
  opponent: PenBody;
  contactT: number;
  precision: AimPrecision;
  assist: boolean;
  touchMode: TouchMode;
  confirmFire: boolean;
  onPlace: (pos: Vec2) => void;
  onSetYaw: (yawDeg: number) => void;
  onFire: (aimDeg: number, power: number) => void;
  onEnterAim: () => void;
  onEnterPlace: () => void;
}

export type HoverRole = "grab" | "grabbing" | "move" | "rotate" | "crosshair";

/** Pure gesture & aiming state machine for mouse, touch, and pull-anywhere slingshot. */
export class InputController {
  activePointerId: number | null = null;
  dragKind: DragKind = "none";
  aim: AimState | null = null;
  pullLine: { from: Vec2; to: Vec2; floating: boolean } | null = null;
  cancelActive = false;

  private anchorWorld: Vec2 = { x: 0, y: 0 };
  private downClient: Vec2 = { x: 0, y: 0 };
  private movedPx = 0;
  private startedOnBead = false;
  private hasPulledOut = false;
  private draggedPastDeadzone = false;
  private placeOffset: Vec2 = { x: 0, y: 0 };
  private rotateStartPtrDeg = 0;
  private rotateStartYawDeg = 0;
  private swipeSamples: Array<{ world: Vec2; t: number }> = [];

  setAim(next: AimState | null): void {
    this.aim = next ? { ...next } : null;
  }

  cancelAim(): void {
    this.aim = null;
    this.activePointerId = null;
    this.dragKind = "none";
    this.pullLine = null;
    this.cancelActive = false;
    this.hasPulledOut = false;
    this.draggedPastDeadzone = false;
    this.swipeSamples = [];
  }

  resetTransient(): void {
    this.activePointerId = null;
    this.dragKind = "none";
    this.pullLine = null;
    this.cancelActive = false;
    this.hasPulledOut = false;
    this.draggedPastDeadzone = false;
    this.swipeSamples = [];
  }

  hoverCursor(world: Vec2, pen: PenBody, contactT: number): HoverRole {
    if (this.dragKind === "place") return "move";
    if (this.dragKind === "rotate") return "rotate";
    if (this.dragKind === "pull" || this.dragKind === "swipe") return "grabbing";
    const bead = contactPoint(pen, contactT);
    const distBead = Math.hypot(world.x - bead.x, world.y - bead.y);
    const rotPt = rotateHandlePoint(pen);
    const distRot = Math.hypot(world.x - rotPt.x, world.y - rotPt.y);
    if (distRot <= ROTATE_GRAB_R && (distBead > BEAD_GRAB_R || distRot < distBead)) return "rotate";
    if (distBead <= BEAD_GRAB_R) return "grab";
    if (Math.hypot(world.x - pen.pos.x, world.y - pen.pos.y) <= GRAB_R) return "move";
    return "crosshair";
  }

  pointerDown(ev: PointerSample, ctx: ControllerContext): void {
    if (ev.button === 2) {
      this.cancelAim();
      ctx.onEnterPlace();
      return;
    }
    if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === "mouse") return;
    if (this.activePointerId !== null) return;

    const bead = contactPoint(ctx.pen, ctx.contactT);
    const rotPt = rotateHandlePoint(ctx.pen);
    const distBead = Math.hypot(ev.world.x - bead.x, ev.world.y - bead.y);
    const distRot = Math.hypot(ev.world.x - rotPt.x, ev.world.y - rotPt.y);
    const distBody = Math.hypot(ev.world.x - ctx.pen.pos.x, ev.world.y - ctx.pen.pos.y);

    this.activePointerId = ev.pointerId;
    this.downClient = { ...ev.client };
    this.movedPx = 0;
    this.cancelActive = false;
    this.hasPulledOut = false;
    this.draggedPastDeadzone = false;

    if (distRot <= ROTATE_GRAB_R && (distBead > BEAD_GRAB_R || distRot < distBead)) {
      this.dragKind = "rotate";
      this.startedOnBead = false;
      this.rotateStartPtrDeg = radToDeg(Math.atan2(ev.world.y - ctx.pen.pos.y, ev.world.x - ctx.pen.pos.x));
      this.rotateStartYawDeg = radToDeg(ctx.pen.angle);
      return;
    }

    if (distBead <= BEAD_GRAB_R) {
      this.dragKind = "pull";
      this.startedOnBead = true;
      this.anchorWorld = { ...bead };
      this.pullLine = { from: { ...bead }, to: { ...ev.world }, floating: false };
      ctx.onEnterAim();
      return;
    }

    if (distBody <= GRAB_R) {
      this.dragKind = "place";
      this.startedOnBead = false;
      this.placeOffset = { x: ctx.pen.pos.x - ev.world.x, y: ctx.pen.pos.y - ev.world.y };
      this.pullLine = null;
      ctx.onEnterPlace();
      return;
    }

    if (ctx.touchMode === "swipe" && distBody <= 18) {
      this.dragKind = "swipe";
      this.startedOnBead = false;
      this.swipeSamples = [{ world: { ...ev.world }, t: ev.nowMs }];
      ctx.onEnterAim();
      return;
    }

    // Pull-anywhere floating slingshot anchor
    this.dragKind = "pull";
    this.startedOnBead = false;
    this.anchorWorld = { ...ev.world };
    this.pullLine = { from: { ...ev.world }, to: { ...ev.world }, floating: true };
  }

  pointerMove(ev: PointerSample, ctx: ControllerContext): void {
    if (ev.pointerId !== this.activePointerId) return;
    this.movedPx = Math.max(
      this.movedPx,
      Math.hypot(ev.client.x - this.downClient.x, ev.client.y - this.downClient.y),
    );

    if (this.dragKind === "place") {
      ctx.onPlace({
        x: ev.world.x + this.placeOffset.x,
        y: ev.world.y + this.placeOffset.y,
      });
      return;
    }

    if (this.dragKind === "rotate") {
      const curDeg = radToDeg(Math.atan2(ev.world.y - ctx.pen.pos.y, ev.world.x - ctx.pen.pos.x));
      const delta = angleDiffDeg(curDeg, this.rotateStartPtrDeg);
      ctx.onSetYaw(snapYaw(this.rotateStartYawDeg + delta, ctx.precision));
      return;
    }

    if (this.dragKind === "swipe") {
      this.swipeSamples.push({ world: { ...ev.world }, t: ev.nowMs });
      if (this.swipeSamples.length > 8) this.swipeSamples.shift();
      return;
    }

    if (this.dragKind !== "pull") return;

    const back = { x: this.anchorWorld.x - ev.world.x, y: this.anchorWorld.y - ev.world.y };
    const dist = Math.hypot(back.x, back.y);
    const floating = !this.startedOnBead;
    this.pullLine = { from: { ...this.anchorWorld }, to: { ...ev.world }, floating };

    if (dist >= CANCEL_PULL_DIST * 1.4) {
      this.hasPulledOut = true;
    }

    if (dist < CANCEL_PULL_DIST) {
      this.cancelActive = this.hasPulledOut || this.startedOnBead;
      if (this.cancelActive && this.aim) {
        this.aim = { ...this.aim, power: 0 };
      }
      return;
    }

    this.draggedPastDeadzone = true;
    this.cancelActive = false;
    ctx.onEnterAim();
    const toward = defaultAimDeg(ctx.pen, ctx.opponent, ctx.contactT, "fine");
    const raw = snapAim(wrapDeg(radToDeg(Math.atan2(back.y, back.x))), ctx.precision);
    const aimDeg = softAim(raw, toward, ctx.assist && ctx.precision !== "ultra");
    const fullCm = floating ? PULL_ANYWHERE_FULL : PULL_FULL;
    const power = pullFromPointer(dist, fullCm);
    this.aim = { aimDeg, power, contactT: ctx.contactT };
  }

  pointerUp(ev: PointerSample, ctx: ControllerContext): void {
    if (ev.pointerId !== this.activePointerId) return;
    const kind = this.dragKind;
    const wasCancel = this.cancelActive;
    const moved = this.movedPx;
    const onBead = this.startedOnBead;
    const pulled = this.draggedPastDeadzone;
    const samples = [...this.swipeSamples];

    this.resetTransient();

    if (kind === "swipe") {
      if (samples.length >= 2) {
        const first = samples[0]!;
        const last = samples[samples.length - 1]!;
        const dt = Math.max(0.012, (last.t - first.t) / 1000);
        const dx = last.world.x - first.world.x;
        const dy = last.world.y - first.world.y;
        const speed = Math.hypot(dx, dy) / dt;
        if (speed >= SWIPE_MIN_SPEED) {
          const aimDeg = snapAim(wrapDeg(radToDeg(Math.atan2(dy, dx))), ctx.precision);
          const power = clamp((speed - SWIPE_MIN_SPEED) / 130, 0.14, 1);
          ctx.onFire(aimDeg, power);
          return;
        }
      }
      return;
    }

    if (kind !== "pull") return;

    // Click empty desk (< 8px drag) aims toward clicked point cleanly without firing
    if (moved < 8 && !onBead) {
      const bead = contactPoint(ctx.pen, ctx.contactT);
      const fwd = { x: ev.world.x - bead.x, y: ev.world.y - bead.y };
      const toward = defaultAimDeg(ctx.pen, ctx.opponent, ctx.contactT, "fine");
      const raw = snapAim(wrapDeg(radToDeg(Math.atan2(fwd.y, fwd.x))), ctx.precision);
      ctx.onEnterAim();
      this.aim = {
        aimDeg: softAim(raw, toward, ctx.assist && ctx.precision !== "ultra"),
        power: Math.max(this.aim?.power ?? 0, 0.35),
        contactT: ctx.contactT,
      };
      return;
    }

    if (wasCancel || !pulled || !this.aim || this.aim.power < 0.04) {
      if (ctx.confirmFire && !wasCancel && this.aim && this.aim.power >= 0.04) {
        ctx.onEnterAim();
        return;
      }
      this.cancelAim();
      ctx.onEnterPlace();
      return;
    }

    if (ctx.confirmFire) {
      ctx.onEnterAim();
      return;
    }

    const shot = { ...this.aim };
    this.aim = null;
    ctx.onFire(shot.aimDeg, shot.power);
  }

  pointerCancel(pointerId: number): void {
    if (pointerId !== this.activePointerId) return;
    this.resetTransient();
  }
}
