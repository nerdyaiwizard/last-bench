# Last Bench — Final Production Build & App Store Launch Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` (or `superpowers:subagent-driven-development`) to execute tasks sequentially with TDD and evidence gates. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Take `last-bench` from `refactor/core-feel-v2` (`72556fc`, verified web/PWA v3 Milestone 1) to a **rejection-proof Apple App Store v1.0 production build** (with zero stubbed screens, proper iOS privacy/icon/resource linkage, live Privacy & Support pages, native Capacitor polish, and automated ASC submission) followed by a clean **v1.1 authoritative online PvP battleground**.

**Architecture:** Two-release Product Owner sequence grounded in the live repository:
- **Release 1.0 (Ship First — Offline-First Native iOS + Production Web/PWA):** Harden the verified deterministic game core (`src/`), strip any `"Coming Soon"` UI stubs (Guideline 2.1/2.2), wire Capacitor 7 native iOS safety (SW guard on native scheme, haptics, `PrivacyInfo.xcprivacy` PBX linkage, verified `AppIcon-1024.png` slot, iPhone-only vs universal screenshots), host static `privacy.html` & `support.html`, merge `refactor/core-feel-v2` → `main`, capture real App Store screenshots via Playwright, and ship via Codemagic macOS M2 + ASC REST API (`ES256` JWT).
- **Release 1.1 (Milestone 2 — Real Authoritative Online PvP Battleground):** Deploy a stateful WebSocket server importing `src/physics/`, `src/pens/`, `src/desks/`, `src/match/`, and `src/protocol/pvp.ts` verbatim, backed by guest tokens + Sign in with Apple (Guideline 4.8) + in-app account deletion (Guideline 5.1.1(v)), server-verified `penPlayMs`/`mmr`/`colosseumRating`, and Dual Queues (**Ladder** + **Common Ground**).

**Tech Stack:** TypeScript 7, Vite 8, Canvas 2D, Vitest 5, Playwright 1.66, Capacitor 7 (iOS WKWebView), Codemagic (`mac_mini_m2`), App Store Connect REST API (`ES256`), Cloudflare Workers Durable Objects or Node `ws` (v1.1).

**Spec:** [2026-12-20-story-pen-levels-pvp-design.md](../../superpowers/specs/2026-12-20-story-pen-levels-pvp-design.md) · [APPSTORE_RELEASE.md](../../APPSTORE_RELEASE.md)

## Global Constraints
- Zero ads, zero untrusted third-party scripts, zero pay-to-win shortcuts, permanent **Lv.5** cap, **Common Ground** (`Lv.3 Neutral`, all 10 pens open) unlocked Day 1.
- Production JS bundle stays `< 90 kB` gzipped (currently `53.4 kB` Node `zlib` gzip / `53.64 kB` Vite gzip at `72556fc`).
- Zero fake multiplayer lobbies, zero disguised bots (`isBot` always explicit), zero `"Coming Soon"` primary buttons in App Store binary (Guideline 2.1).
- Deterministic simulation modules (`src/physics`, `src/match`, `src/pens`, `src/desks`, `src/protocol`) remain 100% DOM-free and `Date.now()`/`Math.random()`-free.
- All release gates (`tests`, `typecheck`, `build`, `e2e`) must exit `0` via `discover_skills.py --mark-gate --run` after final edits.
- Host constraint: Windows workstation cannot compile/sign `.ipa` locally — Xcode archive, `pbxproj` verification, and TestFlight upload execute on Codemagic `mac_mini_m2` (tag `v*`).

## Review Focus (Top 5 Production / App Store Failure Modes)
1. **`PrivacyInfo.xcprivacy` copied to disk but omitted from `.ipa` bundle (ITMS-91053):** `codemagic.yaml` currently only runs `cp`, never adding `PBXBuildFile` + `PBXFileReference` to `ios/App/App.xcodeproj/project.pbxproj`.
2. **`AppIcon` filename mismatch in Capacitor 7 (`ITMS-90022/90023`):** `codemagic.yaml` overwrites `AppIcon-512@2x.png`; verify `Contents.json` actually references that exact filename and no alpha channel exists.
3. **Guideline 2.1 / 4.2 / 4.8 / 5.1.1(v) App Store rejections:** Stubbed `"Milestone 2"` online copy, missing native haptics/SW bypass under `capacitor://`, missing live HTTPS `privacy.html` & `support.html` URLs, or missing Sign in with Apple / account deletion once v1.1 accounts launch.
4. **Silent client date/season bugs on long-lived mobile WebViews:** `todayIsoDate()` rolls over at UTC midnight (`05:30 IST`), and `save.seasonId` only checks rollover inside `migrateV1()` on cold load rather than foreground resume (`visibilitychange`).
5. **Unverified result overlays in browser E2E:** Story replay zero-trophy message, `Loss Shield <450` notice, `lossStreak >= 2` warm-up nudge, and `tr.unlockedMilestones` toast have unit tests but zero full match-completion Playwright assertions yet.

