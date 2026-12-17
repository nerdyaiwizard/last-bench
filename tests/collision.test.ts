import { describe, expect, it } from "vitest";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import { closestSegSeg, segmentsCross } from "../src/physics/capsule.ts";
import { EMPTY_MODS, penById } from "../src/pens/roster.ts";
import { v } from "../src/physics/vec2.ts";
import { applyShot, makeWorld, overlapDepth, stepWorld } from "../src/physics/world.ts";

describe("capsule closest points", () => {
  it("detects crossing segments", () => {
    expect(segmentsCross(v(-2, 0), v(2, 0), v(0, -2), v(0, 2))).toBe(true);
    const hit = closestSegSeg(v(-2, 0), v(2, 0), v(0, -2), v(0, 2));
    expect(hit.crossed).toBe(true);
    expect(hit.dist).toBe(0);
  });

  it("reports a gap between parallel pens", () => {
    const hit = closestSegSeg(v(0, 0), v(10, 0), v(0, 3), v(10, 3));
    expect(hit.crossed).toBe(false);
    expect(hit.dist).toBeCloseTo(3, 5);
  });
});

describe("no pass-through", () => {
  it("uncrosses two pens stacked in an X", () => {
    const w = makeWorld(penById("045"), penById("stick10"), EMPTY_MODS, EMPTY_MODS);
    w.pens[0].pos = v(50, 26);
    w.pens[0].angle = 0;
    w.pens[1].pos = v(50, 26);
    w.pens[1].angle = Math.PI / 2;
    expect(overlapDepth(w.pens[0], w.pens[1])).toBeGreaterThan(0.5);
    for (let i = 0; i < 8; i++) stepWorld(w, 1 / 120, DEFAULT_RULES);
    expect(overlapDepth(w.pens[0], w.pens[1])).toBeLessThan(0.08);
  });

  it("a full-power head-on flick hits instead of ghosting through", () => {
    const w = makeWorld(penById("045"), penById("stick10"), EMPTY_MODS, EMPTY_MODS);
    w.pens[0].pos = v(28, 26);
    w.pens[0].angle = 0;
    w.pens[1].pos = v(52, 26);
    w.pens[1].angle = Math.PI;
    applyShot(
      w.pens[0],
      { place: { x: 28, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 1 },
      false,
      DEFAULT_RULES,
    );
    for (let i = 0; i < 240; i++) stepWorld(w, 1 / 120, DEFAULT_RULES);
    expect(overlapDepth(w.pens[0], w.pens[1])).toBeLessThan(0.08);
    const bMoved = w.pens[1].pos.x > 52.4 || Math.abs(w.pens[1].vel.x) > 2;
    expect(bMoved).toBe(true);
  });
});
