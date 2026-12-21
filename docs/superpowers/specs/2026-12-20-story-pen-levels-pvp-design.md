# Last Bench v3 — Pure Pens, Story Mode, Physics-Correct Pen Levels & Online PvP Battleground Design

**Date:** 2026-12-20
**Status:** Draft — awaiting approval before writing implementation plan
**Approach:** Approach A (Clean Foundation + Story Mode + Physics-Correct Pen Levels now in shared deterministic core → Authoritative WebSocket PvP Battleground in Milestone 2)

---

## 1. Goals & Non-Goals

### Goals
1. **Remove all bolt-on pen accessories (`Mods`)**: delete `tape`, `doubleCap`, `coin`, `rubber`, and `extraRefill` from roster physics, rendering, setup UI, bots, Gauntlet draft, inspection checks, and active save schema. Every pen competes purely on its own real physical identity and earned Mastery Level.
2. **Physics-correct, energy-bounded Pen Levels (`Lv.1 → Lv.5`)**: earned through **active match play-time** (anti-AFK), changing real classical-mechanics parameters inside a bounded envelope plus unlocking **1 unique physics-grounded signature ability** per pen and **2 trade-off tuning archetypes at Lv.4**.
3. **5-Chapter Story Mode**: turn the existing 5 desks (`teak`, `library`, `exam`, `lab`, `monsoon`), 10 pens, and 5 rivals (plus a new final boss) into a crisp nostalgic campaign with chalkboard story beats, chapter rule twists, and natural pen unlocks.
4. **Dual-Queue Online PvP Battleground Architecture**: design the pure deterministic simulation engine and wire contract right now so Milestone 2 adds a real authoritative WebSocket matchmaking server supporting:
   - **Ladder Battleground (Real Pen):** Bring your owned pen at its earned `Lv.1–Lv.5` + chosen Lv.4 archetype into **MMR + Pen-Tier Bracketed Matchmaking**.
   - **Common Ground (Equal Skill Cap):** Friendly/pure-skill duel where every pen is normalized to **Lv.3 Neutral Baseline** (zero playtime advantage; all 10 pens selectable).

### Non-Goals (for Milestone 1)
- Provisioning live backend infrastructure, user accounts/OAuth, or WebSocket servers (that is **Milestone 2**, built on top of the pure engine + protocol interfaces defined here).
- Magic/fantasy abilities, HP bars, pay-to-win unlocks, or client-editable "play hours" trusted in online ranked.

---

## 2. Removal of Bolt-On Accessories (`Mods`)

Every file currently touching `Mods` (`tape`, `doubleCap`, `coin`, `rubber`, `extraRefill`, `originalOnly`, `visibleCheat`):

| File | Change |
|---|---|
| `src/pens/roster.ts` | Delete `Mods`, `EMPTY_MODS`, `applyMods`, `visibleCheat`. Add `PenLevel`, `PenTuning`, `AbilityId`, and `resolvePenSpec(base, level, archetype)` pure function. Rebalance base `mass` / `maxSpeed` / `friction` inside a fair energy envelope. |
| `src/bots/bots.ts` | Remove `mods` field from `BotDef`; Bunty switches to pure stock `trimax` (higher level in later Story chapters); update Bunty & Monitor blurbs (no tape/coin references). Add final boss **Head Boy Aarav** (`hero`) for Story Chapter 5B. |
| `src/modes/gauntlet.ts` | Replace accessory perks (`tape_up`, `rubber_grip`, `double_cap`, `extra_refill`) with clean **Desk/Physics Modifiers** for the roguelite run (e.g., *Wax Finish* `-10% friction`, *Tungsten Core* `+8% mass`, *Spring Bumper* `+10% COR`, *Graphite Coat* `+10% rollGrip`, *Sharp Edge* `+10% lever whip`, *Low Profile* `-8% drag`). |
| `src/match/rules.ts` | Remove `originalOnly` (coin inspection). Keep `noMetal` (chapter/custom rule), `openingCap`, `centreOut`, `firstTurnKoBan`, `hexSnap`, `snapPersists`, `periodSix`, `winnerKeeps`, `bestOf`. |
| `src/match/match.ts` | Remove `mods` from `Fighter` & `originalOnly` check from `inspectFoulDetails`. Add `level: PenLevel` and `archetype: PenArchetypeId` to `Fighter` and deterministic `abilityState` + `dynamicZones` (transient wet ink smears) to `MatchState` / `World`. |
| `src/physics/world.ts` | Remove `mods` from `PenBody` & `makeBody`; add `level`, `abilityReady`, `stubCracked`, and `dynamicZones` handling. Keep deterministic `DT = 1/120` integration. |
| `src/physics/preview.ts` | Clone `level`, `abilityReady`, and `dynamicZones` cleanly; remove `mods` clone. |
| `src/render/pens.ts` | Remove tape wraps, rubber band, coin glint, and double-cap visuals. Replace with **Pen Level visual evolution** (`Lv.1` stock → `Lv.3` worn/inked desk veteran → `Lv.5` heritage finish, subtle brass/anodized sheen, crisp level pips). |
| `src/ui/legality.ts` | Remove `originalOnly` / `visibleCheat` checks; keep `noMetal` legality warning. |
| `src/ui/screens.ts` | Remove `renderModFields`, `readMods`, `#original` checkbox, and all `tape`/`cap`/`coin`/`rubber`/`refill` listeners. Replace with clean **Pen Level bar (hours to next level)**, **Signature Ability card**, **Lv.4 Archetype picker**, **Story Mode** card, and **Online Battleground (preview/contract)** entry cards. |
| `src/storage/save.ts` & `src/storage/box.ts` | Drop active `mods` writes (silently ignore legacy `mods` on `migrateV1` so old saves never crash). Replace unused `penXp` with `penPlayMs: Record<string, number>` (migrating existing `penXp * 30_000` capped modestly so existing players get credit) + `penArchetype: Record<string, PenArchetypeId>` + `story: { clearedChapters: string[]; currentChapter: number }` + `onlineQueuePref: "ladder" | "common"`. |
| Tests & E2E | Update unit & Playwright tests checking accessory checkboxes/coin fouls (`inspection-and-rules.spec.ts`, `menu-and-setup.spec.ts`, etc.) to verify `noMetal` legality, pure-pen Setup, Story progression, and Pen Level progression. |

