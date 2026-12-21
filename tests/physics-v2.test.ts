import { describe, expect, it } from "vitest";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import { penById } from "../src/pens/roster.ts";
import { capsuleManifold } from "../src/physics/capsule.ts";
import { computeOverhang, TEAK } from "../src/physics/edge.ts";
import { simulatePreview } from "../src/physics/preview.ts";
import { ReplayBuffer } from "../src/physics/replay.ts";
import { v } from "../src/physics/vec2.ts";
import { applyShot, endpoints, makeWorld, stepWorld } from "../src/physics/world.ts";

function kineticEnergy(p: ReturnType<typeof makeWorld>["pens"][0]): number {
  const I = (p.spec.mass * p.spec.length * p.spec.length) / 12 + p.spec.mass * p.spec.comOffset * p.spec.comOffset;
  const v2 = p.vel.x * p.vel.x + p.vel.y * p.vel.y;
  return 0.5 * p.spec.mass * v2 + 0.5 * I * p.omega * p.omega;
}

describe("Phase 1 physics upgrades", () => {
  it("conserves energy across center and tip shots (no free kinetic energy on tip flicks)", () => {
    const wCenter = makeWorld(penById("045"), penById("stick10"));
    applyShot(
      wCenter.pens[0],
      { place: { x: 22, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 90, power: 0.8 },
      false,
      DEFAULT_RULES,
    );
    const eCenter = kineticEnergy(wCenter.pens[0]);

    const wTip = makeWorld(penById("045"), penById("stick10"));
    applyShot(
      wTip.pens[0],
      { place: { x: 22, y: 26 }, yawDeg: 0, contactT: 0.08, aimDeg: 90, power: 0.8 },
      false,
      DEFAULT_RULES,
    );
    const eTip = kineticEnergy(wTip.pens[0]);

    expect(eTip).toBeCloseTo(eCenter, 4);
    expect(Math.hypot(wTip.pens[0].vel.x, wTip.pens[0].vel.y)).toBeLessThan(
      Math.hypot(wCenter.pens[0].vel.x, wCenter.pens[0].vel.y),
    );
    expect(Math.abs(wTip.pens[0].omega)).toBeGreaterThan(2);
  });

  it("anisotropic friction brakes Hex Pencil sideways faster than round Stick 10", () => {
    const w = makeWorld(penById("hex"), penById("stick10"));
    w.pens[0].angle = 0;
    w.pens[0].vel = v(0, 60);
    w.pens[1].angle = 0;
    w.pens[1].vel = v(0, 60);
    for (let i = 0; i < 30; i++) stepWorld(w, 1 / 120, DEFAULT_RULES);
    expect(w.pens[0].vel.y).toBeLessThan(w.pens[1].vel.y * 0.7);
  });

  it("round 045 rolls crisply sideways with real cylindrical low roll resistance and sharp hard-shell clack", () => {
    const roundPen = penById("045");
    expect(roundPen.rollGrip).toBeLessThanOrEqual(0.5);
    expect(penById("metal").restitution).toBeGreaterThanOrEqual(0.45);
    expect(penById("gripper").restitution).toBeLessThan(penById("045").restitution);
  });

  it("deep overhang (>44%) gently pulls teetering pen toward the lip when moving toward the edge", () => {
    const w = makeWorld(penById("045"), penById("stick10"));
    w.pens[1].pos = v(TEAK.w - 0.8, 26);
    w.pens[1].angle = 0;
    w.pens[1].vel = v(4, 0);
    for (let i = 0; i < 40; i++) stepWorld(w, 1 / 120, DEFAULT_RULES);
    expect(w.pens[1].pos.x).toBeGreaterThan(TEAK.w - 0.8);
  });

  it("capsuleManifold returns 2 contact points for nearly parallel overlapping barrels", () => {
    const m = capsuleManifold(v(10, 10), v(24, 10), 0.5, v(12, 10.7), v(26, 10.7), 0.5);
    expect(m).not.toBeNull();
    expect(m!.contacts.length).toBe(2);
  });

  it("computeOverhang detects lip overhang before COM crosses the desk edge", () => {
    const w = makeWorld(penById("045"), penById("stick10"));
    w.pens[1].pos = v(TEAK.w - 2.0, 26);
    w.pens[1].angle = Math.PI;
    const { nib, clip } = endpoints(w.pens[1]);
    const ov = computeOverhang(nib, clip, w.pens[1].pos, TEAK);
    expect(ov.ratio).toBeGreaterThan(0.25);
    expect(ov.ratio).toBeLessThan(1);
    expect(ov.tipOut).toBe(true);
    expect(ov.edgeNormal.x).toBeGreaterThan(0.5);
  });

  it("caps ink stains at 48 entries", () => {
    const w = makeWorld(penById("gel"), penById("metal"));
    for (let i = 0; i < 65; i++) {
      w.pens[0].pos = v(40, 26);
      w.pens[0].vel = v(180, 0);
      w.pens[1].pos = v(42, 26);
      w.pens[1].vel = v(0, 0);
      stepWorld(w, 1 / 120, DEFAULT_RULES);
    }
    expect(w.stains.length).toBeLessThanOrEqual(48);
  });
});

describe("honest ghost preview & replay ring buffer", () => {
  it("simulatePreview predicts real stepWorld impact without mutating live world", () => {
    const w = makeWorld(penById("045"), penById("stick10"));
    const snapPos0 = { ...w.pens[0].pos };
    const snapPos1 = { ...w.pens[1].pos };
    const cmd = { place: { x: 40, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.85 };

    const preview = simulatePreview(w, cmd, false, DEFAULT_RULES);
    expect(w.pens[0].pos).toEqual(snapPos0);
    expect(w.pens[1].pos).toEqual(snapPos1);
    expect(preview.hitAt).not.toBeNull();
    expect(preview.attackerPath.length).toBeGreaterThan(2);
    expect(preview.opponentPath.length).toBeGreaterThan(1);

    applyShot(w.pens[0], cmd, false, DEFAULT_RULES);
    for (let i = 0; i < 90; i++) stepWorld(w, 1 / 120, DEFAULT_RULES);
    expect(w.pens[1].pos.x).toBeGreaterThan(79);
  });

  it("ReplayBuffer keeps at most capacity frames in chronological order", () => {
    const w = makeWorld(penById("045"), penById("stick10"));
    const buf = new ReplayBuffer(10);
    for (let i = 0; i < 15; i++) {
      w.pens[0].pos.x = 20 + i;
      buf.push(w, i * 0.016);
    }
    const frames = buf.frames();
    expect(frames.length).toBe(10);
    expect(frames[0]!.pens[0].pos.x).toBe(25);
    expect(frames[9]!.pens[0].pos.x).toBe(34);
  });
});
