# Last Bench — App Store Release Guide (v1.0)

## Honest Build Status (Windows Host)
- **Production Web / PWA Build (`dist/`):** Built and verified locally (`tsc`, `vite build`, Vitest, Playwright E2E), including live static `dist/privacy.html` and `dist/support.html`.
- **Signed iOS `.ipa` for Apple App Store:** **NOT compiled or signed locally** because this workstation runs Windows (no macOS Xcode toolchain, provisioning profiles, or Apple Developer Program signing certificates).
- **Automated macOS Pipeline:** `codemagic.yaml` runs `verify-web` on `main` and `ios-appstore-release` on `v*` tags on `mac_mini_m2`. It scaffolds/syncs Capacitor 7 iOS (`@capacitor/core`, `@capacitor/cli`, `@capacitor/ios`, `@capacitor/haptics`, `@capacitor/status-bar`), dynamically matches the `1024x1024` slot in `Contents.json` (and rejects alpha channels), registers `PrivacyInfo.xcprivacy` inside `project.pbxproj` (`ResourcesBuildPhase`), sets `TARGETED_DEVICE_FAMILY = 1` (iPhone), `MARKETING_VERSION = 1.0.0`, and `ITSAppUsesNonExemptEncryption = false`, archives the signed `.ipa`, and verifies `PrivacyInfo.xcprivacy` is inside the `.ipa` with `unzip -l`.

## Live Account State (Verified)
- **Apple Team ID:** `U43RF68J4D`
- **Bundle ID Registered:** `com.lastbench.penfight` (ID `LZNU9VLSMQ`, platform `IOS`)
- **GitHub Actions Secrets Configured (`nerdyaiwizard/last-bench`):** `APPLE_TEAM_ID`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID`, `APP_STORE_CONNECT_PRIVATE_KEY`
- **CI/Release Runners Ready:**
  - **GitHub Actions (Primary — free on public repo):** `.github/workflows/ios-appstore.yml` (`macos-15`) runs web tests/build, Capacitor 7 sync, opaque icon + `PrivacyInfo.xcprivacy` `pbxproj` linkage, unsigned iOS Simulator compile, signed `.ipa` archive/export (`-allowProvisioningUpdates`), IPA verification, artifact upload, and TestFlight upload via `iTMSTransporter` / `altool`.
  - **Codemagic (Secondary):** `codemagic.yaml` updated to use `app_store_connect: Codemagic Vedic Kundli`.
- **One Manual Apple Portal Step Required:** Apple's ASC REST API v1 does not permit creating brand-new app records programmatically. In **App Store Connect → Apps → `+` New App**, create **Last Bench: Pen Fight** selecting Bundle ID **`com.lastbench.penfight`**, SKU `last-bench-ios-v1`, Primary Language `English (U.S.)` before TestFlight upload will succeed.
1. **Host Privacy & Support Pages (Required HTTPS URLs)**
   - Deploy `dist/` (e.g., Vercel / Cloudflare Pages) so `https://<your-domain>/privacy.html` and `https://<your-domain>/support.html` return HTTP `200`.
2. **Capture App Store Screenshots (1290×2796 iPhone 6.7"/6.9")**
   ```bash
   npm run build
   node scripts/capture-appstore-screenshots.mjs
   ```
   Outputs 5 portrait PNGs into `ios-meta/screenshots/` (Corridor Menu, Story Mode, Bench Road, Active Desk, Aim Sightline).
3. **Apple Developer & App Store Connect Setup**
   - Register your final Bundle ID (replace `com.lastbench.penfight` in `capacitor.config.json` and `codemagic.yaml` if using a different App ID).
   - Create the app record in App Store Connect, fill Privacy Nutrition Label (**Data Not Collected**), set Privacy Policy URL + Support URL, and note its numeric **App ID**.
4. **Codemagic Secrets & Integration**
   - Connect your App Store Connect API key in Codemagic under **Team Settings → Integrations** named `app_store_connect_key`.
   - Enable automatic iOS App Store signing for the matching Bundle ID. (`submit_to_testflight: true` reads the Bundle ID directly from the signed `.ipa`.)
5. **Merge & Trigger Release Build**
   ```bash
   git checkout main
   git merge --ff-only refactor/core-feel-v2
   git push origin main
   git tag v1.0.0
   git push origin v1.0.0
   ```
   Confirm the Codemagic build log prints `Installed opaque 1024x1024 icon at ...` and `Verifying PrivacyInfo.xcprivacy inside ...ipa` with exit `0`.
6. **App Store Review Submission (ASC API / Portal)**
   - Wait for `processingState = VALID` (10–25 min after TestFlight ingestion).
   - Attach the 5 generated screenshots from `ios-meta/screenshots/`, verify `ITSAppUsesNonExemptEncryption = false`, and submit `1.0.0` for review. Smoke-test the TestFlight build on a real iPhone (silent switch, Dynamic Island safe areas, Taptic Engine flick feel, background/resume timer pause, offline cold launch).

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
  - **Common Ground & Ladder Practice:** Play the equalized Lv.3 Neutral skill cap with all 10 pens unlocked, or bring your real mastery pen onto the Ladder.
  - **15 Chalkboard Drills, Daily Seeded Drill & Recess Gauntlet:** Play solo, Pass & Play (auto-flip or tabletop face-off), or share custom `#drill=` challenges.

## Release 1.1 Roadmap (Online PvP Server)
- Deploy authoritative WebSocket match rooms speaking `src/protocol/pvp.ts` verbatim (importing `src/physics/`, `src/pens/`, `src/desks/`, `src/match/` unmodified).
- Add guest session tokens + Sign in with Apple (Guideline 4.8) + in-app Account Deletion (Guideline 5.1.1(v)), server-verified `penPlayMs` accounting (distinct from `penBonusMs`), explicit `isBot` labeling, MMR + bracket matchmaking, and global Colosseum seasonal leaderboards (`0.5×` multiplier soft reset on excess rating above `1000 🏆`).