---

## Release 1.0 — App Store & Production Web/PWA Launch

### Phase A: Code Hardening, Compliance Pages & E2E Coverage

#### Task 1: Native-Safe Service Worker + Local-Day & Live Season Rollover
**Files:**
- Modify: `src/main.ts`
- Modify: `src/modes/daily.ts:10-12`
- Modify: `src/app/game.ts` (`visibilitychange` / menu render rollover check)
- Test: `tests/v3-systems.test.ts`

- [ ] Guard `navigator.serviceWorker.register(...)` in `src/main.ts` so native Capacitor builds (`(window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()`) skip SW registration (avoids `capacitor://` errors and stale update traps; native WebView already serves assets from the app bundle).
- [ ] Switch `todayIsoDate(now = new Date())` in `src/modes/daily.ts` to local calendar date (`YYYY-MM-DD` using `getFullYear`, `getMonth + 1`, `getDate`) so Daily Drills, Lucky Boxes, and streak freeze grace roll over at local midnight instead of UTC (`05:30 IST`).
- [ ] Add a pure `syncSeasonRollover(save, nowMs)` helper called both in `migrateV1()` and when the app resumes (`visibilitychange` / `menu()`) so a phone left open across a 28-day Colosseum boundary rolls cleanly.
- [ ] Write unit tests in `tests/v3-systems.test.ts` pinning non-UTC midnight rollover and mid-session season rollover (`colosseumRating` → `Math.floor(r * 0.5)`).
- [ ] Run `npx vitest run tests/v3-systems.test.ts` (expect PASS) and commit.

#### Task 2: App Store Guideline 2.1 Copy Audit + Static Legal/Support Pages
**Files:**
- Modify: `src/ui/screens.ts` (Online Battleground / launch-screen copy)
- Create: `public/privacy.html` (static zero-tracking, `CA92.1` local storage privacy policy)
- Create: `public/support.html` (static FAQ, rules, bug-report contact, version info)
- Modify: `public/sw.js` (add `/privacy.html`, `/support.html` to `SHELL_URLS` / `MUTABLE_PATHS` if offline access desired)
- Modify: `docs/APPSTORE_RELEASE.md` (reference live HTTPS URLs to set in ASC)

- [ ] Replace any `"Coming in Milestone 2"` / stubbed `"Join Queue"` button copy in the v1.0 launch UI so every visible button opens a real playable mode today (e.g., *Common Ground (Equal Lv.3 — vs Bot / Pass & Play)* and *Bench Road (Local Ladder — vs Bot)*; keep `src/protocol/pvp.ts` in repo ready for v1.1 behind zero broken UI).
- [ ] Author crisp, branded `public/privacy.html` (matching `NSPrivacyTracking = false`, Data Not Collected, local `localStorage` / `UserDefaults` explanation) and `public/support.html` (gameplay rules, feedback email/GitHub issues URL, reset save instructions).
- [ ] Confirm `npm run build` emits `dist/privacy.html` and `dist/support.html`.
- [ ] Commit.

#### Task 3: Full Match-Completion Playwright E2E Coverage & Screenshot Pipeline
**Files:**
- Modify: `e2e/modes-and-pwa.spec.ts`
- Create: `scripts/capture-appstore-screenshots.mjs` (or `.ts` runnable via Node/Playwright)

- [ ] Add Playwright E2E assertions driving real match completions (using deterministic seeded `localStorage` fixtures):
  1. Story replay win shows zero-trophy replay notice (no trophy inflation).
  2. Loss at `trophies = 260` shows `0 🏆 (Loss Shield <450)`.
  3. Two consecutive losses trigger `lossStreak >= 2` warm-up nudge.
  4. Crossing a Trophy Road milestone displays the unlocked milestone toast/notice.
