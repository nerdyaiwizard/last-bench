export type CrossSection = "round" | "hex" | "tri";

export type PenLevel = 1 | 2 | 3 | 4 | 5;
export type PenArchetypeId = "neutral" | "striker" | "anchor";
export type AbilityRank = 0 | 1 | 2 | 3;

export type AbilityId =
  | "skip_skid"
  | "splinter_guard"
  | "sweet_spot"
  | "stiction_plant"
  | "lubricant_arc"
  | "inertia_brace"
  | "rail_glide"
  | "extended_lever"
  | "resonance_ping"
  | "capillary_spill";

export interface PenAbilityDef {
  id: AbilityId;
  name: string;
  physicsBasis: string;
  ranks: [string, string, string];
  counterplay: string;
}

export interface PenSpec {
  id: string;
  name: string;
  role: string;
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
  ability: PenAbilityDef;
  fill: string;
  stripe: string;
  clip: string;
}

export interface PenLoadout {
  penId: string;
  level: PenLevel;
  archetype: PenArchetypeId;
}

/** Cumulative active match play-time required for Lv.1 -> Lv.5 (anti-AFK verified ms). */
export const LEVEL_THRESHOLDS_MS: Record<PenLevel, number> = {
  1: 0,
  2: 30 * 60_000, // 0.5 hrs
  3: 120 * 60_000, // 2.0 hrs (Common Ground equal skill cap)
  4: 360 * 60_000, // 6.0 hrs (unlocks Striker / Anchor archetypes)
  5: 900 * 60_000, // 15.0 hrs (Class Legend)
};

export const LEVEL_TITLES: Record<PenLevel, string> = {
  1: "Fresh Out the Box",
  2: "Broken In",
  3: "Desk Veteran",
  4: "Bench Tuned",
  5: "Class Legend",
};

export const ARCHETYPE_INFO: Record<PenArchetypeId, { name: string; desc: string }> = {
  neutral: {
    name: "Neutral",
    desc: "Balanced factory weight and center of mass.",
  },
  striker: {
    name: "Tip-Whip Striker",
    desc: "CoM -0.25 cm · +3.5% speed · -3.5% mass. Faster snipes, lighter anchor.",
  },
  anchor: {
    name: "Anchor Pusher",
    desc: "CoM +0.25 cm · +4.5% mass · -3.5% speed · +5% roll grip. Stronger shoves.",
  },
};

export const COMMON_GROUND_LEVEL: PenLevel = 3;

const LEVEL_SCALE: Record<
  PenLevel,
  { mass: number; maxSpeed: number; friction: number; angDamp: number }
> = {
  1: { mass: 0.985, maxSpeed: 0.985, friction: 1.02, angDamp: 0.98 },
  2: { mass: 0.995, maxSpeed: 0.995, friction: 1.01, angDamp: 0.99 },
  3: { mass: 1.0, maxSpeed: 1.0, friction: 1.0, angDamp: 1.0 },
  4: { mass: 1.012, maxSpeed: 1.012, friction: 0.98, angDamp: 1.02 },
  5: { mass: 1.02, maxSpeed: 1.02, friction: 0.96, angDamp: 1.04 },
};

