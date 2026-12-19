import { expect, test } from "@playwright/test";
import { getHudText, observeCanvasHud, parseHudNumber, trackErrors, waitFrames } from "./helpers.ts";

test.describe("Keyboard interactions", () => {
  test.beforeEach(async ({ page }) => {
    await observeCanvasHud(page);
  });

  test("WASD moves pen in place mode without entering aim or producing NaN", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 4);

    const before = await getHudText(page);
    expect(before).toContain("PLACE");
    expect(before).not.toContain("NaN");

    await page.keyboard.down("w");
    await page.waitForTimeout(150);
    await page.keyboard.up("w");
    await page.keyboard.down("d");
    await page.waitForTimeout(150);
    await page.keyboard.up("d");
    await waitFrames(page, 3);

    const after = await getHudText(page);
    expect(after).toContain("PLACE");
    expect(after).not.toContain("NaN");
    tracker.assertClean();
  });

  test("Q/E yaw, Z/X/C contact presets, and [ / ] nudges work accurately", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 3);

    await page.keyboard.press("z");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("contact 8%");

    await page.keyboard.press("c");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("contact 92%");

    await page.keyboard.press("x");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("contact 50%");

    await page.keyboard.press("]");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("contact 54%");

    await page.keyboard.press("[");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("contact 50%");

    await page.keyboard.press("e");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("yaw 0.25°");

    await page.keyboard.down("Shift");
    await page.keyboard.press("e");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("step 0.10°");
    expect(await getHudText(page)).toContain("assist off");
    await page.keyboard.up("Shift");
    tracker.assertClean();
  });

  test("Tab enters/cancels aim, ArrowRight steps past assist cone without lockup", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 3);

    await page.keyboard.press("Tab");
    await waitFrames(page, 2);
    let hud = await getHudText(page);
    expect(hud).toContain("AIM");
    const startAim = parseHudNumber(hud, "aim")!;

    // Tap ArrowRight 10 times — must advance smoothly past 1.5° without softAim pulling back
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("ArrowRight");
    }
    await waitFrames(page, 2);
    hud = await getHudText(page);
    const endAim = parseHudNumber(hud, "aim")!;
    expect(endAim).toBeGreaterThan(startAim + 2);

    // Esc cancels back to PLACE
    await page.keyboard.press("Escape");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("PLACE");
    tracker.assertClean();
  });

  test("1-5 power notches obey opening cap and Ctrl+1 does not enter aim", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 3);

    // Ctrl+1 must NOT enter aim
    await page.keyboard.press("Control+1");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("PLACE");

    // 1 -> 20%
    await page.keyboard.press("1");
    await waitFrames(page, 2);
    let hud = await getHudText(page);
    expect(hud).toContain("AIM");
    expect(hud).toContain("power 20%");

    // 5 -> capped at 42% on opening flick
    await page.keyboard.press("5");
    await waitFrames(page, 2);
    hud = await getHudText(page);
    expect(hud).toContain("power 42%");
    expect(hud).toContain("opening cap");
    tracker.assertClean();
  });

  test("V toggles assist, M toggles mute and persists, R resets practice desk", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 3);

    expect(await getHudText(page)).toContain("assist on");
    await page.keyboard.press("v");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("assist off");

    await expect(page.getByRole("button", { name: "Sound: On" })).toBeVisible();
    await page.keyboard.press("m");
    await expect(page.getByRole("button", { name: "Sound: Off" })).toBeVisible();

    // Reload preserves muted setting
    await page.reload();
    await expect(page.getByRole("button", { name: "Sound: Off" })).toBeVisible();

    // Shift pen then press R to reset
    await page.keyboard.press("c");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("contact 92%");
    await page.keyboard.press("r");
    await waitFrames(page, 3);
    expect(await getHudText(page)).toContain("contact 50%");
    tracker.assertClean();
  });

  test("Hold Space charges and release fires the shot", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 3);

    await page.keyboard.down("Space");
    await waitFrames(page, 10);
    const chargingHud = await getHudText(page);
    expect(chargingHud).toContain("CHARGE");

    await page.keyboard.up("Space");
    await waitFrames(page, 3);
    const rollingHud = await getHudText(page);
    expect(rollingHud).toContain("ROLLING");
    tracker.assertClean();
  });

  test("Enter enters aim and second Enter fires locked shot", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 3);

    await page.keyboard.press("Enter");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("AIM");

    await page.keyboard.press("Enter");
    await waitFrames(page, 3);
    expect(await getHudText(page)).toContain("ROLLING");
    tracker.assertClean();
  });

  test("window blur clears stuck Space charge without firing", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 3);

    await page.keyboard.down("Space");
    await waitFrames(page, 6);
    expect(await getHudText(page)).toContain("CHARGE");

    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.keyboard.up("Space");
    await waitFrames(page, 3);
    // Must stay in AIM (not ROLLING) because blur cleared charging
    expect(await getHudText(page)).not.toContain("ROLLING");
    tracker.assertClean();
  });
});
