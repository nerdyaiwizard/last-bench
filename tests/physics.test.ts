import { describe, expect, it } from "vitest";
import { DEFAULT_RULES } from "../src/match/rules.ts";
import { cappedPower, OPENING_POWER_CAP, parseShot, roundTrip, snapYaw } from "../src/input/command.ts";
import { penById, resolvePenSpec } from "../src/pens/roster.ts";
import { classifyPair, hangingIn, TEAK } from "../src/physics/edge.ts";
import { v } from "../src/physics/vec2.ts";
import { applyShot, atRest, clampToHalf, makeWorld, markOuts, pairOut, stepWorld } from "../src/physics/world.ts";
import { skipKo, startKo, stepKo } from "../src/cinema/ko.ts";

describe("edge-out", () => {
  it("COM inside the desk is in, even if a tip hangs over the lip", () => {
    const com = v(2, 26);
    const tip = v(-4, 26);
    expect(hangingIn(com, tip, TEAK)).toBe(true);
    expect(classifyPair(com, v(80, 26), TEAK)).toBe("none");
  });

  it("COM just past the lip is out", () => {
    expect(classifyPair(v(-0.1, 26), v(50, 26), TEAK)).toBe("a");
    expect(classifyPair(v(50, 26), v(100.2, 26), TEAK)).toBe("b");
  });

  it("both COMs off is a double KO", () => {
    expect(classifyPair(v(-1, 26), v(101, 26), TEAK)).toBe("double");
  });

  it("world marks COM-over-lip as out", () => {
    const w = makeWorld(penById("045"), penById("stick10"));
    w.pens[1].pos = v(TEAK.w + 0.4, 26);
    markOuts(w, DEFAULT_RULES);
    expect(pairOut(w)).toBe("b");
    expect(w.pens[1].fallVz).toBeGreaterThan(0);
  });
});

describe("opening cap and yaw", () => {
  it("caps the first flick when the house rule is on", () => {
    expect(cappedPower(1, true, true)).toBe(OPENING_POWER_CAP);
    expect(cappedPower(1, false, true)).toBe(1);
    expect(cappedPower(1, true, false)).toBe(1);
  });

  it("snaps yaw to 0.25° in fine mode", () => {
    expect(snapYaw(10.12, "fine")).toBe(10);
    expect(snapYaw(10.13, "fine")).toBe(10.25);
    expect(snapYaw(10.4, "coarse")).toBe(10.5);
    expect(snapYaw(10.04, "ultra")).toBe(10);
  });
});

describe("pen mastery levels & archetypes", () => {
  it("resolves Lv.1..Lv.5 monotonically with zero stat bloat", () => {
    const base = penById("045");
    const lv1 = resolvePenSpec(base, 1, "neutral");
    const lv3 = resolvePenSpec(base, 3, "neutral");
    const lv5 = resolvePenSpec(base, 5, "neutral");
    expect(lv5.mass).toBeGreaterThan(lv3.mass);
    expect(lv3.mass).toBeGreaterThan(lv1.mass);
    expect(lv5.friction).toBeLessThan(lv1.friction);
  });

  it("applies Lv.4+ trade-off archetypes only at Lv.4 and above", () => {
    const base = penById("045");
    const locked = resolvePenSpec(base, 3, "striker");
    expect(locked.comOffset).toBe(base.comOffset);
    const striker = resolvePenSpec(base, 4, "striker");
    const anchor = resolvePenSpec(base, 4, "anchor");
    expect(striker.comOffset).toBeLessThan(base.comOffset);
    expect(striker.maxSpeed).toBeGreaterThan(anchor.maxSpeed);
    expect(anchor.mass).toBeGreaterThan(striker.mass);
  });
});

describe("ShotCommand", () => {
  it("round-trips through JSON", () => {
    const cmd = parseShot({
      place: { x: 22, y: 26 },
      yawDeg: 12.25,
      contactT: 0.2,
      aimDeg: 247.25,
      power: 0.6,
    });
    expect(roundTrip(cmd)).toEqual(cmd);
  });
});

describe("place half", () => {
  it("keeps P1 off P2's wood", () => {
    const p = clampToHalf(v(80, 10), 0, TEAK, 4);
    expect(p.x).toBeLessThan(TEAK.w / 2);
  });
});

describe("flick physics", () => {
  it("an off-center flick adds spin", () => {
    const w = makeWorld(penById("045"), penById("stick10"));
    applyShot(
      w.pens[0],
      { place: { x: 22, y: 26 }, yawDeg: 0, contactT: 0.05, aimDeg: 0, power: 0.5 },
      false,
      DEFAULT_RULES,
    );
    expect(Math.abs(w.pens[0].omega)).toBeGreaterThan(0.2);
  });

  it("friction eventually settles a shot", () => {
    const w = makeWorld(penById("gripper"), penById("045"));
    applyShot(
      w.pens[0],
      { place: { x: 22, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 15, power: 0.25 },
      false,
      DEFAULT_RULES,
    );
    for (let i = 0; i < 400; i++) stepWorld(w, 1 / 120, DEFAULT_RULES);
    expect(atRest(w.pens[0])).toBe(true);
  });
});

describe("KO sequencer", () => {
  it("hitstop → slow-mo → lettering, skippable only after lettering", () => {
    const ko = startKo({ kind: "ko", loserId: 1, impact: v(100, 26), reducedMotion: false });
    expect(ko.phase).toBe("hitstop");
    expect(ko.timeScale).toBe(0);
    expect(ko.skippable).toBe(false);
    expect(skipKo(ko).phase).toBe("hitstop");

    let s = ko;
    for (let i = 0; i < 20; i++) s = stepKo(s, 0.02, v(102, 26));
    expect(s.phase).toBe("slowmo");
    expect(s.timeScale).toBe(0.2);

    for (let i = 0; i < 200; i++) s = stepKo(s, 0.05, v(110, 10));
    expect(["lettering", "winner", "done", "floor"]).toContain(s.phase);
    if (s.skippable) expect(skipKo(s).phase).toBe("done");
  });

  it("reduced motion skips slow-mo", () => {
    let s = startKo({ kind: "double", loserId: "both", impact: v(50, 26), reducedMotion: true });
    s = stepKo(s, 0.07, v(50, 26));
    expect(s.phase).not.toBe("slowmo");
    expect(s.lettering).toBe("DOUBLE K.O.");
  });
});