- [ ] Add a repeatable Playwright screenshot script outputting required App Store Connect portrait PNGs (`1290×2796` for 6.7"/6.9" iPhone class + `1242×2688` fallback) across 5 key scenes: Corridor Menu, Active Flick Sightline, KO Slow-Mo, Story Mode Chapter Map, and Bench Road / Pen Mastery. Verify zero alpha issues before upload.
- [ ] Run `npx playwright test` (expect all green).
- [ ] Commit.

---

### Phase B: Native iOS Packaging & Codemagic Hardening

#### Task 4: Fix `PrivacyInfo.xcprivacy` PBX Linkage, AppIcon Slot Check & Native UX Guards
**Files:**
- Modify: `codemagic.yaml`
- Modify: `capacitor.config.json` (lock version/orientation notes)
- Modify: `src/audio/sfx.ts` (verify iOS silent-mode / first-tap resume edge case)
- Modify: `docs/APPSTORE_RELEASE.md`

- [ ] Update `codemagic.yaml` `ios-appstore-release` script to:
  1. Read `ios/App/App/Assets.xcassets/AppIcon.appiconset/Contents.json` dynamically and copy `ios-meta/AppIcon-1024.png` into the exact declared `1024x1024` filename (fail build immediately if missing or if PNG contains alpha).
  2. Deterministically register `PrivacyInfo.xcprivacy` in `ios/App/App.xcodeproj/project.pbxproj` (via Ruby `xcodeproj` gem bundled with CocoaPods on `mac_mini_m2`!) under the `App` target's `ResourcesBuildPhase` — verifying afterwards with `grep PrivacyInfo.xcprivacy ios/App/App.xcodeproj/project.pbxproj` and inside the built `.ipa` (`unzip -l build/ios/ipa/*.ipa | grep PrivacyInfo.xcprivacy`).
  3. Lock `TARGETED_DEVICE_FAMILY = 1` (iPhone-only for v1.0, eliminating iPad screenshot requirement until iPad layout QA is done) — or generate iPad `2048×2732` screenshots explicitly if shipping Universal.
  4. Lock supported orientations (`Portrait` primary; confirm whether `Landscape` stays enabled for dual-orientation play) and set `ITSAppUsesNonExemptEncryption = false` in `Info.plist` so TestFlight skips manual export-compliance gating every upload!
  5. Bump `CFBundleShortVersionString` to `1.0.0` (while git tag is `v1.0.0` or `v3.0.0`) and `CFBundleVersion` to `${BUILD_NUMBER:-1}`.
- [ ] Verify YAML syntax cleanly and commit.

#### Task 5: Native Haptics & Safe-Area / Overscroll Polish (Guideline 4.2 Quality Bar)
**Files:**
- Modify: `src/audio/sfx.ts` (optional dynamic Capacitor Haptics bridge with graceful Web fallback)
- Modify: `src/style.css` (`-webkit-touch-callout: none`, `-webkit-user-select: none`, `overscroll-behavior: none`)
- Verify: `npm test`, `npx tsc --noEmit`, `npm run build` (`< 90 kB` gzip)

- [ ] Note: Keep `@capacitor/core`, `@capacitor/haptics`, `@capacitor/status-bar` optional/no-save or cleanly bundled (`< 4 kB` gzip overhead) so web/PWA bundle remains well under `90 kB` gzip and `haptic()` triggers crisp Taptic Engine feedback on iPhone where `navigator.vibrate` is unsupported!
- [ ] Add `-webkit-touch-callout: none` & `-webkit-user-select: none` on game stage/touch buttons so long-press pull-back aiming never pops iOS text-selection magnifiers or link callouts.

---

### Phase C: Integration, CI Verification & App Store Connect Submission

#### Task 6: Merge to `main`, Tag Release & Run Codemagic `mac_mini_m2` Build
**Commands / External Prerequisites (User / Credentials Required):**
1. Merge `refactor/core-feel-v2` into `main` (fast-forward or PR with `verify-web` CI green) and push `origin/main`.
2. Deploy `dist/` to live HTTPS host (Vercel / Cloudflare Pages) to obtain live `https://<domain>/privacy.html` and `https://<domain>/support.html`.
3. In Apple Developer & App Store Connect:
   - Register Bundle ID `com.lastbench.penfight`.
   - Create App Store Connect record (**Last Bench: Pen Fight**, SKU, primary language `en-US`, Age Rating `4+`, Privacy Nutrition Label = **Data Not Collected**).
   - Connect API key (`app_store_connect_key`) in Codemagic Team Settings + enable iOS App Store automatic signing.
