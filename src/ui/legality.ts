import type { HouseRules } from "../match/rules.ts";
import { penById, visibleCheat, type Mods, type PenSpec } from "../pens/roster.ts";

/** Pre-match legality check for Setup UI so players see rule conflicts before sitting down. */
export function detectSetupLegality(
  rules: HouseRules,
  p1PenId: string,
  p1Mods: Mods,
  p2PenId?: string,
  p2Mods?: Mods,
  p2Label = "P2",
): string | null {
  const p1 = penById(p1PenId);
  if (rules.noMetal && p1.metal) {
    return `${p1.name} breaks the No Metal rule.`;
  }
  if (rules.originalOnly && visibleCheat(p1Mods)) {
    return "Coin in barrel breaks Original Pens Only.";
  }
  if (p2PenId) {
    const p2 = penById(p2PenId);
    if (rules.noMetal && p2.metal) {
      return `${p2Label} (${p2.name}) breaks the No Metal rule.`;
    }
    if (rules.originalOnly && p2Mods && visibleCheat(p2Mods)) {
      return `${p2Label} Coin in barrel breaks Original Pens Only.`;
    }
  }
  return null;
}

/** Honest reward message when winning a match under Winner Keeps the Pen. */
export function resolveBotRewardNotice(stolen: PenSpec, alreadyOwned: boolean): string {
  if (alreadyOwned) {
    return `Trophy won: ${stolen.name} (+150 Mastery XP).`;
  }
  return `${stolen.name} added to your geometry box.`;
}
