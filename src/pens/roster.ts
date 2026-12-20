export interface Mods {
  tape: 0 | 1 | 2 | 3;
  doubleCap: boolean;
  coin: boolean;
  rubber: boolean;
  extraRefill: boolean;
}

export const EMPTY_MODS: Mods = {
  tape: 0,
  doubleCap: false,
  coin: false,
  rubber: false,
  extraRefill: false,
};

export type CrossSection = "round" | "hex" | "tri";

export interface PenSpec {
  id: string;
  name: string;
  blurb: string;
  vice: string;
  /** grams */
  mass: number;
  /** cm, nib to clip */
  length: number;
  /** cm */
  radius: number;
  /** cm along barrel from geometric center toward clip */
  comOffset: number;
  /** desk kinetic friction */
  friction: number;
  /** lateral roll multiplier relative to lengthwise slide (lower = rolls easily sideways) */
  rollGrip: number;
  crossSection: CrossSection;
  restitution: number;
  angDamp: number;
  hex: boolean;
  metal: boolean;
  gel: boolean;
  maxSpeed: number;
  fill: string;
  stripe: string;
  clip: string;
}

export const ROSTER: PenSpec[] = [
  {
    id: "stick10",
    name: "Stick 10",
    blurb: "Use-and-throw. Skids. Everyone had a jar of these.",
    vice: "No clip mass. Easy to send yourself off.",
    mass: 5.2,
    length: 13.6,
    radius: 0.38,
    comOffset: 0.15,
    friction: 0.15,
    rollGrip: 0.68,
    crossSection: "round",
    restitution: 0.38,
    angDamp: 2.4,
    hex: false,
    metal: false,
    gel: false,
    maxSpeed: 210,
    fill: "#1f6feb",
    stripe: "#9ecbff",
    clip: "#c0c8d0",
  },
  {
    id: "hex",
    name: "Hex Pencil",
    blurb: "Will not roll. Banks off the scale like a stubborn uncle.",
    vice: "Light. Rare snap on a vicious hit.",
    mass: 6.4,
    length: 17.5,
    radius: 0.4,
    comOffset: 0,
    friction: 0.22,
    rollGrip: 1.65,
    crossSection: "hex",
    restitution: 0.28,
    angDamp: 9.5,
    hex: true,
    metal: false,
    gel: false,
    maxSpeed: 170,
    fill: "#d6b15a",
    stripe: "#5a3a12",
    clip: "#3d2a12",
  },
  {
    id: "045",
    name: "045 Classic",
    blurb: "The meta. Honest slide. Everyone knows its line.",
    vice: "No secrets. They have one too.",
    mass: 8.8,
    length: 14.2,
    radius: 0.48,
    comOffset: 0.55,
    friction: 0.18,
    rollGrip: 0.78,
    crossSection: "round",
    restitution: 0.33,
    angDamp: 3.1,
    hex: false,
    metal: false,
    gel: false,
    maxSpeed: 185,
    fill: "#f4f7fb",
    stripe: "#2a62c4",
    clip: "#2a62c4",
  },
  {
    id: "gripper",
    name: "Gripper",
    blurb: "Rubber grip. Stops sooner than you planned.",
    vice: "Long shots die on the teak.",
    mass: 10.4,
    length: 14.4,
    radius: 0.52,
    comOffset: 0.4,
    friction: 0.27,
    rollGrip: 1.12,
    crossSection: "round",
    restitution: 0.3,
    angDamp: 4.2,
    hex: false,
    metal: false,
    gel: false,
    maxSpeed: 160,
    fill: "#1c1c1c",
    stripe: "#e23b2e",
    clip: "#b8bec6",
  },
  {
    id: "gel",
    name: "Gel Add",
    blurb: "Fast. Low friction. A little show-off.",
    vice: "Overshoots. Inks the desk on a hard hit.",
    mass: 7.1,
    length: 14.0,
    radius: 0.44,
    comOffset: 0.35,
    friction: 0.12,
    rollGrip: 0.65,
    crossSection: "round",
    restitution: 0.4,
    angDamp: 2.6,
    hex: false,
    metal: false,
    gel: true,
    maxSpeed: 220,
    fill: "#0b3d2e",
    stripe: "#3dffb0",
    clip: "#d0d5dc",
  },
  {
    id: "metal",
    name: "Steel Clone",
    blurb: "Tank. Hits like a scale. Sir's nephew brings this.",
    vice: "Illegal when the class says no metal.",
    mass: 22.0,
    length: 13.8,
    radius: 0.5,
    comOffset: 0.7,
    friction: 0.2,
    rollGrip: 0.85,
    crossSection: "round",
    restitution: 0.22,
    angDamp: 3.8,
    hex: false,
    metal: true,
    gel: false,
    maxSpeed: 125,
    fill: "#8a93a0",
    stripe: "#d7dde4",
    clip: "#e8edf2",
  },
  {
    id: "trimax",
    name: "Trimax Tank",
    blurb: "Triangular roller-ball. Refuses to roll sideways on teak.",
    vice: "Wide barrel struggles through tight obstacle gaps.",
    mass: 15.5,
    length: 14.5,
    radius: 0.54,
    comOffset: 0.5,
    friction: 0.21,
    rollGrip: 1.45,
    crossSection: "tri",
    restitution: 0.29,
    angDamp: 5.4,
    hex: false,
    metal: false,
    gel: false,
    maxSpeed: 155,
    fill: "#1b4d89",
    stripe: "#f4e27a",
    clip: "#cfd6df",
  },
  {
    id: "maxtip",
    name: "Max-Tip Sniper",
    blurb: "Longest reach on the bench. Wicked tip-whip torque.",
    vice: "Long tail catches the lip on wild spinouts.",
    mass: 8.2,
    length: 16.4,
    radius: 0.42,
    comOffset: 0.65,
    friction: 0.17,
    rollGrip: 0.76,
    crossSection: "round",
    restitution: 0.34,
    angDamp: 2.9,
    hex: false,
    metal: false,
    gel: false,
    maxSpeed: 192,
    fill: "#7a2048",
    stripe: "#f2c5d8",
    clip: "#e4e8ee",
  },
  {
    id: "sparkle",
    name: "Sparkle Neon",
    blurb: "90s glitter gel. Pinballs off steel scales.",
    vice: "High bounce can rebound straight off your own edge.",
    mass: 6.8,
    length: 13.8,
    radius: 0.43,
    comOffset: 0.25,
    friction: 0.13,
    rollGrip: 0.66,
    crossSection: "round",
    restitution: 0.52,
    angDamp: 2.4,
    hex: false,
    metal: false,
    gel: true,
    maxSpeed: 215,
    fill: "#6320ee",
    stripe: "#ff70d9",
    clip: "#ffbe0b",
  },
  {
    id: "hero",
    name: "Hero Fountain",
    blurb: "Gold-nib legend. Heavy front end + giant ink splash.",
    vice: "Nib-heavy balance whips backwards if tapped on the cap.",
    mass: 12.6,
    length: 14.8,
    radius: 0.49,
    comOffset: -0.85,
    friction: 0.19,
    rollGrip: 0.88,
    crossSection: "round",
    restitution: 0.27,
    angDamp: 3.5,
    hex: false,
    metal: false,
    gel: true,
    maxSpeed: 165,
    fill: "#124e38",
    stripe: "#e0b72f",
    clip: "#e0b72f",
  },
];

