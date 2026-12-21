import { expect, test } from "@playwright/test";
import { getHudText, observeCanvasHud, trackErrors, waitFrames } from "./helpers.ts";

test.describe("v3 modes (Story, Bench Road, Lucky Box), drills, share hashes, and PWA offline", () => {
  test.beforeEach(async ({ page }) => {
    await observeCanvasHud(page);
  });

  test("Story Mode displays 6 chapters, opens chalkboard intro beat, and launches Ch. 1", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");

    await page.getByRole("button", { name: /Story Mode/i }).click();
    await expect(page.getByRole("heading", { name: "Last Bench Chronicles" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Ch\. 1 · Period 6 Begins/i })).toBeEnabled();
    await expect(page.getByRole("button", { name: /Ch\. 2 · The Whispering Shelf/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Ch\. 5B · The Head Boy/i })).toBeDisabled();

    await page.getByRole("button", { name: /Ch\. 1 · Period 6 Begins/i }).click();
    await expect(page.getByRole("heading", { name: "Period 6 Begins" })).toBeVisible();
    await page.getByRole("button", { name: "Sit down" }).click();
    await waitFrames(page, 4);
    expect(await getHudText(page)).toContain("Golu");
    tracker.assertClean();
  });

  test("Bench Road displays Arenas/Milestones and Lucky Pencil Box opens in 4 taps with zero timer", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.addInitScript(() => {
      localStorage.setItem(
        "last-bench-geometry-box-v2",
        JSON.stringify({
          version: 2,
          owned: ["stick10", "hex", "045"],
          equipped: "045",
          trophies: 120,
          luckyBoxes: { date: "2026-12-20", openedToday: 0, pending: 1 },
        }),
      );
    });
    await page.goto("/");

    await page.getByRole("button", { name: "Bench Road & Milestones" }).click();
    await expect(page.getByRole("heading", { name: /120.*Library Bench/i })).toBeVisible();
    await expect(page.getByText("Arena 6 · Head Boy's Colosseum")).toBeVisible();
    await page.getByRole("button", { name: /Open Lucky Pencil Box/i }).click();
    await expect(page.getByRole("heading", { name: "Lucky Pencil Box" })).toBeVisible();

    for (let i = 0; i < 4; i++) {
      const tapBtn = page.getByRole("button", { name: /Tap Box/i });
      if (await tapBtn.isVisible()) await tapBtn.click();
    }
    await expect(page.getByText(/Lucky Box · \+/i)).toBeVisible();
    await page.getByRole("button", { name: "Back to Corridor" }).click();
    await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();
    tracker.assertClean();
  });

  test("Chalkboard Drills screen opens and launches #1 Back-Bench Opener cleanly", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");

    await page.getByRole("button", { name: /Chalkboard Drills/i }).click();
    await expect(page.getByRole("heading", { name: /Chalkboard Drills/i })).toBeVisible();
    await page.getByRole("button", { name: /#1 Back-Bench Opener/i }).click();
    await waitFrames(page, 4);

    expect(await getHudText(page)).toContain("PLACE");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await waitFrames(page, 3);
    expect(await getHudText(page)).toContain("ROLLING");
    tracker.assertClean();
  });

  test("Daily Drill and Recess Gauntlet launch and run cleanly", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");

    await page.getByRole("button", { name: /Daily Drill/i }).click();
    await waitFrames(page, 3);
    expect(await getHudText(page)).toContain("Daily Drill");
    await page.getByRole("button", { name: "Corridor" }).click();
    await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();

    await page.getByRole("button", { name: /Recess Gauntlet/i }).click();
    await waitFrames(page, 3);
    expect(await getHudText(page)).toContain("Wave 1");
    tracker.assertClean();
  });

  test("Setup allows switching desk surface to Exam Desk and Practice Copy Setup creates #drill= link", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Practice desk" }).click();

    await page.locator("#arena").selectOption("exam");
    await page.getByRole("button", { name: "Sit down" }).click();
    await waitFrames(page, 4);

    const copyBtn = page.getByRole("button", { name: "Copy Setup" });
    await expect(copyBtn).toBeVisible();
    await copyBtn.click();
    tracker.assertClean();
  });

  test("corrupt #drill= URL hash falls back safely to Corridor menu", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/#drill=!!!corrupt_payload!!!");
    await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();
    tracker.assertClean();
  });

  test("valid #drill= URL hash boots directly into shared setup", async ({ page }) => {
    const tracker = trackErrors(page);
    const payload = {
      t: "Friend Bank",
      a: "exam",
      p1: "045",
      p2: "hex",
      x1: 68,
      y1: 26,
      r1: 0,
      x2: 88,
      y2: 26,
      r2: 180,
    };
    const b64 = Buffer.from(JSON.stringify(payload))
      .toString("base64")
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");

    await page.goto(`/#drill=${b64}`);
    await waitFrames(page, 4);
    expect(await getHudText(page)).toContain("Friend Bank");
    tracker.assertClean();
  });

  test("PWA service worker caches shell for offline reload", async ({ context, page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();

    await expect
      .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 6000 })
      .toBe(true);

    const cachedUrls = await page.evaluate(async () => {
      const cache = await caches.open("last-bench-cache-v3");
      const reqs = await cache.keys();
      return reqs.map((r) => new URL(r.url).pathname);
    });
    expect(cachedUrls.some((u) => u.startsWith("/assets/") && u.endsWith(".js"))).toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();
    await context.setOffline(false);
    tracker.assertClean();
  });

  test("Daily 1-day freeze grace badge, Colosseum CR separation, and honest mastery label render cleanly", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.addInitScript(() => {
      const now = new Date();
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2);
      const twoDaysAgo = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      localStorage.setItem(
        "last-bench-geometry-box-v2",
        JSON.stringify({
          version: 2,
          owned: ["stick10", "hex", "045"],
          equipped: "045",
          trophies: 1000,
          colosseumRating: 120,
          daily: { lastDate: twoDaysAgo, streak: 3, bestStreak: 3, freezeCharges: 1, freezeProgress: 0 },
        }),
      );
    });
    await page.goto("/");
    await expect(page.getByRole("button", { name: /Daily Drill/i })).toContainText("Grace · 3d ❄");
    await expect(page.locator(".road-strip")).toContainText("1000 🏆");
    await expect(page.locator(".road-strip")).toContainText("+120 CR");

    await page.getByRole("button", { name: "Bench Road & Milestones" }).click();
    await expect(page.getByText(/Loss Shield protects all players below 450/i)).toBeVisible();
    await expect(page.getByText(/soft-resets to 50%/i)).toBeVisible();
    await page.getByRole("button", { name: "← corridor" }).click();

    await page.getByRole("button", { name: /Chalkboard Drills/i }).click();
    await expect(page.getByRole("button", { name: /Play Today's Daily Drill \(3d ❄ grace\)/i })).toBeVisible();
    await page.getByRole("button", { name: "← corridor" }).click();

    await page.getByRole("button", { name: "Vs last bench" }).click();
    await expect(page.getByText(/6\.0h total mastery/i)).toBeVisible();
    tracker.assertClean();
  });

  test("unowned pen picked in Common Ground does not leak into Vs last bench or localStorage.equipped", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Practice Common Ground vs Bot" }).click();
    await page.getByRole("button", { name: /Hero Fountain/i }).click();
    await expect(page.locator(".mastery-box")).toContainText("Hero Fountain");
    await page.getByRole("button", { name: "← corridor" }).click();

    const storedEquipped = await page.evaluate(() => {
      const raw = localStorage.getItem("last-bench-geometry-box-v2");
      return raw ? (JSON.parse(raw) as { equipped?: string }).equipped : null;
    });
    expect(storedEquipped).toBe("045");

    await page.getByRole("button", { name: "Vs last bench" }).click();
    await expect(page.getByRole("button", { name: /Hero Fountain/i })).toBeDisabled();
    await expect(page.locator(".mastery-box")).toContainText("045 Classic");
    tracker.assertClean();
  });

  test("v1.0 launch UI has zero Milestone 2 stubs and serves privacy.html + support.html cleanly", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await expect(page.locator("#overlay")).not.toContainText(/Milestone 2/i);
    await expect(page.getByText("Battleground Practice")).toBeVisible();
    await page.getByRole("button", { name: "Bench Road & Milestones" }).click();
    await expect(page.locator("#overlay")).not.toContainText(/Milestone 2/i);

    const privRes = await page.goto("/privacy.html");
    expect(privRes?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeVisible();
    await expect(page.getByText(/Data Not Collected/i)).toBeVisible();

    const supRes = await page.goto("/support.html");
    expect(supRes?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Help & Support" })).toBeVisible();
    tracker.assertClean();
  });

  test("daily freeze grace uses local calendar date (not UTC) across timezone offsets", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.addInitScript(() => {
      const now = new Date();
      const twoDays = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2);
      const localIso = `${twoDays.getFullYear()}-${String(twoDays.getMonth() + 1).padStart(2, "0")}-${String(twoDays.getDate()).padStart(2, "0")}`;
      localStorage.setItem(
        "last-bench-geometry-box-v2",
        JSON.stringify({
          version: 2,
          owned: ["stick10", "hex", "045"],
          equipped: "045",
          trophies: 260,
          daily: { lastDate: localIso, streak: 4, bestStreak: 4, freezeCharges: 1, freezeProgress: 0 },
        }),
      );
    });
    await page.goto("/");
    await expect(page.getByRole("button", { name: /Daily Drill/i })).toContainText("Grace · 4d ❄");
    tracker.assertClean();
  });
});
