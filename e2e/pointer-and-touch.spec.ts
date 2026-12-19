import { expect, test } from "@playwright/test";
import {
  deskToClient,
  getHudText,
  observeCanvasHud,
  parseHudNumber,
  trackErrors,
  waitFrames,
} from "./helpers.ts";

test.describe("Pointer, wheel, touch, HiDPI, and responsive behavior", () => {
  test.beforeEach(async ({ page }) => {
    await observeCanvasHud(page);
  });

  test("clicking empty desk aims TOWARD the clicked point (not 180 deg backwards)", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 4);

    // Click right of the pen (around x=78, y=26 — opponent side) => aim should be ~0°
    const rightPt = await deskToClient(page, 78, 26);
    await page.mouse.click(rightPt.x, rightPt.y);
    await waitFrames(page, 3);
    const hudRight = await getHudText(page);
    expect(hudRight).toContain("AIM");
    const aimRight = parseHudNumber(hudRight, "aim")!;
    expect(aimRight < 15 || aimRight > 345).toBe(true);

    // Click below the pen (x=22, y=46) => aim should point roughly downward (~90°)
    const downPt = await deskToClient(page, 22, 46);
    await page.mouse.click(downPt.x, downPt.y);
    await waitFrames(page, 3);
    const hudDown = await getHudText(page);
    const aimDown = parseHudNumber(hudDown, "aim")!;
    expect(aimDown).toBeGreaterThan(65);
    expect(aimDown).toBeLessThan(115);

    // Right-click cancels aim
    await page.mouse.click(downPt.x, downPt.y, { button: "right" });
    await waitFrames(page, 3);
    expect(await getHudText(page)).toContain("PLACE");
    tracker.assertClean();
  });

  test("dragging the pen barrel places it cleanly without firing a shot", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 4);

    // Pen 0 starts at (22, 26) with comOffset=0.55; grab slightly left of bead on the barrel (~16, 26)
    const start = await deskToClient(page, 16, 26);
    const end = await deskToClient(page, 22, 16);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 6 });
    await page.mouse.up();
    await waitFrames(page, 4);

    expect(await getHudText(page)).toContain("PLACE");
    tracker.assertClean();
  });

  test("pulling the yellow contact bead slingshot-aims and fires on release", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 4);

    // Contact bead at contactT=0.5 is geometric center = pos.x - comOffset (~21.45, 26)
    const bead = await deskToClient(page, 21.45, 26);
    const pull = await deskToClient(page, 8, 26);
    await page.mouse.move(bead.x, bead.y);
    await page.mouse.down();
    await page.mouse.move(pull.x, pull.y, { steps: 6 });
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("AIM");

    await page.mouse.up();
    await waitFrames(page, 3);
    expect(await getHudText(page)).toContain("ROLLING");
    tracker.assertClean();
  });

  test("wheel adjusts yaw while placing and power while aiming", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 3);

    const deskCenter = await deskToClient(page, 50, 26);
    await page.mouse.move(deskCenter.x, deskCenter.y);
    await page.mouse.wheel(0, 120);
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("yaw 0.25°");

    await page.keyboard.press("Tab");
    await page.keyboard.press("2"); // 40%
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("power 40%");

    await page.mouse.wheel(0, 120);
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("power 36%");
    tracker.assertClean();
  });

  test("touch landscape viewport exposes working touch controls and keeps Skip KO disabled", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await observeCanvasHud(page);
    const tracker = trackErrors(page);

    await page.goto("/?play=bot");
    await waitFrames(page, 4);

    const touchBar = page.locator("#touch");
    await expect(touchBar).toBeVisible();
    await expect(touchBar.getByRole("button", { name: "Skip KO" })).toBeDisabled();

    // Assist button syncs .on class with keyboard V
    const assistBtn = touchBar.getByRole("button", { name: "Assist" });
    await expect(assistBtn).toHaveClass(/on/);
    await page.keyboard.press("v");
    await expect(assistBtn).not.toHaveClass(/on/);
    await assistBtn.click();
    await expect(assistBtn).toHaveClass(/on/);

    // Contact preset buttons
    await touchBar.getByRole("button", { name: "C clip" }).click();
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("contact 92%");

    // Q/E yaw buttons
    await touchBar.getByRole("button", { name: "E", exact: true }).click();
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("yaw 0.25°");

    tracker.assertClean();
    await context.close();
  });

  test("portrait phone viewport displays rotate prompt", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const tracker = trackErrors(page);

    await page.goto("/?play=bot");
    await expect(page.locator("#rotate")).toBeVisible();
    await expect(page.getByText("Turn the phone. The desk is wide.")).toBeVisible();
    tracker.assertClean();
    await context.close();
  });

  test("HiDPI (2x DPR) scales canvas cleanly without clipping HUD", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await observeCanvasHud(page);
    const tracker = trackErrors(page);

    await page.goto("/?play=bot");
    await waitFrames(page, 4);

    const dims = await page.evaluate(() => {
      const c = document.querySelector("#desk") as HTMLCanvasElement;
      return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight };
    });
    expect(dims.w).toBe(dims.cw * 2);
    expect(dims.h).toBe(dims.ch * 2);

    // Toggle aim so power bar renders and confirm zero errors
    await page.keyboard.press("Tab");
    await waitFrames(page, 2);
    expect(await getHudText(page)).toContain("power 40%");
    tracker.assertClean();
    await context.close();
  });

  test("hover cursor switches between grab (bead), move (barrel), and crosshair (empty desk)", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/?play=practice");
    await waitFrames(page, 4);

    const bead = await deskToClient(page, 21.45, 26);
    await page.mouse.move(bead.x, bead.y);
    expect(await page.locator("#desk").evaluate((el) => (el as HTMLElement).style.cursor)).toBe("grab");

    const barrel = await deskToClient(page, 16, 26);
    await page.mouse.move(barrel.x, barrel.y);
    expect(await page.locator("#desk").evaluate((el) => (el as HTMLElement).style.cursor)).toBe("move");

    const empty = await deskToClient(page, 60, 12);
    await page.mouse.move(empty.x, empty.y);
    expect(await page.locator("#desk").evaluate((el) => (el as HTMLElement).style.cursor)).toBe("crosshair");

    tracker.assertClean();
  });
});
