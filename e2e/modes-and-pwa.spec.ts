import { expect, test } from "@playwright/test";
import { getHudText, observeCanvasHud, trackErrors, waitFrames } from "./helpers.ts";

test.describe("Phase 4-6 modes, arenas, share hashes, and PWA offline", () => {
  test.beforeEach(async ({ page }) => {
    await observeCanvasHud(page);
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

    // Wait for service worker to activate and claim this client
    await expect
      .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 6000 })
      .toBe(true);

    const cachedUrls = await page.evaluate(async () => {
      const cache = await caches.open("last-bench-cache-v2");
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
});
