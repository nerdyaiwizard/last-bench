import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers.ts";

test.describe("Inspection fouls and house rules", () => {
  test("Coin in barrel + Original only opens persistent Cheat hai screen with exact reason", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Vs last bench" }).click();

    await page.locator("#coin").check();
    await page.locator("#original").check();
    await page.getByRole("button", { name: "Sit down" }).click();

    await expect(page.getByRole("heading", { name: "Cheat hai" })).toBeVisible();
    await expect(page.getByText(/Coin in barrel breaks Original Pens Only/i)).toBeVisible();

    // Must remain stable across frames (not overwritten by result loop)
    await page.waitForTimeout(300);
    await expect(page.getByRole("heading", { name: "Cheat hai" })).toBeVisible();
    await expect(page.locator("#touch")).toBeEmpty();

    // Open geometry box, fix cheat, and start cleanly
    await page.getByRole("button", { name: "Open geometry box" }).click();
    await page.locator("#coin").uncheck();
    await page.getByRole("button", { name: "Sit down" }).click();
    await expect(page.getByRole("button", { name: "Geometry Box" })).toBeVisible();
    tracker.assertClean();
  });

  test("Steel Clone + No metal triggers Cheat hai naming the offending pen", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Pass & Play" }).click();

    await page.getByRole("button", { name: /Steel Clone/i }).click();
    await page.locator("#nometal").check();
    await page.getByRole("button", { name: "Sit down" }).click();

    await expect(page.getByRole("heading", { name: "Cheat hai" })).toBeVisible();
    await expect(page.getByText(/Steel Clone breaks the No Metal rule/i)).toBeVisible();

    // Corridor returns cleanly to menu
    await page.getByRole("button", { name: "Corridor" }).click();
    await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();
    tracker.assertClean();
  });

  test("Setup shows live legality warning and 1-tap Fix loadout resolves rule conflict", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Pass & Play" }).click();

    await page.getByRole("button", { name: /Steel Clone/i }).click();
    await page.locator("#nometal").check();
    await page.getByRole("button", { name: /Stick 10/i }).click();
    // Re-pick Steel Clone after checking No Metal to see live banner cleanly
    await page.getByRole("button", { name: /Steel Clone/i }).click();
    await expect(page.getByText(/Steel Clone breaks the No Metal rule/i)).toBeVisible();

    await page.getByRole("button", { name: "Fix loadout" }).click();
    await expect(page.getByText(/Steel Clone breaks the No Metal rule/i)).toHaveCount(0);

    await page.getByRole("button", { name: "Sit down" }).click();
    await expect(page.getByRole("button", { name: "Geometry Box" })).toBeVisible();
    tracker.assertClean();
  });
});
