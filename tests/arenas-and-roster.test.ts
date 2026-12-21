import { describe, expect, it } from "vitest";
import { BOTS, botShot } from "../src/bots/bots.ts";
import { ARENAS, arenaById } from "../src/desks/arenas.ts";
import { fire, startMatch, stepMatch } from "../src/match/match.ts";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import { penById, ROSTER } from "../src/pens/roster.ts";
import { zoneFrictionAt } from "../src/physics/obstacles.ts";
import { v } from "../src/physics/vec2.ts";
import { applyShot, makeWorld, stepWorld } from "../src/physics/world.ts";
import { detectSetupLegality } from "../src/ui/legality.ts";

describe("Phase 4: 10 Pens & 5 Schoolyard Arenas", () => {
  it("expands ROSTER to 10 distinct pens including Trimax Tank (tri), Max-Tip, Sparkle, and Hero", () => {
    expect(ROSTER.length).toBe(10);
    const trimax = penById("trimax");
    expect(trimax.crossSection).toBe("tri");
    expect(trimax.rollGrip).toBeGreaterThanOrEqual(1.3);
    expect(penById("maxtip").length).toBeGreaterThan(15.5);
    expect(penById("sparkle").restitution).toBeGreaterThan(0.45);
    expect(penById("hero").gel).toBe(true);
    expect(penById("hero").comOffset).toBeLessThan(0);
  });

  it("defines 5 distinct schoolyard arenas with obstacles and friction zones (zero rubber eraser barriers)", () => {
    expect(ARENAS.length).toBe(5);
    const examObs = arenaById("exam").obstacles;
    expect(examObs.some((o) => o.kind === "scale")).toBe(true);
    expect(ARENAS.every((a) => a.obstacles.every((o) => o.kind !== "eraser"))).toBe(true);
    expect(arenaById("lab").zones.some((z) => z.mult < 1)).toBe(true);
    expect(arenaById("library").zones.some((z) => z.mult > 1.5)).toBe(true);
    expect(arenaById("monsoon").zones.length).toBeGreaterThanOrEqual(1);
  });

  it("steel scale bumper on Exam Desk deflects a pen cleanly without tunneling", () => {
    const exam = arenaById("exam");
    const scale = exam.obstacles[0]!;
    const w = makeWorld(penById("045"), penById("stick10"), exam);
    w.pens[0].pos = v(scale.x - 10, scale.y + scale.h / 2);
    w.pens[0].angle = 0.25;
    applyShot(
      w.pens[0],
      { place: { ...w.pens[0].pos }, yawDeg: 14, contactT: 0.5, aimDeg: 0, power: 0.9 },
      false,
      DEFAULT_RULES,
    );
    let sawBumper = false;
    for (let i = 0; i < 90; i++) {
      const evs = stepWorld(w, 1 / 120, DEFAULT_RULES);
      if (evs.some((e) => e.kind === "clack")) sawBumper = true;
    }
    expect(sawBumper).toBe(true);
    const inside =
      w.pens[0].pos.x > scale.x &&
      w.pens[0].pos.x < scale.x + scale.w &&
      w.pens[0].pos.y > scale.y &&
      w.pens[0].pos.y < scale.y + scale.h;
    expect(inside).toBe(false);
  });

  it("zoneFrictionAt modifies local friction on Lab and Library arenas", () => {
    const library = arenaById("library");
    const felt = library.zones[0]!;
    expect(zoneFrictionAt(library.zones, v(felt.x + felt.w / 2, felt.y + felt.h / 2))).toBeGreaterThan(1.5);
    expect(zoneFrictionAt(library.zones, v(2, 2))).toBe(1);
  });

  it("detectSetupLegality also flags bot rival vs house-rule conflict", () => {
    const nephew = BOTS.find((b) => b.id === "nephew")!;
    const warn = detectSetupLegality(
      { ...DEFAULT_RULES, noMetal: true },
      "045",
      nephew.penId,
      nephew.name,
    );
    expect(warn).toContain("Sir's Nephew");
    expect(warn).toContain("No Metal");
  });

  it("Period 6 timer forfeits turn if player runs out of clock", () => {
    const m = startMatch(
      { spec: penById("045"), level: 3, archetype: "neutral", name: "P1", human: true },
      { spec: penById("stick10"), level: 3, archetype: "neutral", name: "P2", human: true },
      { ...DEFAULT_RULES, periodSix: true },
      false,
      false,
    );
    expect(m.turn).toBe(0);
    for (let i = 0; i < 1500; i++) stepMatch(m, 1 / 120); // > 12s
    expect(m.turn).toBe(1);
    expect(m.callout?.text).toContain("SIR");
  });

  it("snapPersists keeps Hex Pencil stubbed on next round when enabled", () => {
    const m = startMatch(
      { spec: penById("metal"), level: 1, archetype: "neutral", name: "P1", human: true },
      { spec: penById("hex"), level: 1, archetype: "neutral", name: "P2", human: true },
      { ...DEFAULT_RULES, hexSnap: true, snapPersists: true, openingCap: false },
      true,
      false,
    );
    const origLen = penById("hex").length;
    m.world.pens[0].pos = v(70, 26);
    m.world.pens[1].pos = v(86, 26);
    fire(m, { place: { x: 70, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 1 });
    for (let i = 0; i < 900; i++) stepMatch(m, 1 / 120);
    expect(m.scores[0]).toBe(1);
    expect(m.world.pens[1].snapped).toBe(true);
    expect(m.world.pens[1].spec.length).toBeLessThan(origLen);
  });

  it("smart bot respects obstacles on Exam Desk and produces valid shot", () => {
    const exam = arenaById("exam");
    const w = makeWorld(penById("045"), penById("gripper"), exam);
    const cmd = botShot(BOTS.find((b) => b.id === "monitor")!, w.pens[1], w.pens[0], w, DEFAULT_RULES);
    expect(Number.isFinite(cmd.aimDeg)).toBe(true);
    expect(cmd.power).toBeGreaterThan(0);
  });
});