4. Push release tag (`git tag v1.0.0 && git push origin v1.0.0`) to trigger `ios-appstore-release` on `mac_mini_m2`.
5. Confirm `.ipa` archive log contains `PrivacyInfo.xcprivacy` and valid `1024×1024` opaque icon.

#### Task 7: Automated ASC REST API Verification & Submission (`ES256` JWT)
*(Uses `ios-app-store-automation` workflow — requires ASC API Key ID, Issuer ID, `.p8` private key, and numeric App ID stored in secrets, never committed to git.)*
- [ ] Poll `GET /v1/builds` until target `build_number` reaches `processingState = VALID` (10–25 min after upload).
- [ ] Populate `en-US` App Store version metadata (`description`, `keywords`, `subtitle`, `supportUrl`, `privacyPolicyUrl`), attach generated iPhone screenshots, attach TestFlight/release notes, and confirm `ITSAppUsesNonExemptEncryption = false`.
- [ ] Verify build attached to version, confirm no `MISSING_METADATA` errors, and submit to `WAITING_FOR_REVIEW`.
- [ ] Record final submission receipt & smoke-test live TestFlight build on a real iPhone (silent switch, notch/Dynamic Island safe areas, haptic flick feel, background/resume timer pause, offline cold launch).

---

## Release 1.1 — Authoritative Online PvP Battleground (Milestone 2)

*(Execute cleanly after Release 1.0 passes review and builds real player retention.)*

- **Task 8 — Pure Engine Extraction & Authoritative Room Server:** Cloudflare Workers Durable Objects (or Node + `ws`) running `src/physics/`, `src/pens/`, `src/desks/`, `src/match/`, and `src/protocol/pvp.ts` verbatim; one room per match; server validates `ShotCommand` bounds & turn sequence, steps `1/120s`, broadcasts `SHOT_RESOLVED` + `MATCH_OVER`.
- **Task 9 — Identity, Account Deletion & Persistence:** Guest session tokens + Sign in with Apple (Guideline 4.8) + mandatory in-app Account Deletion & data wipe endpoint (Guideline 5.1.1(v)); server DB owns `penPlayMs`, `penBonusMs`, `mmr`, `colosseumRating`, `owned`, and `archetype`.
- **Task 10 — Dual-Queue Matchmaking & Anti-Abuse:**
  - **Ladder Battleground:** MMR + `[1-2] / [3] / [4-5]` bracket widening (`15s` / `30s`), seasonal `0.5×` Colosseum soft reset, rate limits, reconnect grace window (`15s`), explicit `isBot: true` labels if optional practice bots exist.
  - **Common Ground:** Equalized **Lv.3 Neutral** cap, all 10 pens selectable, instant private friend room codes.
- **Task 11 — Release 1.1 Verification & TestFlight Rollout:** WebSocket load/reconnect/desync tests, security hardening review (input fuzzing, replay tampering, token rotation, rate limiting), updated App Store Privacy Nutrition Label (`User ID` / `Game Progress` if Apple Sign-In added), ship v1.1.

---

## Final Gate Sign-Off Criteria (Release 1.0 Pre-Tag)
- [ ] `git status -s` clean on `main` (merged from `refactor/core-feel-v2`).
- [ ] `discover_skills.py --mark-gate tests --gate-status pass --run "npx.cmd vitest run"` exits `0`.
- [ ] `discover_skills.py --mark-gate typecheck --gate-status pass --run "node node_modules/typescript/bin/tsc --noEmit"` exits `0`.
- [ ] `discover_skills.py --mark-gate build --gate-status pass --run "npm.cmd run build"` exits `0` (`dist/assets/*.js < 90 kB` gzip; `dist/privacy.html` & `dist/support.html` present).
- [ ] `discover_skills.py --mark-gate e2e --gate-status pass --run "npx.cmd playwright test"` exits `0`.
- [ ] First macOS `ios-appstore-release` build confirms `PrivacyInfo.xcprivacy` & opaque `1024×1024` icon inside `.ipa`, `processingState=VALID`, and zero `MISSING_METADATA` errors.
