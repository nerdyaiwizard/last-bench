export interface MatchCardOpts {
  title: string;
  p1Name: string;
  p2Name: string;
  scores: [number, number];
  subLine: string;
}

export function drawMatchCardCanvas(opts: MatchCardOpts): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 600;
  c.height = 315;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  const g = ctx.createLinearGradient(0, 0, 0, 315);
  g.addColorStop(0, "#2c5744");
  g.addColorStop(1, "#142a21");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 600, 315);

  ctx.strokeStyle = "#d9c48a";
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 580, 295);

  ctx.fillStyle = "#c5dcc8";
  ctx.font = "700 14px 'Segoe UI', sans-serif";
  ctx.fillText("LAST BENCH · CLASS 8-B", 34, 48);

  ctx.fillStyle = "#f3efe4";
  ctx.font = "900 44px Impact, Haettenschweiler, sans-serif";
  ctx.fillText(opts.title.toUpperCase(), 34, 110);

  ctx.fillStyle = "#f4e27a";
  ctx.font = "700 28px 'Segoe UI', sans-serif";
  ctx.fillText(`${opts.p1Name}  ${opts.scores[0]} – ${opts.scores[1]}  ${opts.p2Name}`, 34, 168);

  ctx.fillStyle = "#cfe3d4";
  ctx.font = "500 16px 'Segoe UI', sans-serif";
  ctx.fillText(opts.subLine || "Two pens. One teak desk.", 34, 214);

  ctx.fillStyle = "rgba(232,226,200,0.55)";
  ctx.font = "600 13px ui-monospace, Consolas, monospace";
  ctx.fillText("last-bench · 2000s school pen fight", 34, 272);
  return c;
}

export async function shareOrDownloadCard(opts: MatchCardOpts, textFallback: string): Promise<"shared" | "downloaded" | "copied"> {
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
      } catch {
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
  await navigator.clipboard?.writeText(textFallback);
  return "copied";
}
