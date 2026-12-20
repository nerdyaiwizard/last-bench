import { expect, type Page } from "@playwright/test";

export interface ErrorTracker {
  errors: string[];
  assertClean: () => void;
}

/** Captures pageerror and console.error messages across a test. */
export function trackErrors(page: Page): ErrorTracker {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  return {
    errors,
    assertClean: () => expect(errors, `Unexpected browser errors:\n${errors.join("\n")}`).toEqual([]),
  };
}

/**
 * Installs a read-only CanvasRenderingContext2D.fillText observer so tests can
 * assert exact rendered HUD strings (yaw, aim, contact, power, phase, scores)
 * without adding any test-only hooks to production source code.
 */
export async function observeCanvasHud(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const win = window as unknown as { __hudTexts?: string[]; __lastClear?: number };
    win.__hudTexts = [];
    const origClear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (x, y, w, h) {
      win.__hudTexts = [];
      return origClear.call(this, x, y, w, h);
    };
    const origFill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (win.__hudTexts) win.__hudTexts.push(String(text));
      if (maxWidth !== undefined) return origFill.call(this, text, x, y, maxWidth);
      return origFill.call(this, text, x, y);
    };
  });
}

export async function getHudText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const win = window as unknown as { __hudTexts?: string[] };
    const domHud = document.querySelector("#hud")?.innerText ?? "";
    const canvasHud = (win.__hudTexts ?? []).join(" | ");
    return `${domHud} | ${canvasHud}`.trim();
  });
}

/** Wait a couple animation frames so canvas HUD reflects latest input. */
export async function waitFrames(page: Page, count = 4): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let i = 0;
        const step = () => {
          i += 1;
          if (i >= n) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count,
  );
}

/** Computes exact screen coords for a world point (desk cm) matching layoutCam(seat=0). */
export async function deskToClient(
  page: Page,
  wx: number,
  wy: number,
  deskW = 100,
  deskD = 52,
): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ({ wx, wy, deskW, deskD }) => {
      const canvas = document.querySelector("#desk") as HTMLCanvasElement;
      const r = canvas.getBoundingClientRect();
      const w = r.width;
      const h = r.height;
      const padX = Math.min(w, h) * 0.08;
      const padTop = Math.max(104, h * 0.16);
      const padBot = Math.max(46, h * 0.09);
      const s = Math.max(1, Math.min((w - padX * 2) / deskW, (h - padTop - padBot) / deskD));
      const cx = w / 2;
      const cy = padTop + (h - padTop - padBot) / 2;
      const ox = cx - (deskW * s) / 2;
      const oy = cy - (deskD * s) / 2;
      return { x: r.left + ox + wx * s, y: r.top + oy + wy * s };
    },
    { wx, wy, deskW, deskD },
  );
}

export function parseHudNumber(hud: string, label: string): number | null {
  const re = new RegExp(`${label}\\s+(-?\\d+(?:\\.\\d+)?)`);
  const m = hud.match(re);
  return m ? Number(m[1]) : null;
}
