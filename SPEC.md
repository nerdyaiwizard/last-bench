# Last Bench — Spec Summary (v3)

2000s Indian school pen fight built as a lightweight TypeScript + Vite canvas app/PWA with Capacitor iOS App Store packaging.

## Core Rules & Physics
- **Desks (5 Arenas)**: Classic Teak, Exam Desk (`15cm` steel scale + rubber eraser), Science Lab (granite + chalk dust), Library Bench (felt runner), Monsoon Window (rain-slick edges).
- **Out condition**: Centre-of-mass past any lip (`centreOut: true`, default), or entire pen off the wood (`centreOut: false`, Liang–Barsky segment-vs-AABB).
- **Precision aiming**: Default `0.25°`, `Shift` ultra-fine `0.10°`, `Ctrl` coarse `1.50°`.
- **Opening flick cap**: Optional 42% cap on the first flick of each round.
- **No first-turn KO**: Optional house rule rescuing out pens on shot 1 of a round.
- **Hex pencil snap**: On by default — vicious hit (`impulse >= 640`) snaps a Hex Pencil into a shorter lighter stub (Lv.2+ *Splinter Guard* absorbs the first snap impulse per round as a hairline crack).
- **Inspection rule**: `noMetal` bans steel pens (`Steel Clone`). Pure stock pens only — no bolt-on accessories or `originalOnly` rule in v3.
- **Period 6 clock**: Optional 12-second turn timer (`Sir dekh rahe hain!`).

## v3 Progression & Modes
- **Pure Pens & Energy-Bounded Levels (`Lv.1 -> Lv.5`)**: 10 pens balanced inside `~138k–172k` KE at Lv.3 Neutral, permanently capped at `Lv.5` (`<= ±9%` total delta across levels + Lv.4 *Striker* / *Anchor* trade-off archetypes). Verified active play-time (`penPlayMs`, anti-AFK) is tracked separately from non-active bonus mastery credits (`penBonusMs`: Story first-clear `+5m`, Lucky Box, duplicate trophy `+2m`, road bonuses `m-60`/`m-350`).
- **10 Classical-Mechanics Signature Abilities**: `Skip-Skid`, `Splinter Guard`, `Sweet-Spot Knock`, `Stiction Plant`, `Lubricant Arc`, `Inertia Brace`, `Rail-Glide Bank`, `Extended Lever`, `Resonance Ping`, `Capillary Spill`.
- **Story Mode (*Last Bench Chronicles*)**: 6 encounters across 5 desks with chalkboard beats, unlocks, one-time first-clear trophies (replays cannot farm trophies), and `+5m` bonus mastery credit.
- **Bench Road, Colosseum & Instant Lucky Pencil Boxes**: Permanent Trophy Road (`0–1000 🏆`, *Classic Teak* → *Head Boy's Colosseum*, Loss Shield below `450 🏆`, Arena Trophy Gates, stuck-wall warm-up nudge after 2+ losses) separated from seasonal Colosseum Rating (`+CR` above `1000 🏆`, `0.5×` multiplier soft reset every 28 days for Milestone 2), Collection Level (`10..50`), and 3 daily instant tap-to-upgrade Lucky Pencil Boxes (zero wait timers, zero P2W).
- **Daily Drill Streak**: Forgiving 1-day freeze grace catch-up (recharges after 3 consecutive clears) instead of wiping to 0 after one missed day.
- **Dual-Queue PvP Contract (`src/protocol/pvp.ts`)**: DOM-free wire contract for Milestone 2 live WebSocket matchmaking (**Ladder** real pen + bracket vs **Common Ground** Lv.3 Neutral equal skill cap, all 10 pens open Day 1). Bots are always explicitly labeled (`[Bot]` / `isBot: true`). Both queues are locally playable vs Bot right now.
- **Modes**: Story Mode, Practice Desk, Pass & Play, Vs Last Bench, Common Ground, Ladder Practice, 15 Chalkboard Drills, Daily Seeded Drill, Recess Gauntlet.