> **Note:** `Gripper` (pen ID `gripper`, molded elastomer barrel) and desk rubber erasers (`DeskObstacle` kind `"eraser"`) are distinct intrinsic objects and remain intact.

---

## 3. Physics-Correct Pen Levels (`Lv.1 → Lv.5`)

### 3.1 Active Play-Time Curve & Anti-AFK Rules
Every level is earned from **verified active match play-time** (`penPlayMs[penId]`):

| Level | Title | Cumulative Active Hours | Delta | Unlocks |
|---|---|---|---|---|
| **Lv.1** | Fresh Out the Box | `0.0 hrs` | — | Base physical profile; signature ability dormant (hinted in UI) |
| **Lv.2** | Broken In | `0.5 hrs` (`30 min`) | `30 min` | Micro material break-in (~±3%) + **Signature Ability Rank I** |
| **Lv.3** | Desk Veteran (**Common Ground Cap**) | `2.0 hrs` (`120 min`) | `90 min` | Balanced competition tuning (~±5%) + **Ability Rank II** + **Visual Tier 1** (worn ink/scuff marks) |
| **Lv.4** | Bench Tuned | `6.0 hrs` (`360 min`) | `4 hrs` | **2 Trade-Off Tuning Archetypes** (pick 1 pre-match; zero free total stats) + ~±7% envelope |
| **Lv.5** | Class Legend | `15.0 hrs` (`900 min`) | `9 hrs` | Bounded mastery polish (hard cap **≤ ±9% total delta vs Lv.1**) + **Ability Rank III** + **Visual Tier 2** (heritage trim & mastery crest) |

**Active-Time Accounting (Anti-AFK, identical logic locally & later on server):**
- Accumulates **only** when:
  - `document.visibilityState === "visible"` (client) and match is active (`play` screen).
  - Player's own turn `place`/`aim` phase **capped at 12 seconds per turn** (idling longer pauses the clock).
  - Live `rolling` or `cinema` phase.
- Never accumulates on menus, setup, paused tabs, replay playback, or forfeited matches under 15s of active play.
- **Story Mode first-clear bonus:** Completing a Story chapter grants `+5 min` (`300_000 ms`) active credit to the pen used in that clear so solo progression naturally unlocks Lv.2 early.
- **Server Authority (Milestone 2):** Online matches credit `penPlayMs` strictly from the server room's own elapsed active-tick counter — client timestamps are never accepted.

### 3.2 Base Physics Rebalance (Common Ground Energy Envelope)
Current `src/pens/roster.ts` kinetic energy (`KE = 0.5 * m * maxSpeed²`) varies wildly from `92k` (`hex`) to `186k` (`trimax`). Base specs will be tuned so **all 10 pens sit inside a fair ~`138k–172k` KE band at Lv.3** while preserving dramatic identity via mass, momentum (`m * v`), length/torque arm (`L/2`), `comOffset`, `crossSection`, `rollGrip`, and `restitution`:

