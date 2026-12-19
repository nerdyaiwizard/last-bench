import { describe, expect, it } from "vitest";
import { BOTS, botFighter, botShot, nextRival } from "../src/bots/bots.ts";
import { cleanName, esc } from "../src/ui/escape.ts";
import { recordMatchResult } from "../src/storage/box.ts";
import { startKo, stepKo } from "../src/cinema/ko.ts";
import { OPENING_POWER_CAP } from "../src/input/command.ts";
import {
  addYaw,
  canAct,
  fire,
  inspectFoulDetails,
  nudgePlace,
  setPlace,
  startMatch,
  stepMatch,
  trySkipKo,
} from "../src/match/match.ts";
import { DEFAULT_RULES, matchOver, neededWins } from "../src/match/rules.ts";
import { EMPTY_MODS, penById, ROSTER } from "../src/pens/roster.ts";
import { TEAK } from "../src/physics/edge.ts";
import { v } from "../src/physics/vec2.ts";
import {
  applyShot,
  FLOOR_Z,
  makeWorld,
  overlapDepth,
  stepWorld,
} from "../src/physics/world.ts";
import { loadBox, losePen, modsFor, saveBox, winPen } from "../src/storage/box.ts";

const p1 = { spec: penById("045"), mods: EMPTY_MODS, name: "P1", human: true };
const p2 = { spec: penById("stick10"), mods: EMPTY_MODS, name: "P2", human: true };

function drainTicks(m: ReturnType<typeof startMatch>, max = 1600): void {
  for (let i = 0; i < max; i++) {
    if (m.phase !== "rolling" && m.phase !== "cinema") break;
    stepMatch(m, 1 / 120);
  }
}

