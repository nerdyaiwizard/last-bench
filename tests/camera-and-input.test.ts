import { describe, expect, it } from "vitest";
import { InputController } from "../src/input/controller.ts";
import { TEAK } from "../src/physics/edge.ts";
import { v } from "../src/physics/vec2.ts";
import { penById } from "../src/pens/roster.ts";
import { makeWorld } from "../src/physics/world.ts";
import { layoutCam, pickOrientation, toScreen, toWorld } from "../src/render/camera.ts";

describe("camera portrait, landscape, tabletop & round-trip", () => {
  it("picks portrait on tall viewports and tabletop when enabled", () => {
    expect(pickOrientation(1280, 720, false)).toBe("landscape");
    expect(pickOrientation(390, 844, false)).toBe("portrait");
    expect(pickOrientation(390, 844, true)).toBe("tabletop");
  });

  it("places P0 on the bottom half and P1 on the top half in portrait mode", () => {
    const cam = layoutCam(390, 844, TEAK.w, TEAK.d, 0, null);
    expect(cam.mode).toBe("portrait");
    const p0 = toScreen(cam, v(22, 26), TEAK.w, TEAK.d);
    const p1 = toScreen(cam, v(78, 26), TEAK.w, TEAK.d);
    expect(p0.y).toBeGreaterThan(p1.y + 150);
  });

  it("round-trips toWorld(toScreen(p)) cleanly across landscape, portrait, seat rotation, and KO zoom", () => {
    const cases: Array<[number, number, number, boolean]> = [
      [1280, 720, 0, false],
      [1280, 720, 1, false],
      [390, 844, 0, false],
      [390, 844, 0.45, false],
      [390, 844, 1, false],
      [390, 844, 0, true],
    ];
    for (const [vw, vh, seat, tabletop] of cases) {
      const cam = layoutCam(vw, vh, TEAK.w, TEAK.d, seat, null, 0, tabletop ? "tabletop" : undefined);
      const pt = v(31.25, 14.75);
      const scr = toScreen(cam, pt, TEAK.w, TEAK.d);
      const back = toWorld(cam, scr, TEAK.w, TEAK.d);
      expect(back.x).toBeCloseTo(pt.x, 4);
      expect(back.y).toBeCloseTo(pt.y, 4);
    }
  });
});

