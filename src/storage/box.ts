import { isValidPenId } from "../pens/roster.ts";
import { loadSave, saveState, type SaveV2 } from "./save.ts";

const KNOWN_BOT_IDS = new Set(["golu", "pinky", "bunty", "monitor", "nephew", "aarav"]);

export type BoxSave = SaveV2;

export function loadBox(): BoxSave {
  return loadSave();
}

export function saveBox(box: BoxSave): void {
  saveState(box);
}

export function winPen(box: BoxSave, id: string): BoxSave {
  if (isValidPenId(id) && !box.owned.includes(id)) box.owned.push(id);
  saveState(box);
  return box;
}

export function losePen(box: BoxSave, id: string): BoxSave {
  if (box.owned.length <= 1) return box;
  box.owned = box.owned.filter((x) => x !== id);
  if (box.equipped === id) box.equipped = box.owned[0]!;
  saveState(box);
  return box;
}

export function recordMatchResult(box: BoxSave, won: boolean, botId?: string): BoxSave {
  if (won) {
    box.wins += 1;
    box.streak += 1;
    box.lossStreak = 0;
    if (box.streak > box.bestStreak) box.bestStreak = box.streak;
    if (botId && KNOWN_BOT_IDS.has(botId) && !box.beatenBots.includes(botId)) {
      box.beatenBots.push(botId);
    }
  } else {
    box.losses += 1;
    box.streak = 0;
    box.lossStreak = (box.lossStreak ?? 0) + 1;
  }
  saveState(box);
  return box;
}