export const ROSTER: PenSpec[] = [
  {
    id: "stick10",
    name: "Stick 10",
    role: "Feather Skimmer",
    blurb: "Use-and-throw. Skids. Everyone had a jar of these.",
    vice: "No clip mass. Easy to send yourself off.",
    mass: 5.6,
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
    maxSpeed: 222,
    ability: {
      id: "skip_skid",
      name: "Skip-Skid",
      physicsBasis: "Low-mass hollow tube skimming wood grain peaks.",
      ranks: [
        "1st flick/rd cuts drag 25% for 0.22s",
        "1st flick/rd cuts drag 32% for 0.28s",
        "1st flick/rd cuts drag 38% for 0.34s",
      ],
      counterplay: "Heavy pens soak its momentum; angle-block near the lip.",
    },
    fill: "#1f6feb",
    stripe: "#9ecbff",
    clip: "#c0c8d0",
  },
  {
    id: "hex",
    name: "Hex Pencil",
    role: "Cedar Wedge",
    blurb: "Will not roll. Banks off the scale like a stubborn uncle.",
    vice: "Light. Rare snap on a vicious hit.",
    mass: 7.2,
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
    maxSpeed: 196,
    ability: {
      id: "splinter_guard",
      name: "Splinter Guard",
      physicsBasis: "Flat hexagonal faces resist tipping & absorb one fracture impulse.",
      ranks: [
        "1st heavy snap/rd becomes 8% chip · +8% lip margin",
        "1st heavy snap/rd becomes 6% chip · +12% lip margin",
        "1st heavy snap/rd becomes 4% chip · +16% lip margin",
      ],
      counterplay: "Smooth glancing shoves push it off whole.",
    },
    fill: "#d6b15a",
    stripe: "#5a3a12",
    clip: "#3d2a12",
  },
  {
    id: "045",
    name: "045 Classic",
    role: "Balanced Meta",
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
    maxSpeed: 188,
    ability: {
      id: "sweet_spot",
      name: "Sweet-Spot Knock",
      physicsBasis: "Pure central impact minimizes energy lost to spin.",
      ranks: [
        "Center hit (|t−0.5|<0.14): +10% bounce transfer",
        "Center hit (|t−0.5|<0.14): +14% bounce transfer",
        "Center hit (|t−0.5|<0.14): +18% bounce transfer",
      ],
      counterplay: "Present angled edges to deny square center hits.",
    },
    fill: "#f4f7fb",
    stripe: "#2a62c4",
    clip: "#2a62c4",
  },
  {
    id: "gripper",
    name: "Gripper",
    role: "Brake Anchor",
    blurb: "Molded elastomer barrel. Stops sooner than you planned.",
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
    maxSpeed: 168,
    ability: {
      id: "stiction_plant",
      name: "Stiction Plant",
      physicsBasis: "Molded elastomer spikes static grip at low slip near the lip.",
      ranks: [
        "Within 8cm of lip & <38 cm/s: ×1.45 brake grip",
        "Within 8cm of lip & <38 cm/s: ×1.65 brake grip",
        "Within 8cm of lip & <38 cm/s: ×1.85 brake grip",
      ],
      counterplay: "A direct high-momentum shove breaks static grip cleanly.",
    },
    fill: "#1c1c1c",
    stripe: "#e23b2e",
    clip: "#b8bec6",
  },
  {
    id: "gel",
    name: "Gel Add",
    role: "Hydro-Curve",
    blurb: "Fast. Low friction. A little show-off.",
    vice: "Overshoots. Inks the desk on a hard hit.",
    mass: 7.4,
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
    maxSpeed: 212,
    ability: {
      id: "lubricant_arc",
      name: "Lubricant Arc",
      physicsBasis: "Smooth shell & gel smear lowers kinetic desk friction.",
      ranks: [
        "Off-center flick leaves 2-turn slick (×0.74 drag)",
        "Off-center flick leaves 2-turn slick (×0.70 drag)",
        "Off-center flick leaves 2-turn slick (×0.66 drag)",
      ],
      counterplay: "Opponents can skate right back down your own slick streak.",
    },
    fill: "#0b3d2e",
    stripe: "#3dffb0",
    clip: "#d0d5dc",
  },
  {
    id: "metal",
    name: "Steel Clone",
    role: "Heavy Anvil",
    blurb: "Tank. Hits like a scale. Sir's nephew brings this.",
    vice: "Illegal when the class says no metal.",
    mass: 20.5,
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
    maxSpeed: 124,
    ability: {
      id: "inertia_brace",
      name: "Inertia Brace",
      physicsBasis: "Steel mass ratio & beveled flange damp central micro-dinks.",
      ranks: [
        "Stationary center hits lose 8% impulse",
        "Stationary center hits lose 12% impulse",
        "Stationary center hits lose 16% impulse",
      ],
      counterplay: "Strike its extreme nib or clip for full lever torque.",
    },
    fill: "#8a93a0",
    stripe: "#d7dde4",
    clip: "#e8edf2",
  },
  {
    id: "trimax",
    name: "Trimax Tank",
    role: "Tri-Rail Bastion",
    blurb: "Triangular roller-ball. Refuses to roll sideways on teak.",
    vice: "Wide barrel struggles through tight obstacle gaps.",
    mass: 14.6,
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
    maxSpeed: 150,
    ability: {
      id: "rail_glide",
      name: "Rail-Glide Bank",
      physicsBasis: "Broad triangular rail aligns cleanly along flat bumpers.",
      ranks: [
        "Obstacle banks keep +10% tangential speed",
        "Obstacle banks keep +14% tangential speed",
        "Obstacle banks keep +18% tangential speed",
      ],
      counterplay: "Pull the duel into open teak away from rulers & erasers.",
    },
    fill: "#1b4d89",
    stripe: "#f4e27a",
    clip: "#cfd6df",
  },
  {
    id: "maxtip",
    name: "Max-Tip Sniper",
    role: "Long Lever",
    blurb: "Longest reach on the bench. Wicked tip-whip torque.",
    vice: "Long tail catches the lip on wild spinouts.",
    mass: 8.4,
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
    maxSpeed: 188,
    ability: {
      id: "extended_lever",
      name: "Extended Lever",
      physicsBasis: "Long barrel amplifies tip velocity (v + ω × r) on whip flicks.",
      ranks: [
        "Off-center flick (|t−0.5|≥0.30): +8% whip torque",
        "Off-center flick (|t−0.5|≥0.30): +12% whip torque",
        "Off-center flick (|t−0.5|≥0.30): +16% whip torque",
      ],
      counterplay: "Target its long exposed rear tail near the edge.",
    },
    fill: "#7a2048",
    stripe: "#f2c5d8",
    clip: "#e4e8ee",
  },
  {
    id: "sparkle",
    name: "Sparkle Neon",
    role: "Elastic Pinball",
    blurb: "90s glitter gel. Pinballs off steel scales.",
    vice: "High bounce can rebound straight off your own edge.",
    mass: 7.0,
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
    maxSpeed: 206,
    ability: {
      id: "resonance_ping",
      name: "Resonance Ping",
      physicsBasis: "Rigid polycarbonate shell minimizes deformation loss on rebound.",
      ranks: [
        "1st obstacle bounce/flick: +0.08 restitution",
        "1st obstacle bounce/flick: +0.12 restitution",
        "1st obstacle bounce/flick: +0.16 restitution",
      ],
      counterplay: "High restitution can whip it straight toward its own edge.",
    },
    fill: "#6320ee",
    stripe: "#ff70d9",
    clip: "#ffbe0b",
  },
  {
    id: "hero",
    name: "Hero Fountain",
    role: "Brass-Nib Relic",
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
    maxSpeed: 164,
    ability: {
      id: "capillary_spill",
      name: "Capillary Spill",
      physicsBasis: "Heavy brass nib discharges liquid fountain ink on hard impacts.",
      ranks: [
        "Heavy hit (>220 imp) drops 2-turn ink slick (×0.72)",
        "Heavy hit (>220 imp) drops 2-turn ink slick (×0.68)",
        "Heavy hit (>220 imp) drops 2-turn ink slick (×0.64)",
      ],
      counterplay: "Tap its light rear cap to swing the heavy nib off-axis.",
    },
    fill: "#124e38",
    stripe: "#e0b72f",
    clip: "#e0b72f",
  },
];