export function isValidPenId(id: string): boolean {
  return ROSTER.some((x) => x.id === id);
}

export function penById(id: string): PenSpec {
  const p = ROSTER.find((x) => x.id === id);
  if (!p) throw new Error(`unknown pen ${id}`);
  return p;
}

export function applyMods(base: PenSpec, mods: Mods): PenSpec {
  const next: PenSpec = { ...base };
  if (mods.tape > 0) {
    next.mass += mods.tape * 1.35;
    next.friction += mods.tape * 0.035;
    next.radius += mods.tape * 0.04;
    next.comOffset += 0.08 * mods.tape;
    next.maxSpeed -= mods.tape * 12;
  }
  if (mods.doubleCap) {
    next.mass += 1.5;
    next.comOffset += 1.15;
    next.length += 0.9;
  }
  if (mods.coin) {
    next.mass += 4.8;
    next.maxSpeed -= 18;
  }
  if (mods.rubber) {
    next.friction += 0.06;
    next.maxSpeed -= 10;
  }
  if (mods.extraRefill) {
    next.mass += 0.9;
  }
  next.maxSpeed = Math.max(90, next.maxSpeed);
  return next;
}

export function visibleCheat(mods: Mods): boolean {
  return mods.coin;
}

export function inertiaOf(spec: PenSpec): number {
  const L = spec.length;
  const m = spec.mass;
  return (m * L * L) / 12 + m * spec.comOffset * spec.comOffset;
}
