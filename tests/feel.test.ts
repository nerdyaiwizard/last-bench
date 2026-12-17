import { describe, expect, it } from "vitest";
import { powerFromPull, softAim, pullFromPointer, PULL_FULL } from "../src/input/feel.ts";

describe("control feel", () => {
  it("gives more room in mid power than a linear pull", () => {
    expect(powerFromPull(0.5)).toBeGreaterThan(0.5);
    expect(powerFromPull(0)).toBe(0);
    expect(powerFromPull(1)).toBe(1);
  });

  it("maps full pull distance to full power", () => {
    expect(pullFromPointer(PULL_FULL)).toBeCloseTo(1, 5);
    expect(pullFromPointer(PULL_FULL / 2)).toBeGreaterThan(0.5);
  });

  it("soft-aims toward the target inside the cone", () => {
    const nudged = softAim(0, 6, true);
    expect(nudged).toBeGreaterThan(0);
    expect(nudged).toBeLessThan(6);
    expect(softAim(0, 6, false)).toBe(0);
  });
});
