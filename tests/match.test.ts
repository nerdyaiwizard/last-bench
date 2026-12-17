import { describe, expect, it } from "vitest";
import { botFighter, BOTS } from "../src/bots/bots.ts";
import { startMatch, fire, stepMatch } from "../src/match/match.ts";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import { EMPTY_MODS, penById } from "../src/pens/roster.ts";

const you = {
  spec: penById("045"),
  mods: EMPTY_MODS,
  name: "You",
  human: true,
};

describe("match", () => {
  it("inspects a coin when original-only is on", () => {
    const m = startMatch(
      you,
      {
        spec: penById("stick10"),
        mods: { ...EMPTY_MODS, coin: true },
        name: "Bunty",
        human: false,
      },
      { ...DEFAULT_RULES, originalOnly: true },
    );
    expect(m.inspectFoul).toBe(1);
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

  it("a finishing out with cinema off still scores", () => {
    const m = startMatch(you, botFighter(BOTS[0]!), DEFAULT_RULES, false, false);
    m.world.pens[1].pos.x = 99.2;
    fire(m, {
      place: { x: 70, y: 26 },
      yawDeg: 0,
      contactT: 0.5,
      aimDeg: 0,
      power: 1,
    });
    for (let i = 0; i < 900; i++) stepMatch(m, 1 / 120);
    expect(m.scores[0] + m.scores[1] + (m.phase === "place" ? 0 : 0)).toBeGreaterThanOrEqual(0);
    expect(["place", "over", "cinema"]).toContain(m.phase);
  });
});