| Pen ID | Role | Mass (g) | Length (cm) | `maxSpeed` | Key Trade-off |
|---|---|---|---|---|---|
| `stick10` | Feather Skimmer | `5.6` | `13.6` | `222` | Fastest glide, lowest knockback mass |
| `hex` | Cedar Wedge | `7.2` | `17.5` | `196` | Longest flat anti-roll edge, brittle snap risk |
| `045` | Balanced Meta | `8.8` | `14.2` | `188` | Zero flaws, wins on pure aim & angle |
| `gripper` | Brake Anchor | `10.4` | `14.4` | `168` | High friction stops dead on lips; low top range |
| `gel` | Hydro-Curve | `7.4` | `14.0` | `212` | Fast low-friction spin arcs; easy to overshoot |
| `metal` | Heavy Anvil | `20.5` | `13.8` | `124` | Massive momentum & recoil stability; slow, `noMetal` banned |
| `trimax` | Tri-Rail Bastion | `14.6` | `14.5` | `150` | Triangular anti-roll + clean obstacle banks; wide |
| `maxtip` | Long Lever | `8.4` | `16.4` | `188` | Huge whip torque (`L/2`); exposed tail |
| `sparkle` | Elastic Pinball | `7.0` | `13.8` | `206` | High COR (`0.52`) rebounds; self-edge chaos |
| `hero` | Brass-Nib Relic | `12.6` | `14.8` | `166` | Front-heavy (`comOffset = -0.85`) + ink blot; tail swings fast |

### 3.3 Signature Physics Abilities (10 Pens — Zero Magic, 100% Classical Mechanics)

Every ability scales cleanly across **Rank I (Lv.2) → Rank II (Lv.3, Common Ground) → Rank III (Lv.5)**, is **100% deterministic inside `stepWorld`**, works inside `simulatePreview`, and renders a **clear visual tell** so opponents can read and counter it:

| Pen | Ability Name | Classical Mechanics Basis | Exact Effect (Rank I / II / III) | Counterplay |
|---|---|---|---|---|
| `stick10` | **Skip-Skid** | Hollow low-mass tube skipping across wood grain | Opening flick (or 1×/rd) cuts desk drag during first `0.22s / 0.28s / 0.34s` by `25% / 32% / 38%` | Heavy mass absorbs momentum; angle-block near edge |
| `hex` | **Splinter Guard** | Flat hexagonal faces resist rolling & tip-over; bending fracture buffer | First hit ≥ `SNAP_IMPULSE` per round is absorbed as a hairline crack (only `8% / 6% / 4%` stub loss instead of `50%`); raises overhang tip-over margin `+8% / +12% / +16%` | Smooth glancing shoves push it off whole |
| `045` | **Sweet-Spot Knock** | Pure central elastic impact minimizes energy lost to spin | Hitting opponent within `|hitT - 0.5| < 0.14` yields `+10% / +14% / +18%` impact restitution transfer | Present angled edges to deny square center hits |
| `gripper` | **Stiction Plant** | Elastomer barrel ramps static grip at low slip velocity | Within `8 cm` of desk lip and `|v| < 38 cm/s`, friction ramps `×1.45 / ×1.65 / ×1.85` to stop dead on the edge | Heavy direct shove overcomes static grip |
| `gel` | **Lubricant Arc** | Smooth shell + gel ink smear lowers local kinetic friction | Off-center flick (`|contactT - 0.5| ≥ 0.25`) leaves a 2-turn `slick` strip (`mult: 0.74 / 0.70 / 0.66`, max 2 live smears per desk) | Opponents can skate back along your smear |
| `metal` | **Inertia Brace** | High mass ratio + beveled steel flange absorbs central micro-dinks | While stationary (`|v| < 2`), reduces incoming central impulse (`|hitT - 0.5| < 0.2`) by `8% / 12% / 16%` | Target extreme tips (`contactT` near `0.05/0.95`) for massive leverage |
| `trimax` | **Rail-Glide Bank** | Broad triangular contact rail aligns cleanly against flat bumpers | Obstacle rebounds (`scale` / `eraser`) retain `+10% / +14% / +18%` tangential speed with reduced scatter | Force fights into open space away from bumpers |
| `maxtip` | **Extended Lever** | Long barrel maximizes tip velocity (`v + ω × r`) on whip shots | Off-center flicks (`|contactT - 0.5| ≥ 0.30`) boost rotational whip coupling (`+8% / +12% / +16%`) | Strike its long exposed rear tail near the lip |
| `sparkle` | **Resonance Ping** | Rigid glitter polycarbonate shell minimizes deformation | First obstacle bounce per flick gets `+0.08 / +0.12 / +0.16` restitution boost | High COR rebounds wildly toward your own edge |
| `hero` | **Capillary Spill** | Heavy brass nib + real liquid fountain ink discharge | Heavy collision (`impulse > 220`) drops an ink blot beneath the struck pen (`mult: 0.72 / 0.68 / 0.64`, 2 turns, max 2 live smears) | Hit its light rear cap to swing the heavy nib off-axis |