describe("InputController pull-anywhere, cancel deadzone, rotate handle, and pointer safety", () => {
  function setup() {
    const w = makeWorld(penById("045"), penById("stick10"));
    const ctrl = new InputController();
    let placed: { x: number; y: number } | null = null;
    let yawed: number | null = null;
    let fired: { aimDeg: number; power: number } | null = null;
    const baseCtx = () => ({
      pen: w.pens[0],
      opponent: w.pens[1],
      contactT: 0.5,
      precision: "fine" as const,
      assist: false,
      touchMode: "pull" as const,
      confirmFire: false,
      onPlace: (pos: { x: number; y: number }) => {
        w.pens[0].pos = pos;
        placed = pos;
      },
      onSetYaw: (deg: number) => {
        yawed = deg;
      },
      onFire: (aimDeg: number, power: number) => {
        fired = { aimDeg, power };
      },
      onEnterAim: () => {},
      onEnterPlace: () => {},
    });
    return { w, ctrl, baseCtx, getPlaced: () => placed, getYawed: () => yawed, getFired: () => fired };
  }

  it("allows pulling anywhere on empty space near left lip to reach 100% power", () => {
    const { w, ctrl, baseCtx, getFired } = setup();
    w.pens[0].pos = v(8, 26);
    const ctx = baseCtx();

    ctrl.pointerDown({ pointerId: 1, button: 0, pointerType: "touch", world: v(65, 35), client: v(500, 400), nowMs: 0 }, ctx);
    ctrl.pointerMove({ pointerId: 1, pointerType: "touch", world: v(39, 35), client: v(320, 400), nowMs: 40 }, ctx);
    expect(ctrl.aim).not.toBeNull();
    expect(ctrl.aim!.power).toBeCloseTo(1, 2);
    expect(ctrl.cancelActive).toBe(false);

    ctrl.pointerUp({ pointerId: 1, pointerType: "touch", world: v(39, 35), client: v(320, 400), nowMs: 60 }, ctx);
    expect(getFired()?.power).toBeCloseTo(1, 2);
    expect(getFired()?.aimDeg).toBeCloseTo(0, 1);
  });

  it("cancels cleanly without firing when dragged back into the cancel deadzone", () => {
    const { ctrl, baseCtx, getFired } = setup();
    const ctx = baseCtx();

    ctrl.pointerDown({ pointerId: 2, button: 0, pointerType: "touch", world: v(55, 26), client: v(400, 300), nowMs: 0 }, ctx);
    ctrl.pointerMove({ pointerId: 2, pointerType: "touch", world: v(40, 26), client: v(280, 300), nowMs: 30 }, ctx);
    expect(ctrl.cancelActive).toBe(false);
    ctrl.pointerMove({ pointerId: 2, pointerType: "touch", world: v(54.2, 26), client: v(394, 300), nowMs: 60 }, ctx);
    expect(ctrl.cancelActive).toBe(true);

    ctrl.pointerUp({ pointerId: 2, pointerType: "touch", world: v(54.2, 26), client: v(394, 300), nowMs: 80 }, ctx);
    expect(getFired()).toBeNull();
    expect(ctrl.activePointerId).toBeNull();
  });

  it("right-click cancels aim and clears activePointerId cleanly (no pointer leak)", () => {
    const { ctrl, baseCtx } = setup();
    const ctx = baseCtx();

    ctrl.pointerDown({ pointerId: 3, button: 0, pointerType: "mouse", world: v(55, 26), client: v(400, 300), nowMs: 0 }, ctx);
    ctrl.pointerMove({ pointerId: 3, pointerType: "mouse", world: v(42, 26), client: v(300, 300), nowMs: 20 }, ctx);
    expect(ctrl.activePointerId).toBe(3);

    ctrl.pointerDown({ pointerId: 4, button: 2, pointerType: "mouse", world: v(42, 26), client: v(300, 300), nowMs: 30 }, ctx);
    expect(ctrl.activePointerId).toBeNull();
    expect(ctrl.aim).toBeNull();
  });

  it("dragging the pen barrel places it smoothly while preserving existing aimDeg", () => {
    const { ctrl, baseCtx, getPlaced } = setup();
    const ctx = baseCtx();
    ctrl.setAim({ aimDeg: 14.5, power: 0.6, contactT: 0.5 });

    ctrl.pointerDown({ pointerId: 5, button: 0, pointerType: "mouse", world: v(16, 26), client: v(160, 300), nowMs: 0 }, ctx);
    ctrl.pointerMove({ pointerId: 5, pointerType: "mouse", world: v(18, 18), client: v(180, 220), nowMs: 20 }, ctx);
    expect(getPlaced()).toEqual(v(24, 18));
    expect(ctrl.aim?.aimDeg).toBe(14.5);
  });

  it("grabbing the rotate handle rotates pen yaw smoothly", () => {
    const { ctrl, baseCtx, getYawed } = setup();
    const ctx = baseCtx();
    ctrl.pointerDown({ pointerId: 6, button: 0, pointerType: "touch", world: v(30.3, 26), client: v(300, 300), nowMs: 0 }, ctx);
    ctrl.pointerMove({ pointerId: 6, pointerType: "touch", world: v(22, 34), client: v(220, 380), nowMs: 20 }, ctx);
    expect(getYawed()).toBeCloseTo(90, 0);
  });

  it("click on empty desk aims toward clicked point without firing immediately", () => {
    const { ctrl, baseCtx, getFired } = setup();
    const ctx = baseCtx();

    ctrl.pointerDown({ pointerId: 7, button: 0, pointerType: "mouse", world: v(22, 46), client: v(220, 480), nowMs: 0 }, ctx);
    ctrl.pointerUp({ pointerId: 7, pointerType: "mouse", world: v(22, 46), client: v(220, 480), nowMs: 40 }, ctx);
    expect(getFired()).toBeNull();
    expect(ctrl.aim).not.toBeNull();
    expect(ctrl.aim!.aimDeg).toBeGreaterThan(75);
    expect(ctrl.aim!.aimDeg).toBeLessThan(105);
  });
});
