import { TEAK, type Desk } from "../physics/edge.ts";

export type ArenaId = "teak" | "exam" | "lab" | "library" | "monsoon";

export interface DeskObstacle {
  kind: "scale" | "eraser";
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  restitution: number;
}

export interface DeskZone {
  kind: "slick" | "chalk" | "felt";
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  mult: number;
}

export interface ArenaPalette {
  top: string;
  mid: string;
  bot: string;
  border: string;
  grain: string;
}

export interface DeskArena extends Desk {
  id: ArenaId;
  name: string;
  blurb: string;
  baseFriction: number;
  palette: ArenaPalette;
  obstacles: DeskObstacle[];
  zones: DeskZone[];
}

export const ARENAS: DeskArena[] = [
  {
    id: "teak",
    name: "Classic Teak",
    blurb: "Pure 8-B last bench. No obstacles, honest wood.",
    w: TEAK.w,
    d: TEAK.d,
    baseFriction: 1,
    palette: {
      top: "#cc964e",
      mid: "#a56a32",
      bot: "#74441a",
      border: "#46260d",
      grain: "rgba(65,26,6,0.16)",
    },
    obstacles: [],
    zones: [],
  },
  {
    id: "exam",
    name: "Exam Desk",
    blurb: "15cm Steel Scale bank wall + rubber eraser bumper.",
    w: TEAK.w,
    d: TEAK.d,
    baseFriction: 1,
    palette: {
      top: "#d6a45d",
      mid: "#b3773c",
      bot: "#814e1f",
      border: "#4a2a0f",
      grain: "rgba(65,26,6,0.14)",
    },
    obstacles: [
      { kind: "scale", id: "scale-mid", label: "15cm Scale", x: 48.5, y: 8, w: 3, h: 14, restitution: 0.85 },
      { kind: "eraser", id: "eraser-low", label: "Eraser", x: 47, y: 34, w: 6, h: 4.2, restitution: 0.72 },
    ],
    zones: [],
  },
  {
    id: "lab",
    name: "Science Lab",
    blurb: "Slick black granite slab with chalk-dust brakes.",
    w: TEAK.w,
    d: TEAK.d,
    baseFriction: 0.82,
    palette: {
      top: "#363e47",
      mid: "#252b32",
      bot: "#161a1f",
      border: "#0b0d10",
      grain: "rgba(255,255,255,0.05)",
    },
    obstacles: [],
    zones: [
      { kind: "slick", id: "lab-spill", label: "Spill", x: 41, y: 17, w: 18, h: 18, mult: 0.65 },
      { kind: "chalk", id: "lab-chalk-l", label: "Chalk", x: 14, y: 8, w: 11, h: 36, mult: 1.55 },
      { kind: "chalk", id: "lab-chalk-r", label: "Chalk", x: 75, y: 8, w: 11, h: 36, mult: 1.55 },
    ],
  },
  {
    id: "library",
    name: "Library Bench",
    blurb: "Oak wood with a heavy green felt runner down the center.",
    w: TEAK.w,
    d: TEAK.d,
    baseFriction: 1,
    palette: {
      top: "#c4945a",
      mid: "#966632",
      bot: "#69411b",
      border: "#3e240c",
      grain: "rgba(50,20,4,0.14)",
    },
    obstacles: [],
    zones: [
      { kind: "felt", id: "lib-felt", label: "Felt", x: 37, y: 4, w: 26, h: 44, mult: 1.85 },
    ],
  },
  {
    id: "monsoon",
    name: "Monsoon Window",
    blurb: "Rain-dampened top & bottom edges that skate fast.",
    w: TEAK.w,
    d: TEAK.d,
    baseFriction: 0.96,
    palette: {
      top: "#b6884d",
      mid: "#8d5b2b",
      bot: "#5e3614",
      border: "#351d09",
      grain: "rgba(40,15,3,0.18)",
    },
    obstacles: [
      { kind: "eraser", id: "monsoon-stop", label: "Eraser", x: 47.5, y: 23.5, w: 5, h: 5, restitution: 0.7 },
    ],
    zones: [
      { kind: "slick", id: "rain-top", label: "Mist", x: 20, y: 1.5, w: 60, h: 9.5, mult: 0.62 },
      { kind: "slick", id: "rain-bot", label: "Mist", x: 20, y: 41, w: 60, h: 9.5, mult: 0.62 },
    ],
  },
];

export function isValidArenaId(id: string): id is ArenaId {
  return ARENAS.some((a) => a.id === id);
}

export function arenaById(id: string): DeskArena {
  const found = ARENAS.find((a) => a.id === id);
  if (!found) throw new Error(`unknown arena ${id}`);
  return found;
}
