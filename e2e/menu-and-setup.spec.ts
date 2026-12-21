import { expect, test } from "@playwright/test";
import { getHudText, observeCanvasHud, trackErrors, waitFrames } from "./helpers.ts";

test.describe("Menu and Geometry Box setup (v3)", () => {
  test("loads menu cleanly with Story, Bench Road, Battleground queues, and keyboard accessibility", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Story Mode/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Bench Road & Milestones" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Practice desk" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pass & Play" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Vs last bench" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Ladder (Real Pen)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Common Ground (Lv.3 Equal)" })).toBeVisible();

    // Verify Tab focus moves cleanly through interactive controls
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Bench Road & Milestones" })).toBeFocused();
    await page.getByRole("button", { name: "Pass & Play" }).focus();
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

  test("Vs last bench removes all bolt-on accessories and shows Mastery + Signature Ability", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Vs last bench" }).click();

    // All legacy accessories and original-only rule must be completely removed
    await expect(page.locator("#tape")).toHaveCount(0);
    await expect(page.locator("#cap")).toHaveCount(0);
    await expect(page.locator("#coin")).toHaveCount(0);
    await expect(page.locator("#rubber")).toHaveCount(0);
    await expect(page.locator("#refill")).toHaveCount(0);
    await expect(page.locator("#original")).toHaveCount(0);

    // Locked vs owned badges
    await expect(page.getByRole("button", { name: /Gripper/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Gel Add/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Steel Clone/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Stick 10/i })).toBeEnabled();

    // Selected pen mastery & ability card shown; archetype picker disabled before Lv.4
    await expect(page.getByText(/Sweet-Spot Knock/i)).toBeVisible();
    await expect(page.locator("#archetype")).toBeDisabled();

    // Modify rules & rival and verify persistence across pen switch & reload
    await page.locator("#keeps").check();
    await page.locator("#hexsnap").uncheck();
    await page.locator("#motion").check();
    await page.locator("#bot").selectOption("pinky");

    await page.getByRole("button", { name: /Stick 10/i }).click();
    await expect(page.getByText(/Skip-Skid/i)).toBeVisible();
    await expect(page.locator("#keeps")).toBeChecked();
    await expect(page.locator("#hexsnap")).not.toBeChecked();
    await expect(page.locator("#motion")).toBeChecked();
    await expect(page.locator("#bot")).toHaveValue("pinky");

    await page.reload();
    await page.getByRole("button", { name: "Vs last bench" }).click();
    await expect(page.locator("#motion")).toBeChecked();
    tracker.assertClean();
  });

  test("Pass & Play unlocks all pens and Common Ground normalizes to Lv.3 Neutral", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Pass & Play" }).click();

    await expect(page.getByRole("button", { name: /Steel Clone/i })).toBeEnabled();
    await expect(page.getByRole("heading", { name: /Players & P2 setup/i })).toBeVisible();
    await page.locator("#p2pen").selectOption("metal");
    await expect(page.locator("#p2pen")).toHaveValue("metal");

    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "LAST BENCH" })).toBeVisible();

    await page.getByRole("button", { name: "Practice Common Ground vs Bot" }).click();
    await expect(page.getByText(/Equal skill cap/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /Hero Fountain/i })).toBeEnabled();
    await expect(page.locator("#archetype")).toBeDisabled();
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

  test("recovers gracefully from corrupt legacy localStorage with mods & unknown pen", async ({ page }) => {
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

  test("Bench ladder shows 6 rivals including Head Boy Aarav and Menu renders stats", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.addInitScript(() => {
      localStorage.setItem(
        "last-bench-geometry-box-v2",
        JSON.stringify({
          version: 2,
          owned: ["stick10", "hex", "045"],
          equipped: "045",
          reducedMotion: false,
          muted: false,
          wins: 4,
          losses: 1,
          streak: 2,
          bestStreak: 3,
          beatenBots: ["golu"],
          p1Name: "Raju",
          p2Name: "Bunty",
          trophies: 120,
          penPlayMs: { "045": 21_600_000 }, // 6h -> Lv.4 unlocks archetype picker
        }),
      );
    });
    await page.goto("/");
    await expect(page.getByText("4–1")).toBeVisible();
    await expect(page.getByText("120", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Vs last bench" }).click();
    await expect(page.getByRole("heading", { name: "Bench ladder (1/6)" })).toBeVisible();
    await expect(page.locator("#archetype")).toBeEnabled();
    await page.getByRole("button", { name: /6\. Head Boy Aarav/i }).click();
    await expect(page.locator("#bot")).toHaveValue("aarav");
    tracker.assertClean();
  });

  test("Pass & Play custom names are XSS-safe and P2 No Metal foul names offending player", async ({ page }) => {
    const tracker = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Pass & Play" }).click();

    await page.locator("#p1name").fill("<img src=x>");
    await page.locator("#p2name").fill("Bunty");
    await page.locator("#p2pen").selectOption("metal");
    await page.locator("#nometal").check();
    await page.getByRole("button", { name: "Sit down" }).click();

    await expect(page.getByRole("heading", { name: "Cheat hai" })).toBeVisible();
    await expect(page.getByText(/Bunty: Steel Clone breaks the No Metal rule/i)).toBeVisible();
    await expect(page.locator("#overlay img")).toHaveCount(0);
    await expect(page.getByText("<img src=x>")).toBeVisible();
    tracker.assertClean();
  });
});
