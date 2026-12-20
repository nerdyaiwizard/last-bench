export interface MatchCardOpts {
  title: string;
  p1Name: string;
  p2Name: string;
  scores: [number, number];
  subLine: string;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

export function drawMatchCardCanvas(opts: MatchCardOpts): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 1200;
  c.height = 630;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.scale(2, 2);

  const g = ctx.createLinearGradient(0, 0, 0, 315);
  g.addColorStop(0, "#2c5744");
  g.addColorStop(1, "#142a21");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 600, 315);

  ctx.strokeStyle = "#d9c48a";
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 580, 295);

  const maxW = 532;
  ctx.fillStyle = "#c5dcc8";
  ctx.font = "700 14px 'Segoe UI', sans-serif";
  ctx.fillText("LAST BENCH · CLASS 8-B", 34, 48, maxW);

  ctx.fillStyle = "#f3efe4";
  ctx.font = "900 44px Impact, Haettenschweiler, sans-serif";
  ctx.fillText(fitText(ctx, opts.title.toUpperCase(), maxW), 34, 110, maxW);

  ctx.fillStyle = "#f4e27a";
  ctx.font = "700 28px 'Segoe UI', sans-serif";
  const scoreLine = `${opts.p1Name}  ${opts.scores[0]} – ${opts.scores[1]}  ${opts.p2Name}`;
  ctx.fillText(fitText(ctx, scoreLine, maxW), 34, 168, maxW);

  ctx.fillStyle = "#cfe3d4";
  ctx.font = "500 16px 'Segoe UI', sans-serif";
  ctx.fillText(fitText(ctx, opts.subLine || "Two pens. One teak desk.", maxW), 34, 214, maxW);

  ctx.fillStyle = "rgba(232,226,200,0.55)";
  ctx.font = "600 13px ui-monospace, Consolas, monospace";
  ctx.fillText("last-bench · 2000s school pen fight", 34, 272, maxW);
  return c;
}

export async function shareOrDownloadCard(
  opts: MatchCardOpts,
  textFallback: string,
): Promise<"shared" | "downloaded" | "copied" | "aborted" | "failed"> {
  const canvas = drawMatchCardCanvas(opts);
  if (canvas) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (blob) {
      try {
        const file = new File([blob], "last-bench-result.png", { type: "image/png" });
        if (navigator.canShare?.({ files: [file] }) && navigator.share) {
          await navigator.share({ title: opts.title, text: textFallback, files: [file] });
          return "shared";
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return "aborted";
        }
        /* fallback to download */
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "last-bench-result.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return "downloaded";
    }
  }
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(textFallback);
      return "copied";
    } catch {
      return "failed";
    }
  }
  return "failed";
}
