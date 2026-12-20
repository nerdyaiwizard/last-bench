import { expect, test } from "@playwright/test";
import { getHudText, observeCanvasHud, trackErrors, waitFrames } from "./helpers.ts";

test.describe("Menu and Geometry Box setup", () => {
  test("loads menu cleanly with all 3 modes and keyboard accessibility", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Practice desk" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pass & Play" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Vs last bench" })).toBeVisible();

    // Tab navigation must NOT be blocked by SCROLL_KEYS on menu
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Practice desk" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Pass & Play" })).toBeFocused();

    // Enter activates focused button cleanly
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Geometry box" })).toBeVisible();
    tracker.assertClean();
  });

  test("menu Sound toggle updates and persists before entering a match", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    const muteBtn = page.getByRole("button", { name: /Sound:/i });
    await expect(muteBtn).toHaveText("Sound: On");
    await muteBtn.click();
    await expect(muteBtn).toHaveText("Sound: Off");
    await page.reload();
    await expect(page.getByRole("button", { name: /Sound:/i })).toHaveText("Sound: Off");
    tracker.assertClean();
  });

  test("Vs last bench shows Owned vs disabled Win It badges and preserves edits on pen switch", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Vs last bench" }).click();

    await expect(page.getByRole("button", { name: /Gripper/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Gel Add/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Steel Clone/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Stick 10/i })).toBeEnabled();

    // Modify Jugaad mods, house rules, and bot selector
    await page.locator("#tape").fill("3");
    await page.locator("#tape").dispatchEvent("input");
    await expect(page.getByText("Tape (3)")).toBeVisible();
    await page.locator("#cap").check();
    await page.locator("#rubber").check();
    await page.locator("#refill").check();
    await page.locator("#keeps").check();
    await page.locator("#hexsnap").uncheck();
    await page.locator("#motion").check();
    await page.locator("#bot").selectOption("pinky");

    // Switch equipped pen — all edits must persist!
    await page.getByRole("button", { name: /Stick 10/i }).click();
    await expect(page.locator("#keeps")).toBeChecked();
    await expect(page.locator("#hexsnap")).not.toBeChecked();
    await expect(page.locator("#motion")).toBeChecked();
    await expect(page.locator("#bot")).toHaveValue("pinky");

    // Switch back to 045 Classic — its saved Jugaad mods must persist!
    await page.getByRole("button", { name: /045 Classic/i }).click();
    await expect(page.getByText("Tape (3)")).toBeVisible();
    await expect(page.locator("#cap")).toBeChecked();
    await expect(page.locator("#rubber")).toBeChecked();
    await expect(page.locator("#refill")).toBeChecked();

    // Reload and verify localStorage persistence for mods + reducedMotion
    await page.reload();
    await page.getByRole("button", { name: "Vs last bench" }).click();
    await expect(page.getByText("Tape (3)")).toBeVisible();
    await expect(page.locator("#cap")).toBeChecked();
    await expect(page.locator("#motion")).toBeChecked();
    tracker.assertClean();
  });

  test("Pass & Play unlocks all pens and offers Player 2 pen selector", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Pass & Play" }).click();

    await expect(page.getByRole("button", { name: /Steel Clone/i })).toBeEnabled();
    await expect(page.getByRole("heading", { name: /Players & P2 setup/i })).toBeVisible();
    await page.locator("#p2pen").selectOption("metal");
    await expect(page.locator("#p2pen")).toHaveValue("metal");

    // Escape returns cleanly to corridor menu
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();
    tracker.assertClean();
  });

  test("Practice desk unlocks all pens and hides opponent selectors", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Practice desk" }).click();

    await expect(page.getByRole("button", { name: /Steel Clone/i })).toBeEnabled();
    await expect(page.locator("#bot")).toHaveCount(0);
    await expect(page.locator("#p2pen")).toHaveCount(0);

    await page.getByRole("button", { name: "← corridor" }).click();
    await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();
    tracker.assertClean();
  });

  test("recovers gracefully from corrupt localStorage and unknown equipped pen", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.addInitScript(() => {
      localStorage.setItem(
        "last-bench-geometry-box-v1",
        JSON.stringify({
          owned: ["nonexistent-pen", 123],
          equipped: "ghost-pen",
          mods: { "045": { tape: 99, doubleCap: "yes" } },
          reducedMotion: 1,
          muted: false,
        }),
      );
    });
    await page.goto("/?play=bot");
    await expect(page.getByRole("button", { name: "Geometry Box" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sound: On" })).toBeVisible();
    tracker.assertClean();
  });

  test("form controls accept Arrow/Space keys on Setup without prevention", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Vs last bench" }).click();

    const firstko = page.locator("#firstko");
    await firstko.focus();
    await expect(firstko).not.toBeChecked();
    await page.keyboard.press("Space");
    await expect(firstko).toBeChecked();

    const bot = page.locator("#bot");
    await bot.focus();
    // On macOS, ArrowDown on a closed <select> opens the native menu instead of changing value directly.
    // Assert directly that our keydown handler does NOT call preventDefault() on form controls.
    const arrowPrevented = await bot.evaluate((el) => {
      const ev = new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      return ev.defaultPrevented;
    });
    expect(arrowPrevented).toBe(false);
    tracker.assertClean();
  });

  test("Best of 3 / 5 selector persists across pen switch and shows on HUD", async ({ page }) => {
    await observeCanvasHud(page);
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Vs last bench" }).click();

    await page.locator("#bestof").selectOption("5");
    await page.getByRole("button", { name: /Stick 10/i }).click();
    await expect(page.locator("#bestof")).toHaveValue("5");

    await page.getByRole("button", { name: "Sit down" }).click();
    await waitFrames(page, 4);
    expect(await getHudText(page)).toContain("BO5");
    tracker.assertClean();
  });

  test("Bench ladder selects rival and Menu renders persisted stats", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.addInitScript(() => {
      localStorage.setItem(
        "last-bench-geometry-box-v1",
        JSON.stringify({
          owned: ["stick10", "hex", "045"],
          equipped: "045",
          mods: {},
          reducedMotion: false,
          muted: false,
          wins: 4,
          losses: 1,
          streak: 2,
          bestStreak: 3,
          beatenBots: ["golu"],
          p1Name: "Raju",
          p2Name: "Bunty",
        }),
      );
    });
    await page.goto("/");
    await expect(page.getByText("4–1")).toBeVisible();
    await expect(page.getByText("1/5")).toBeVisible();

    await page.getByRole("button", { name: "Vs last bench" }).click();
    await expect(page.getByRole("heading", { name: "Bench ladder (1/5)" })).toBeVisible();
    await page.getByRole("button", { name: /4\. Monitor/i }).click();
    await expect(page.locator("#bot")).toHaveValue("monitor");
    tracker.assertClean();
  });

  test("Pass & Play custom names are XSS-safe and P2 Jugaad coin is inspected", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Pass & Play" }).click();

    await page.locator("#p1name").fill("<img src=x>");
    await page.locator("#p2name").fill("Bunty");
    await page.locator("#p2_coin").check();
    await page.locator("#original").check();
    await page.getByRole("button", { name: "Sit down" }).click();

    await expect(page.getByRole("heading", { name: "Cheat hai" })).toBeVisible();
    await expect(page.getByText(/Bunty: Coin in barrel breaks Original Pens Only/i)).toBeVisible();
    await expect(page.locator("#overlay img")).toHaveCount(0);
    await expect(page.getByText("<img src=x>")).toBeVisible();
    tracker.assertClean();
  });
});
