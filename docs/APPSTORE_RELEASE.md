# Last Bench — App Store Release Guide (v3)

## Honest Build Status (Windows Host)
- **Production Web / PWA Build (`dist/`):** Built and verified locally (`tsc`, `vite build`, Vitest, Playwright E2E).
- **Signed iOS `.ipa` for Apple App Store:** **NOT compiled or signed locally** because this workstation runs Windows (no macOS Xcode toolchain, provisioning profiles, or Apple Developer Program signing certificates).
- **Ready-to-Build Pipeline:** `codemagic.yaml` now includes the tag-triggered `ios-appstore-release` macOS M2 workflow (`v*`), paired with `capacitor.config.json`, `ios-meta/AppIcon-1024.png` (1024×1024 opaque RGB, zero alpha), PWA/iOS icons in `public/`, and `ios-meta/PrivacyInfo.xcprivacy`.

## Steps to Produce & Submit the Signed `.ipa`
1. **Apple Developer & App Store Connect Setup**
   - Register your final Bundle ID (replace `com.lastbench.penfight` in `capacitor.config.json` and `codemagic.yaml` if using a different App ID).
   - Create the app record in App Store Connect and note its numeric **App ID**.
2. **Codemagic Secrets & Integration**
   - Connect your App Store Connect API key in Codemagic under **Team Settings → Integrations** named `app_store_connect_key` (or update `integrations.app_store_connect` in `codemagic.yaml`).
   - Upload or enable automatic iOS App Store signing for the matching Bundle ID. (`submit_to_testflight: true` reads the Bundle ID directly from the signed `.ipa`; only add `APP_STORE_CONNECT_APP_ID` in a Codemagic Environment Variable Group if adding a CLI build-number lookup step.)
3. **Verify PrivacyInfo Linkage in Xcode (First Run)**
   - Ensure `PrivacyInfo.xcprivacy` is listed inside the `App` target's **Copy Bundle Resources** phase before final App Store submission. (Capacitor 7 templates may require checking this once when committing the generated `ios/` directory.)
4. **Trigger Release Build**
   ```bash
   git tag v3.0.0
   git push origin v3.0.0
   ```
   Codemagic executes `ios-appstore-release` on `mac_mini_m2`: runs `npm ci`, `npm test`, `npm run build`, syncs Capacitor 7 iOS, copies icon + privacy manifest, signs via App Store provisioning profile, archives `.ipa`, and uploads directly to TestFlight.

## App Store Connect Listing Metadata (Draft)
- **Name:** Last Bench: Pen Fight
- **Subtitle:** School Desk Physics Duels
- **Primary Category:** Games → Arcade (Secondary: Action / Board)
- **Age Rating:** 4+ (no violence, no gambling, no UGC, no ads)
- **Keywords:** pen fight,school desk,physics,duel,arcade,indian nostalgia,bench,flick,skill game
- **Privacy Nutrition Label:** **Data Not Collected** (`NSPrivacyTracking = false`, local `UserDefaults`/WebView storage only — `CA92.1`).
- **Description:**
  Relive Class 8-B's legendary last-bench pen fights — rebuilt with deterministic rigid-body physics, pure stock pens, and zero pay-to-win shortcuts.
  - **10 Authentic Pens & Classical Physics Abilities:** From the feather-light Stick 10 (*Skip-Skid*) and flat Hex Pencil (*Splinter Guard*) to the triangular Trimax Tank (*Rail-Glide Bank*) and brass-nib Hero Fountain (*Capillary Spill*).
  - **Earned Mastery Levels (Lv.1–Lv.5):** Level pens through active play time inside a fair, energy-bounded envelope with Lv.4 trade-off tuning archetypes (*Striker* vs *Anchor*).
  - **Last Bench Chronicles (Story Mode):** Battle 6 iconic schoolyard rivals across 5 desks — ending with Head Boy Aarav.
  - **Bench Road & Lucky Pencil Boxes:** Climb from Classic Teak to Head Boy's Colosseum with Trophy Gates that protect every unlocked arena and zero chest wait timers.
  - **Common Ground & Ladder:** Practice the equalized Lv.3 Neutral skill cap with all 10 pens unlocked, or bring your real mastery pen onto the Ladder.
  - **15 Chalkboard Drills, Daily Seeded Drill & Recess Gauntlet:** Play solo, Pass & Play (auto-flip or tabletop face-off), or share custom `#drill=` challenges.
  - *Note: Real-time online WebSocket matchmaking is slated for Milestone 2.*

## Milestone 2 Roadmap (Online PvP Server)
- Deploy authoritative WebSocket match rooms speaking `src/protocol/pvp.ts` verbatim (importing `src/physics/`, `src/pens/`, `src/desks/`, `src/match/` unmodified).
- Add authenticated guest/Apple Sign-In sessions, server-verified `penPlayMs` accounting (distinct from `penBonusMs`), explicit `isBot` labeling, MMR + bracket matchmaking, and global Colosseum seasonal leaderboards (`0.5×` multiplier soft reset on excess rating above `1000 🏆`).
