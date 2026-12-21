import type { ArenaId } from "../desks/arenas.ts";
import type { ShotCommand } from "../input/command.ts";
import type { HouseRules } from "../match/rules.ts";
import {
  COMMON_GROUND_LEVEL,
  resolveArchetypeForLevel,
  type PenArchetypeId,
  type PenLevel,
  type PenLoadout,
} from "../pens/roster.ts";
import type { StepEvent } from "../physics/world.ts";

export type QueueType = "ladder" | "common";

export type MatchmakingBracket = "1-2" | "3" | "4-5" | "open";

export type { PenLoadout };
export type PlayerLoadout = PenLoadout;

export interface MatchSnapshotPen {
  pos: { x: number; y: number };
  angle: number;
  length: number;
  out: boolean;
  snapped: boolean;
  hairlineCracked: boolean;
}

export interface MatchSnapshot {
  arenaId: ArenaId;
  scores: [number, number];
  turn: 0 | 1;
  openingFlick: boolean;
  pens: [MatchSnapshotPen, MatchSnapshotPen];
}

export interface OpponentSummary {
  displayName: string;
  loadout: PlayerLoadout;
  mmr: number;
  /** Explicit guardrail: server-side bots must never be disguised as human opponents. */
  isBot?: boolean;
}

export type ClientMsg =
  | { type: "JOIN_QUEUE"; queue: QueueType; loadout: PlayerLoadout; preferredArenaId?: ArenaId }
  | { type: "LEAVE_QUEUE" }
  | { type: "READY"; matchId: string }
  | { type: "SUBMIT_SHOT"; matchId: string; turnSeq: number; cmd: ShotCommand }
  | { type: "FORFEIT"; matchId: string };

export type ServerMsg =
  | { type: "QUEUED"; queue: QueueType; bracket: MatchmakingBracket; waitSec: number }
  | {
      type: "MATCH_FOUND";
      matchId: string;
      arenaId: ArenaId;
      rules: HouseRules;
      queue: QueueType;
      seed: number;
      seat: 0 | 1;
      opponent: OpponentSummary;
      bracket: MatchmakingBracket;
    }
  | { type: "TURN_STATE"; matchId: string; turnSeq: number; turn: 0 | 1; timerSec: number | null }
  | {
      type: "SHOT_RESOLVED";
      matchId: string;
      turnSeq: number;
      cmd: ShotCommand;
      events: StepEvent[];
      snapshot: MatchSnapshot;
      activeMsDelta: number;
    }
  | {
      type: "MATCH_OVER";
      matchId: string;
      winner: 0 | 1;
      mmrDelta: number;
      activeMsAwarded: number;
      reason: "ko" | "forfeit" | "foul";
    };

export function bracketForLevel(level: PenLevel): MatchmakingBracket {
  if (level <= 2) return "1-2";
  if (level === 3) return "3";
  return "4-5";
}

export function bracketLabel(queue: QueueType, level: PenLevel): string {
  if (queue === "common") return "Lv.3 Neutral · Equal Cap";
  return `Bracket Lv.${bracketForLevel(level)}`;
}

/**
 * Bracket widening policy for Ladder matchmaking:
 * - 0..14s wait: exact bracket match only
 * - 15..29s wait: adjacent bracket allowed (1-2 <-> 3, 3 <-> 4-5)
 * - 30s+ wait: open bracket so queues never deadlock
 */
export function bracketsCompatible(
  a: MatchmakingBracket,
  b: MatchmakingBracket,
  waitSec: number,
): boolean {
  if (a === "open" || b === "open" || a === b) return true;
  if (waitSec >= 30) return true;
  if (waitSec >= 15) {
    return a === "3" || b === "3";
  }
  return false;
}

/**
 * Queue invariants enforced identically on client previews and Milestone 2 server rooms.
 * Seasonal Colosseum Rating soft-reset semantics (0.5× multiplier on rating above 1000 🏆)
 * are modeled in `src/modes/benchRoad.ts` (`COLOSSEUM_SOFT_RESET_FACTOR`).
 */
export function normalizeLoadoutForQueue(
  queue: QueueType,
  loadout: PlayerLoadout,
): PlayerLoadout {
  if (queue === "common") {
    return { penId: loadout.penId, level: COMMON_GROUND_LEVEL, archetype: "neutral" };
  }
  const safeArch: PenArchetypeId = resolveArchetypeForLevel(loadout.archetype, loadout.level);
  return { penId: loadout.penId, level: loadout.level, archetype: safeArch };
}
