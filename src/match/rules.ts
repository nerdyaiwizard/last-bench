export interface HouseRules {
  centreOut: boolean;
  openingCap: boolean;
  firstTurnKoBan: boolean;
  noMetal: boolean;
  originalOnly: boolean;
  winnerKeeps: boolean;
  hexSnap: boolean;
  snapPersists?: boolean;
  periodSix?: boolean;
  bestOf: 3 | 5;
}

export const DEFAULT_RULES: HouseRules = {
  centreOut: true,
  openingCap: true,
  firstTurnKoBan: false,
  noMetal: false,
  originalOnly: false,
  winnerKeeps: false,
  hexSnap: true,
  snapPersists: false,
  periodSix: false,
  bestOf: 3,
};

export function neededWins(bestOf: 3 | 5): number {
  return Math.ceil(bestOf / 2);
}

export function matchOver(a: number, b: number, bestOf: 3 | 5): 0 | 1 | null {
  const n = neededWins(bestOf);
  if (a >= n) return 0;
  if (b >= n) return 1;
  return null;
}
