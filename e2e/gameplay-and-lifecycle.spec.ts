import { expect, test } from "@playwright/test";
import { getHudText, observeCanvasHud, trackErrors, waitFrames } from "./helpers.ts";

test.describe("Gameplay loops and lifecycle stability", () => {
  test.beforeEach(async ({ page }) => {
    await observeCanvasHud(page);
  });

  test("Practice desk keeps turn on You after a shot and Reset button restores cleanly", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 3);

    // Fire a gentle shot aimed down (away from parked 045)
    await page.keyboard.press("Tab");
    const downPt = { x: 200, y: 650 };
    await page.mouse.click(downPt.x, downPt.y);
    await page.keyboard.press("1");
    await page.keyboard.press("Enter");
    await waitFrames(page, 3);
    expect(await getHudText(page)).toContain("ROLLING");

    // Wait for shot to settle
    await expect
      .poll(async () => getHudText(page), { timeout: 6000 })
      .toContain("PLACE");
    expect(await getHudText(page)).toContain("▸ You");

    await page.getByRole("button", { name: "Reset" }).click();
    await waitFrames(page, 3);
    expect(await getHudText(page)).toContain("PLACE");
    expect(await getHudText(page)).toContain("0 outs");
    tracker.assertClean();
  });

  test("Pass & Play hands turn from P1 to P2 after settle and rotates desk", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=pass");
    await waitFrames(page, 3);

    expect(await getHudText(page)).toContain("▸ P1");
    await page.keyboard.press("Tab");
    await page.keyboard.press("1");
    await page.mouse.click(220, 620);
    await page.keyboard.press("Enter");

    await expect
      .poll(async () => getHudText(page), { timeout: 6000 })
      .toMatch(/P2 \(L\d+\) ◂/);
    tracker.assertClean();
  });

  test("Vs last bench bot (Golu) autonomously fires back and returns turn to You", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=bot");
    await waitFrames(page, 3);

    await page.keyboard.press("Tab");
    await page.keyboard.press("1");
    await page.mouse.click(240, 620);
    await page.keyboard.press("Enter");

    // Wait for P1 shot to settle, bot to wait ~0.55s and shoot, and turn to come back to You (or round reset)
    await expect
      .poll(
        async () => {
          const hud = await getHudText(page);
          return /Golu \(L\d+\) ◂/.test(hud) || hud.includes("ROLLING");
        },
        { timeout: 6000 },
      )
      .toBe(true);

    // Eventually returns to a playable state with zero errors
    await expect
      .poll(
        async () => {
          const hud = await getHudText(page);
          return hud.includes("▸ You") || (await page.getByRole("heading", { name: /Desk hai tera|Pen gira/i }).isVisible());
        },
        { timeout: 10000 },
      )
      .toBe(true);

    tracker.assertClean();
  });

  test("repeated Menu -> Setup -> Play -> Geometry Box transitions stay leak- and error-free", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");

    for (const mode of ["Practice desk", "Pass & Play", "Vs last bench"]) {
      await page.getByRole("button", { name: mode }).click();
      await page.getByRole("button", { name: "Sit down" }).click();
      await waitFrames(page, 3);
      await page.setViewportSize({ width: 960, height: 540 });
      await waitFrames(page, 2);
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.getByRole("button", { name: "Geometry Box" }).click();
      await page.getByRole("button", { name: "← corridor" }).click();
      await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();
    }

    tracker.assertClean();
  });
});
