# Last Bench — Spec Summary

2000s Indian school pen fight built as a lightweight TypeScript + Vite canvas app.

## Core Rules
- **Desk**: 100cm × 52cm teak desk (`TEAK`).
- **Out condition**: Centre-of-mass past any lip (`centreOut: true`, default), or entire pen off the wood (`centreOut: false`, Liang–Barsky segment-vs-AABB).
- **Precision aiming**: Default `0.25°`, `Shift` ultra-fine `0.10°`, `Ctrl` coarse `1.50°`.
- **Opening flick cap**: Optional 42% cap on the first flick of each round.
- **No first-turn KO**: Optional house rule rescuing out pens on shot 1 of a round.
- **Hex pencil snap**: Optional house rule (on by default) — a vicious hit (`impulse >= 520`) snaps a Hex Pencil into a shorter lighter stub with a flying tip shard and woody crack SFX.
- **Inspection rules**: `noMetal` bans metal pens (Steel Clone); `originalOnly` inspects for hidden coin-in-barrel cheats.
- **Jugaad mods**: Tape (0–3 layers), Double Cap, Coin in Barrel, Rubber Band, Extra Refill.
- **Finishing out cinema**: Hitstop → slow-mo → floor drop → K.O. / DOUBLE K.O. lettering (skippable once lettering appears; honours Reduced KO Motion).