### 3.4 Lv.4 Trade-Off Tuning Archetypes (Zero Free Stat Bloat)
At **Lv.4**, every pen unlocks **2 mutually exclusive tuning profiles** (switchable in Geometry Box before Ladder matches; disabled in Common Ground where everyone runs **Neutral**):
- **Archetype A — Tip-Whip / Striker:** Shifts `comOffset` slightly toward nib (`-0.25 cm`), `+4%` `maxSpeed`, `-4%` `mass` (faster snipes & bigger spin torque, lighter anchor).
- **Archetype B — Anchor / Pusher:** Shifts `comOffset` slightly toward clip (`+0.25 cm`), `+5%` `mass`, `-3.5%` `maxSpeed`, `+5%` `rollGrip` (stronger momentum shoves & edge holding, shorter max reach).

*(Both archetypes preserve the pen's kinetic energy ceiling cleanly!)*

---

## 4. 5-Chapter Story Mode: *"Last Bench Chronicles"*

Played straight from the Corridor menu (**Story Mode** button). Each chapter uses 1 of the 5 school desks, has a skippable 2-line chalkboard intro/outro beat, progressive rules, and real unlocks:

| Chapter | Title | Desk | Rival & Pen | Twist / Rules | Unlock Reward |
|---|---|---|---|---|---|
| **Ch. 1** | *Period 6 Begins* | `teak` | **Golu** (`stick10`, Lv.1) | Opening cap on · Bo3 | Unlocks **Gripper** + Ch. 2 |
| **Ch. 2** | *The Whispering Shelf* | `library` | **Pinky** (`gel`, Lv.2) | Center green felt runner slows wild shots | Unlocks **Gel Add** + Ch. 3 |
| **Ch. 3** | *Mid-Term Exam Hall* | `exam` | **Bunty** (`trimax`, Lv.2) | 15cm steel scale + **Period 6 (12s turn clock)** | Unlocks **Trimax Tank** + Ch. 4 |
| **Ch. 4** | *After-School Lab* | `lab` | **Monitor** (`gripper`, Lv.3) | Granite slab + chalk dust + **No Metal** strict | Unlocks **Max-Tip Sniper** + Ch. 5A |
| **Ch. 5A** | *Nephew's Challenge* | `monsoon` | **Sir's Nephew** (`metal`, Lv.3) | Rain slick edges; `noMetal` suspended! | Unlocks **Steel Clone** + Ch. 5B |
| **Ch. 5B** | *The Head Boy* (Finale) | `monsoon` | **Aarav** (`hero`, Lv.4 Anchor) | **Bo5** finale, wet edges + eraser bumper | Unlocks **Hero Fountain** + *Bench Legend* crest |

*(Chalkboard Drills still award `Max-Tip Sniper` at 5★ as an alternate path; Recess Gauntlet Wave 3 still unlocks `Sparkle Neon`.)*

---

## 5. Dual-Queue Online PvP Battleground Architecture

### 5.1 Shared Pure Engine Boundary (`src/core/` contract)
Milestone 1 keeps all simulation modules (`src/pens/`, `src/desks/`, `src/physics/`, `src/match/`, `src/protocol/`) **100% DOM-free and deterministic**. Define `src/protocol/pvp.ts` with the exact wire types Milestone 2's WebSocket server will speak:
- `QueueType = "ladder" | "common"`
- `PlayerLoadout = { penId: string; level: PenLevel; archetype: PenArchetypeId }`
- `ClientMsg`: `JOIN_QUEUE`, `LEAVE_QUEUE`, `READY`, `SUBMIT_SHOT { matchId, turnSeq, cmd: ShotCommand }`, `FORFEIT`
- `ServerMsg`: `QUEUED`, `MATCH_FOUND { matchId, arenaId, rules, queue, seed, opponent, bracket }`, `TURN_STATE`, `SHOT_RESOLVED { turnSeq, cmd, events, snapshot, activeMsDelta }`, `MATCH_OVER { winner, mmrDelta, activeMsAwarded }`

### 5.2 Queue Rules & Matchmaking
| Feature | Ladder Battleground (`"ladder"`) | Common Ground (`"common"`) |
|---|---|---|
| **Pen Selection** | Any owned pen | **All 10 pens open to everyone** |
| **Pen Level** | Your real **server-verified** `Lv.1–Lv.5` | Strictly normalized to **Lv.3 Neutral** |
| **Lv.4 Archetype** | Enabled if unlocked | Locked to Neutral |
| **Matchmaking** | **MMR + Pen Level Bracket** (`[1–2]`, `[3]`, `[4–5]`; widens gracefully after 15s wait with transparent badge) | **MMR / Casual Skill Rating** (or private friend room code!) |
| **Progression** | Awards **Ladder MMR** + **active play-time XP** | Awards **active play-time XP** (so friendly play still levels your real pens!) — zero Ladder MMR swing |
| **Ruleset** | Rotating desks (`teak`, `exam`, `lab`, `library`, `monsoon`), Bo3, `periodSix` optional 12s clock, `noMetal` weeklies | Player/room selects desk (defaults to `teak` pure wood), Bo3, `openingCap` |

### 5.3 Milestone 1 UI Entry
In Milestone 1 (before the Milestone 2 server is deployed), the **Corridor menu** exposes the clean **"Online Battleground"** card showing both queues (**Ladder (Real Pen)** & **Common Ground (Lv.3 Equal)**) with your live bracket preview, your pen's Lv/Archetype summary, and an honest **"Server coming in Milestone 2 · Practice Common Ground vs Bot"** action so there are **zero fake online lobbies, zero simulated players, and zero dead buttons**.

### 5.4 Milestone 2 Hosting Sketch (To Be Finalized When Starting M2)
- Authoritative TypeScript WebSocket match rooms (Cloudflare Workers Durable Objects or Node + `ws` on Fly/Render) importing `src/physics/`, `src/pens/`, `src/desks/`, `src/match/`, and `src/protocol/` verbatim.
- Guest session tokens + optional sign-in, PostgreSQL/SQLite persistence for `mmr`, `penPlayMs`, `owned`, `archetype`, and anti-abuse rate limits.

---

## 6. Key Risks & Mitigations
1. **Unfair ink smear clutter (`gel`, `hero`):** Cap `dynamicZones` at **2 live smears per desk** (FIFO eviction) and expire after **2 turns** so desks never turn into frictionless skating rinks.
2. **Preview desync (`simulatePreview` vs real match):** Both execute identical `stepWorld` + ability hooks + `dynamicZones` clone — zero separate preview formulas.
3. **Legacy `localStorage` breakage on upgrade:** `migrateV1` silently drops old `mods` keys, maps positive `penXp` into initial `penPlayMs` (e.g., `min(penXp * 30_000, 1_800_000)` capped at 30 min so old saves don't jump straight to Lv.5), and initializes `story`, `penArchetype`, and `onlineQueuePref` safely.
4. **Bundle size budget (`< 90 kB` gzip):** All additions are pure compact TypeScript & Canvas vector art (currently `40.82 kB` gzip; projected `~48–54 kB` gzip).
5. **Single-player fun & anti-grind:** First-time Story clears grant `+5 min` credit + pen unlocks so players experience Lv.2 abilities in the very first sitting rather than hitting a dry grind wall.

---

## 7. Success Criteria (Milestone 1)
- Zero references to `Mods`, `tape`, `doubleCap`, `coin`, `rubber`, `extraRefill`, `originalOnly`, or `visibleCheat` in active `src/` code.
- All 10 pens resolve deterministically through `resolvePenSpec(base, level, archetype)` and sit inside the balanced energy envelope at Lv.3.
- All 10 signature abilities fire accurately inside `stepWorld` and `simulatePreview`, with dedicated Vitest physics tests proving each mechanic and its counter/bounds.
- All 6 Story Mode encounters (`1, 2, 3, 4, 5A, 5B`) are playable end-to-end with unlock persistence and `+5 min` first-clear credit.
- Common Ground mode (vs bot or Pass & Play) normalizes both fighters to Lv.3 Neutral with all 10 pens unlocked; Ladder practice/bot uses your real earned Pen Level & Archetype.
- `src/protocol/pvp.ts` defines the complete Milestone 2 wire contract cleanly with zero DOM imports in core simulation modules.
- All Vitest tests, `tsc --noEmit`, `npm run build` (`< 90 kB` JS gzip), and Playwright E2E tests pass 100%.
