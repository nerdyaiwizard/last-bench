import { arenaById, isValidArenaId, type ArenaId } from "../desks/arenas.ts";
import { isValidPenId } from "../pens/roster.ts";
import { clamp, type Vec2, v } from "../physics/vec2.ts";
import { cleanName } from "../ui/escape.ts";
import type { DrillDef } from "./drills.ts";

export interface ShareDrillPayload {
  title: string;
  arenaId: ArenaId;
  p1Pen: string;
  p2Pen: string;
  p1Pos: Vec2;
  p1YawDeg: number;
  p2Pos: Vec2;
  p2YawDeg: number;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(b64: string): string {
  const padded = b64.replaceAll("-", "+").replaceAll("_", "/");
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeDrillHash(p: ShareDrillPayload): string {
  const compact = {
    t: cleanName(p.title, "Friend Setup"),
    a: p.arenaId,
    p1: p.p1Pen,
    p2: p.p2Pen,
    x1: Number(p.p1Pos.x.toFixed(1)),
    y1: Number(p.p1Pos.y.toFixed(1)),
    r1: Number(p.p1YawDeg.toFixed(2)),
    x2: Number(p.p2Pos.x.toFixed(1)),
    y2: Number(p.p2Pos.y.toFixed(1)),
    r2: Number(p.p2YawDeg.toFixed(2)),
  };
  return `#drill=${toBase64Url(JSON.stringify(compact))}`;
}

export function decodeDrillHash(hash: string): DrillDef | null {
  if (!hash || !hash.startsWith("#drill=") || hash.length > 1024) return null;
  try {
    const encoded = hash.slice("#drill=".length);
    if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
    const parsed = JSON.parse(fromBase64Url(encoded)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const o = parsed as Record<string, unknown>;

    const arenaRaw = typeof o.a === "string" ? o.a : typeof o.arenaId === "string" ? o.arenaId : "";
    const p1Raw = typeof o.p1 === "string" ? o.p1 : typeof o.p1Pen === "string" ? o.p1Pen : "";
    const p2Raw = typeof o.p2 === "string" ? o.p2 : typeof o.p2Pen === "string" ? o.p2Pen : "";

    if (!isValidArenaId(arenaRaw) || !isValidPenId(p1Raw) || !isValidPenId(p2Raw)) return null;
    const arena = arenaById(arenaRaw);

    const x1 = typeof o.x1 === "number" && Number.isFinite(o.x1) ? o.x1 : null;
    const y1 = typeof o.y1 === "number" && Number.isFinite(o.y1) ? o.y1 : null;
    const x2 = typeof o.x2 === "number" && Number.isFinite(o.x2) ? o.x2 : null;
    const y2 = typeof o.y2 === "number" && Number.isFinite(o.y2) ? o.y2 : null;
    if (x1 === null || y1 === null || x2 === null || y2 === null) return null;

    const r1 = typeof o.r1 === "number" && Number.isFinite(o.r1) ? o.r1 : 0;
    const r2 = typeof o.r2 === "number" && Number.isFinite(o.r2) ? o.r2 : 180;
    const title = typeof o.t === "string" ? cleanName(o.t, "Friend Setup") : "Friend Setup";

    return {
      id: "shared-drill",
      num: 0,
      title,
      hint: "Shared trick-shot challenge — knock them off!",
      arenaId: arenaRaw,
      p1Pen: p1Raw,
      p2Pen: p2Raw,
      p1Pos: v(clamp(x1, 4, arena.w - 4), clamp(y1, 4, arena.d - 4)),
      p1YawDeg: ((r1 % 360) + 360) % 360,
      p2Pos: v(clamp(x2, 4, arena.w - 4), clamp(y2, 4, arena.d - 4)),
      p2YawDeg: ((r2 % 360) + 360) % 360,
      parShots: 1,
      starPowerMax: 0.9,
    };
  } catch {
    return null;
  }
}
