import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers.ts";

test.describe("Inspection fouls and house rules (v3)", () => {
  test("Steel Clone + No metal triggers Cheat hai naming the offending pen", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Pass & Play" }).click();

    await page.getByRole("button", { name: /Steel Clone/i }).click();
    await page.locator("#nometal").check();
    await page.getByRole("button", { name: "Sit down" }).click();

    await expect(page.getByRole("heading", { name: "Cheat hai" })).toBeVisible();
    await expect(page.getByText(/Steel Clone breaks the No Metal rule/i)).toBeVisible();

    // Must remain stable across frames (not overwritten by result loop)
    await page.waitForTimeout(300);
    await expect(page.getByRole("heading", { name: "Cheat hai" })).toBeVisible();
    await expect(page.locator("#touch")).toBeEmpty();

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
    await page.getByRole("button", { name: /Steel Clone/i }).click();
    await expect(page.getByText(/Steel Clone breaks the No Metal rule/i)).toBeVisible();

    await page.getByRole("button", { name: "Fix loadout" }).click();
    await expect(page.getByText(/Steel Clone breaks the No Metal rule/i)).toHaveCount(0);

    await page.getByRole("button", { name: "Sit down" }).click();
    await expect(page.getByRole("button", { name: "Geometry Box" })).toBeVisible();
    tracker.assertClean();
  });
});
