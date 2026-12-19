import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers.ts";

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
    await expect(page.getByRole("heading", { name: "Player 2 pen" })).toBeVisible();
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
    await page.keyboard.press("ArrowDown");
    await expect(bot).toHaveValue("pinky");
    tracker.assertClean();
  });
});