describe("full match flows", () => {
  it("plays a complete best-of-3 match to over with winnerKeeps stealing loser pen", () => {
    const m = startMatch(
      p1,
      botFighter(BOTS.find((b) => b.id === "pinky")!),
      { ...DEFAULT_RULES, bestOf: 3, winnerKeeps: true, openingCap: false },
      true,
      false,
    );
    expect(neededWins(3)).toBe(2);
    expect(matchOver(1, 1, 3)).toBeNull();

    // Round 1: P1 knocks Pinky off
    m.world.pens[1].pos = v(96, 26);
    fire(m, { place: { x: 76, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.65 });
    drainTicks(m);
    expect(m.scores).toEqual([1, 0]);
    expect(m.opener).toBe(1);
    expect(m.turn).toBe(1);

    // Round 2: P2 (Pinky) knocks herself off? No, P1 knocks Pinky off after turn passes
    fire(m, { place: { x: 78, y: 26 }, yawDeg: 90, contactT: 0.5, aimDeg: 90, power: 0.12 });
    drainTicks(m);
    expect(m.turn).toBe(0);

    m.world.pens[1].pos = v(96, 26);
    fire(m, { place: { x: 76, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.65 });
    drainTicks(m);
    expect(m.scores).toEqual([2, 0]);
    expect(m.phase).toBe("over");
    expect(m.winner).toBe(0);
    expect(m.stolen?.id).toBe("gel");
  });

  it("plays a best-of-5 match requiring 3 wins", () => {
    expect(neededWins(5)).toBe(3);
    expect(matchOver(2, 2, 5)).toBeNull();
    expect(matchOver(2, 3, 5)).toBe(1);
  });

  it("promotes KO cinema to DOUBLE K.O. if the striker also falls during slow-mo", () => {
    const m = startMatch(p1, p2, { ...DEFAULT_RULES, openingCap: false }, false, true);
    m.world.pens[1].pos = v(98.5, 26);
    m.world.pens[0].pos = v(97, 26);
    m.world.pens[0].vel = v(35, 0);
    m.world.pens[1].vel = v(50, 0);
    m.world.pens[1].out = true;
    m.world.pens[1].fallVz = 40;
    m.phase = "cinema";
    m.ko = startKo({ kind: "ko", loserId: 1, impact: v(98.5, 26), reducedMotion: false });

    // Advance past hitstop into slowmo (timeScale = 0.2) so P1 slides over the lip too
    for (let i = 0; i < 160; i++) {
      if (m.ko?.kind === "double") break;
      stepMatch(m, 1 / 120);
    }
    expect(m.ko?.kind).toBe("double");
    expect(m.ko?.lettering).toBe("DOUBLE K.O.");
    expect(m.ko?.sub).toBe("DOOSRI CHANCE");

    drainTicks(m, 1200);
    expect(m.scores).toEqual([0, 0]);
    expect(m.phase).toBe("place");
  });

  it("trySkipKo refuses skip before lettering and succeeds once skippable", () => {
    const m = startMatch(p1, p2, DEFAULT_RULES, false, true);
    m.world.pens[1].out = true;
    m.phase = "cinema";
    m.ko = startKo({ kind: "ko", loserId: 1, impact: v(100, 26), reducedMotion: false });

    trySkipKo(m);
    expect(m.phase).toBe("cinema");
    expect(m.ko?.phase).toBe("hitstop");

    // Step forward until lettering begins (skippable === true)
    for (let i = 0; i < 300; i++) {
      if (m.ko?.skippable) break;
      stepMatch(m, 1 / 120);
    }
    expect(m.ko?.skippable).toBe(true);
    trySkipKo(m);
    expect(m.phase).toBe("place");
    expect(m.scores).toEqual([1, 0]);
  });

  it("reducedMotion skips slowmo phase in KO cinema", () => {
    let ko = startKo({ kind: "ko", loserId: 1, impact: v(100, 26), reducedMotion: true });
    ko = stepKo(ko, 0.08, v(100, 26));
    expect(ko.phase).toBe("floor");
    expect(ko.shake).toBe(0);
  });

  it("honours centreOut: false (hanging over lip is safe, diagonal off-corner is out)", () => {
    const rules = { ...DEFAULT_RULES, centreOut: false };
    const w = makeWorld(penById("045"), penById("045"), EMPTY_MODS, EMPTY_MODS);
    // COM outside x=0, nib still inside desk => NOT out when centreOut is false
    w.pens[0].pos = v(-1.5, 26);
    w.pens[0].angle = Math.PI;
    // Diagonal pen completely missing corner (0,0)
    w.pens[1].pos = v(-6, -6);
    w.pens[1].angle = Math.PI / 4;
    stepWorld(w, 1 / 120, rules);
    expect(w.pens[0].out).toBe(false);
    expect(w.pens[1].out).toBe(true);
  });

  it("openingCap restricts first flick only and allows full power on shot 2", () => {
    const w = makeWorld(penById("045"), penById("stick10"), EMPTY_MODS, EMPTY_MODS);
    applyShot(
      w.pens[0],
      { place: { x: 22, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 1 },
      true,
      { ...DEFAULT_RULES, openingCap: true },
    );
    const openingVx = w.pens[0].vel.x;
    expect(openingVx).toBeCloseTo(w.pens[0].spec.maxSpeed * OPENING_POWER_CAP, 1);

    applyShot(
      w.pens[0],
      { place: { x: 22, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 1 },
      false,
      { ...DEFAULT_RULES, openingCap: true },
    );
    expect(w.pens[0].vel.x).toBeGreaterThan(openingVx * 2);
  });

  it("enforces noMetal inspection foul with clear reason", () => {
    const metal = { spec: penById("metal"), mods: EMPTY_MODS, name: "You", human: true };
    const foul = inspectFoulDetails({ ...DEFAULT_RULES, noMetal: true }, [metal, p2]);
    expect(foul?.who).toBe(0);
    expect(foul?.reason).toContain("Steel Clone");
    expect(foul?.reason).toContain("No Metal");
  });

  it("blocks placement/aim/yaw/fire mutations while rolling or over", () => {
    const m = startMatch(p1, p2, DEFAULT_RULES, false, true);
    fire(m, { place: { x: 22, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.3 });
    expect(canAct(m)).toBe(false);
    const pos = { ...m.world.pens[0].pos };
    const ang = m.world.pens[0].angle;
    nudgePlace(m, 10, 10);
    setPlace(m, v(40, 40));
    addYaw(m, 45);
    expect(m.world.pens[0].pos).toEqual(pos);
    expect(m.world.pens[0].angle).toBe(ang);
  });

  it("clamps falling pen to FLOOR_Z with bounce", () => {
    const w = makeWorld(penById("045"), penById("stick10"), EMPTY_MODS, EMPTY_MODS);
    w.pens[1].pos = v(TEAK.w + 4, 26);
    w.pens[1].out = true;
    w.pens[1].fallVz = 40;
    for (let i = 0; i < 240; i++) stepWorld(w, 1 / 120, DEFAULT_RULES);
    expect(w.pens[1].fallZ).toBeLessThanOrEqual(FLOOR_Z);
    expect(w.pens[1].fallZ).toBeGreaterThan(0);
  });

  it("fast-spinning Hex Pencil does not tunnel through opponent", () => {
    const w = makeWorld(penById("hex"), penById("045"), EMPTY_MODS, EMPTY_MODS);
    w.pens[0].pos = v(45, 26);
    w.pens[0].angle = 0;
    w.pens[0].omega = 28;
    w.pens[1].pos = v(50, 20);
    w.pens[1].angle = 0;
    let collided = false;
    for (let i = 0; i < 120; i++) {
      const evs = stepWorld(w, 1 / 120, DEFAULT_RULES);
      if (evs.some((e) => e.kind === "clack" || e.kind === "ink")) collided = true;
    }
    expect(collided).toBe(true);
    expect(overlapDepth(w.pens[0], w.pens[1])).toBeLessThan(0.15);
  });
});

describe("bots and roster", () => {
  it("every bot produces finite valid ShotCommands across positions", () => {
    for (const def of BOTS) {
      const w = makeWorld(penById("045"), penById(def.penId), EMPTY_MODS, def.mods);
      for (const distX of [58, 74, 88]) {
        w.pens[1].pos = v(distX, 26);
        const cmd = botShot(def, w.pens[1], w.pens[0], w);
        expect(Number.isFinite(cmd.aimDeg)).toBe(true);
        expect(Number.isFinite(cmd.power)).toBe(true);
        expect(cmd.power).toBeGreaterThan(0);
        expect(cmd.power).toBeLessThanOrEqual(1);
        expect(cmd.contactT).toBeGreaterThanOrEqual(0);
        expect(cmd.contactT).toBeLessThanOrEqual(1);
      }
    }
  });

  it("every ROSTER pen can be instantiated and played without throwing", () => {
    for (const spec of ROSTER) {
      const w = makeWorld(spec, penById("045"), EMPTY_MODS, EMPTY_MODS);
      applyShot(w.pens[0], { place: { x: 22, y: 26 }, yawDeg: 0, contactT: 0.5, aimDeg: 0, power: 0.5 }, false, DEFAULT_RULES);
      stepWorld(w, 1 / 120, DEFAULT_RULES);
      expect(Number.isFinite(w.pens[0].pos.x)).toBe(true);
    }
  });
});

describe("box storage edge cases", () => {
  it("winPen/losePen manage ownership safely and never empty owned list", () => {
    const prevStorage = globalThis.localStorage;
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, val: string) => store.set(k, val),
        removeItem: (k: string) => store.delete(k),
      },
    });
    try {
      const box = loadBox();
      winPen(box, "metal");
      expect(box.owned).toContain("metal");
      winPen(box, "nonexistent");
      expect(box.owned).not.toContain("nonexistent");

      box.equipped = "metal";
      losePen(box, "metal");
      expect(box.owned).not.toContain("metal");
      expect(box.owned).toContain(box.equipped);

      // Remove down to last pen, then confirm losePen refuses to remove the final pen
      while (box.owned.length > 1) {
        losePen(box, box.owned[0]!);
      }
      const last = box.owned[0]!;
      losePen(box, last);
      expect(box.owned).toEqual([last]);
      expect(modsFor(box, "045").tape).toBe(0);
    } finally {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it("saveBox swallows QuotaExceededError without crashing", () => {
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: () => null,
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
      },
    });
    try {
      expect(() => saveBox(loadBox())).not.toThrow();
    } finally {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it("tracks W/L stats, streak, bestStreak, and Bench Ladder progression safely", () => {
    const prevStorage = globalThis.localStorage;
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, val: string) => store.set(k, val),
        removeItem: (k: string) => store.delete(k),
      },
    });
    try {
      const box = loadBox();
      expect(nextRival(box.beatenBots)?.id).toBe("golu");
      recordMatchResult(box, true, "golu");
      recordMatchResult(box, true, "pinky");
      recordMatchResult(box, true, "pinky"); // duplicate ignored
      expect(box.wins).toBe(3);
      expect(box.streak).toBe(3);
      expect(box.bestStreak).toBe(3);
      expect(box.beatenBots).toEqual(["golu", "pinky"]);
      expect(nextRival(box.beatenBots)?.id).toBe("bunty");

      recordMatchResult(box, false, "bunty");
      expect(box.losses).toBe(1);
      expect(box.streak).toBe(0);
      expect(box.bestStreak).toBe(3);

      recordMatchResult(box, true, "bunty");
      recordMatchResult(box, true, "monitor");
      recordMatchResult(box, true, "nephew");
      expect(nextRival(box.beatenBots)).toBeNull();
    } finally {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it("tactical bot placement stays inside legal half and differs by personality", () => {
    const w = makeWorld(penById("045"), penById("gripper"), EMPTY_MODS, EMPTY_MODS);
    w.pens[1].pos = v(82, 42);
    const mon = botShot(BOTS.find((b) => b.id === "monitor")!, w.pens[1], w.pens[0], w);
    expect(mon.place.x).toBeLessThan(82);
    expect(mon.place.x).toBeGreaterThan(TEAK.w / 2);
    expect(mon.place.y).toBeLessThan(42);

    const w2 = makeWorld(penById("045"), penById("metal"), EMPTY_MODS, EMPTY_MODS);
    w2.pens[1].pos = v(78, 26);
    const neph = botShot(BOTS.find((b) => b.id === "nephew")!, w2.pens[1], w2.pens[0], w2);
    expect(neph.place.x).toBeLessThan(78);
    expect(neph.place.x).toBeGreaterThan(TEAK.w / 2);
  });

  it("escapes HTML safely and clamps player display names", () => {
    expect(esc(`<img src=x onerror="alert('1')">`)).toBe(
      "&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;",
    );
    expect(cleanName("   ", "P1")).toBe("P1");
    expect(cleanName("SuperLongPlayerNameHere", "P1")).toHaveLength(16);
  });
});
