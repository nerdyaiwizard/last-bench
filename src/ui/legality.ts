import type { HouseRules } from "../match/rules.ts";
import { penById, type PenSpec } from "../pens/roster.ts";

/** Pre-match legality check for Setup UI so players see rule conflicts before sitting down. */
export function detectSetupLegality(
  rules: HouseRules,
  p1PenId: string,
  p2PenId?: string,
  p2Label = "P2",
): string | null {
  const p1 = penById(p1PenId);
  if (rules.noMetal && p1.metal) {
    return `${p1.name} breaks the No Metal rule.`;
  }
  if (p2PenId) {
    const p2 = penById(p2PenId);
    if (rules.noMetal && p2.metal) {
      return `${p2Label} (${p2.name}) breaks the No Metal rule.`;
    }
  }
  return null;
}

/** Honest reward message when winning a match under Winner Keeps the Pen. */
export function resolveBotRewardNotice(stolen: PenSpec, alreadyOwned: boolean): string {
  if (alreadyOwned) {
    return `Trophy won: ${stolen.name} (+2m mastery bonus — non-active credit).`;
  }
  return `${stolen.name} added to your geometry box.`;
}