export function isValidPenId(id: string): boolean {
  return ROSTER.some((x) => x.id === id);
}

export function isValidArchetypeId(id: unknown): id is PenArchetypeId {
  return id === "neutral" || id === "striker" || id === "anchor";
}

export function penById(id: string): PenSpec {
  const p = ROSTER.find((x) => x.id === id);
  if (!p) throw new Error(`unknown pen ${id}`);
  return p;
}

export function levelForPlayMs(playMs: number): PenLevel {
  const ms = Number.isFinite(playMs) && playMs > 0 ? playMs : 0;
  if (ms >= LEVEL_THRESHOLDS_MS[5]) return 5;
  if (ms >= LEVEL_THRESHOLDS_MS[4]) return 4;
  if (ms >= LEVEL_THRESHOLDS_MS[3]) return 3;
  if (ms >= LEVEL_THRESHOLDS_MS[2]) return 2;
  return 1;
}

export function abilityRankForLevel(level: PenLevel): AbilityRank {
  if (level >= 5) return 3;
  if (level >= 3) return 2;
  if (level >= 2) return 1;
  return 0;
}

export function resolveArchetypeForLevel(
  archetype: PenArchetypeId,
  level: PenLevel,
): PenArchetypeId {
  return level >= 4 ? archetype : "neutral";
}

