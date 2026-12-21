import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve("ios-meta/screenshots");
const VIEWPORT = { width: 430, height: 932 }; // 430x932 @ 3x = 1290x2796 (iPhone 6.7"/6.9" required ASC size)
const PORT = 4179;
const URL = `http://127.0.0.1:${PORT}/`;

function startPreview() {
  const proc = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
    { shell: false, stdio: "pipe" },
  );
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("vite preview timeout")), 15000);
    proc.stdout.on("data", (chunk) => {
      if (String(chunk).includes(String(PORT))) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
    proc.stderr.on("data", (chunk) => {
      if (String(chunk).toLowerCase().includes("error")) {
        clearTimeout(timer);
        reject(new Error(String(chunk)));
      }
    });
    proc.on("exit", (code) => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error(`vite preview exited ${code}`));
    });
  });
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const proc = await startPreview();
  const browser = await chromium.launch({
    channel: process.env.CI ? undefined : "chrome",
    executablePath: process.env.PLAYWRIGHT_CHROME_PATH || undefined,
  });
  try {
    const ctx = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 3,
      hasTouch: true,
      isMobile: true,
    });
    const page = await ctx.newPage();

    await page.addInitScript(() => {
      localStorage.setItem(
        "last-bench-geometry-box-v2",
        JSON.stringify({
          version: 2,
          onboarded: true,
          owned: ["stick10", "hex", "045", "gripper", "gel", "trimax"],
          equipped: "045",
          trophies: 280,
          bestTrophies: 280,
          wins: 14,
          losses: 4,
          streak: 3,
          bestStreak: 5,
          penPlayMs: { "045": 7_200_000, gel: 2_100_000 },
          story: { clearedChapters: ["ch1", "ch2"], currentChapter: 2 },
          luckyBoxes: { date: "2026-12-21", openedToday: 1, pending: 1 },
        }),
      );
    });

    await page.goto(URL, { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, "01-corridor-menu.png") });

    // Story Mode map
    await page.getByRole("button", { name: /Story Mode/i }).click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT_DIR, "02-story-mode.png") });
    await page.getByRole("button", { name: "← corridor" }).click();

    // Bench Road & Milestones
    await page.getByRole("button", { name: "Bench Road & Milestones" }).click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT_DIR, "03-bench-road.png") });
    await page.getByRole("button", { name: "← corridor" }).click();

    // Active desk match (Chalkboard Drills #1)
    await page.getByRole("button", { name: /Chalkboard Drills/i }).click();
    await page.waitForTimeout(150);
    await page.getByRole("button", { name: /#1 Back-Bench Opener/i }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, "04-active-desk.png") });

    // Aiming sightline screenshot via keyboard Enter -> ArrowLeft
    await page.keyboard.press("Enter");
    await page.keyboard.press("4");
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT_DIR, "05-aim-sightline.png") });

    console.log(`Captured 5 App Store screenshots (1290x2796) in ${OUT_DIR}`);
  } finally {
    await browser.close();
    proc.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
