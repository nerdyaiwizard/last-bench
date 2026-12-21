import { describe, expect, it } from "vitest";
import { botFighter, BOTS } from "../src/bots/bots.ts";
import { startMatch, fire, stepMatch } from "../src/match/match.ts";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import { penById } from "../src/pens/roster.ts";

const you = {
  spec: penById("045"),
  level: 3 as const,
  archetype: "neutral" as const,
  name: "You",
  human: true,
};

describe("match", () => {
  it("inspects metal pen when noMetal is on", () => {
    const m = startMatch(
      you,
      {
        spec: penById("metal"),
        level: 3,
        archetype: "neutral",
        name: "Sir's Nephew",
        human: false,
      },
      { ...DEFAULT_RULES, noMetal: true },
    );
    expect(m.inspectFoul).toBe(1);
    expect(m.foulReason).toContain("No Metal");
    expect(m.phase).toBe("over");
  });

  it("a miss hands the turn after settle", () => {
    const m = startMatch(you, botFighter(BOTS[0]!), DEFAULT_RULES, false, false);
    fire(m, {
      place: { x: 22, y: 26 },
      yawDeg: 90,
      contactT: 0.5,
      aimDeg: 90,
      power: 0.2,
    });
    expect(m.phase).toBe("rolling");
    for (let i = 0; i < 800; i++) stepMatch(m, 1 / 120);
    expect(m.phase).toBe("place");
    expect(m.turn).toBe(1);
  });

  it("a finishing out with cinema off deterministically scores a point", () => {
    const m = startMatch(you, botFighter(BOTS[0]!), DEFAULT_RULES, false, false);
    m.openingFlick = false;
    m.world.pens[1].pos.x = 96;
    m.world.pens[1].pos.y = 26;
    fire(m, {
      place: { x: 76, y: 26 },
      yawDeg: 0,
      contactT: 0.5,
      aimDeg: 0,
      power: 0.65,
    });
    for (let i = 0; i < 900; i++) stepMatch(m, 1 / 120);
    expect(m.scores[0]).toBe(1);
    expect(m.scores[1]).toBe(0);
    expect(m.phase).toBe("place");
  });

  it("practice mode increments practiceOuts without ending match or stealing pens", () => {
    const m = startMatch(
      you,
      { spec: penById("045"), level: 3, archetype: "neutral", name: "Parked 045", human: false },
      { ...DEFAULT_RULES, winnerKeeps: true, bestOf: 3 },
      false,
      false,
      true,
    );
    m.openingFlick = false;
    m.world.pens[1].pos.x = 96;
    m.world.pens[1].pos.y = 26;
    fire(m, {
      place: { x: 76, y: 26 },
      yawDeg: 0,
      contactT: 0.5,
      aimDeg: 0,
      power: 0.65,
    });
    for (let i = 0; i < 900; i++) stepMatch(m, 1 / 120);
    expect(m.practiceOuts).toBe(1);
    expect(m.stolen).toBeNull();
    expect(m.phase).toBe("place");
    expect(m.turn).toBe(0);
  });

  it("firstTurnKoBan rescues out pens and separates them", () => {
    const m = startMatch(
      you,
      botFighter(BOTS[0]!),
      { ...DEFAULT_RULES, firstTurnKoBan: true, openingCap: false },
      false,
      false,
    );
    m.world.pens[1].pos = { x: 96, y: 26 };
    fire(m, {
      place: { x: 76, y: 26 },
      yawDeg: 0,
      contactT: 0.5,
      aimDeg: 0,
      power: 0.65,
    });
    for (let i = 0; i < 900; i++) stepMatch(m, 1 / 120);
    expect(m.scores).toEqual([0, 0]);
    expect(m.world.pens[1].out).toBe(false);
    expect(m.phase).toBe("place");
  });
});