export function levelProgress(playMs: number): {
  level: PenLevel;
  title: string;
  currentMs: number;
  nextThresholdMs: number | null;
  remainingMs: number;
  ratio: number;
} {
  const ms = Number.isFinite(playMs) && playMs > 0 ? playMs : 0;
  const level = levelForPlayMs(ms);
  const floor = LEVEL_THRESHOLDS_MS[level];
  const next = level < 5 ? LEVEL_THRESHOLDS_MS[(level + 1) as PenLevel] : null;
  if (next === null) {
    return { level, title: LEVEL_TITLES[level], currentMs: ms, nextThresholdMs: null, remainingMs: 0, ratio: 1 };
  }
  const span = Math.max(1, next - floor);
  return {
    level,
    title: LEVEL_TITLES[level],
    currentMs: ms,
    nextThresholdMs: next,
    remainingMs: Math.max(0, next - ms),
    ratio: Math.max(0, Math.min(1, (ms - floor) / span)),
  };
}

export function formatPlayTime(ms: number): string {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const mins = Math.floor(safe / 60_000);
  if (mins < 60) return `${mins}m`;
  const hrs = safe / 3_600_000;
  return `${hrs.toFixed(1)}h`;
}

/**
 * Pure deterministic spec resolver for a pen at a given Mastery Level & Lv.4 Archetype.
 * Total parameter delta from Lv.1 to Lv.5 (including archetypes) stays strictly <= ±9%.
 */
export function resolvePenSpec(
  base: PenSpec,
  level: PenLevel = COMMON_GROUND_LEVEL,
  archetype: PenArchetypeId = "neutral",
): PenSpec {
  const lvScale = LEVEL_SCALE[level];
  const activeArch = resolveArchetypeForLevel(archetype, level);
  const next: PenSpec = {
    ...base,
    mass: base.mass * lvScale.mass,
    maxSpeed: base.maxSpeed * lvScale.maxSpeed,
    friction: base.friction * lvScale.friction,
    angDamp: base.angDamp * lvScale.angDamp,
  };
  if (activeArch === "striker") {
    next.comOffset -= 0.25;
    next.maxSpeed *= 1.035;
    next.mass *= 0.965;
  } else if (activeArch === "anchor") {
    next.comOffset += 0.25;
    next.mass *= 1.045;
    next.maxSpeed *= 0.965;
    next.rollGrip *= 1.05;
  }
  return next;
}

export function kineticEnergyOf(spec: PenSpec): number {
  return 0.5 * spec.mass * spec.maxSpeed * spec.maxSpeed;
}

export function inertiaOf(spec: PenSpec): number {
  const L = spec.length;
  const m = spec.mass;
  return (m * L * L) / 12 + m * spec.comOffset * spec.comOffset;
}
