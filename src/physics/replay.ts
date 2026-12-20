import { copy, type Vec2 } from "./vec2.ts";
import type { Shard, World } from "./world.ts";

export interface ReplayPenFrame {
  pos: Vec2;
  angle: number;
  fallZ: number;
  fallPitch: number;
  overhang: number;
  out: boolean;
  snapped: boolean;
  length: number;
}

export interface ReplayFrame {
  t: number;
  pens: [ReplayPenFrame, ReplayPenFrame];
  shards: Shard[];
}

function snapPen(p: World["pens"][0]): ReplayPenFrame {
  return {
    pos: copy(p.pos),
    angle: p.angle,
    fallZ: p.fallZ,
    fallPitch: p.fallPitch,
    overhang: p.overhang,
    out: p.out,
    snapped: Boolean(p.snapped),
    length: p.spec.length,
  };
}

/** Fixed-capacity chronological ring buffer for instant kill-cam replays. */
export class ReplayBuffer {
  private cap: number;
  private ring: ReplayFrame[] = [];

  constructor(capacity = 180) {
    this.cap = Math.max(1, Math.floor(capacity));
  }

  push(world: World, t: number): void {
    const frame: ReplayFrame = {
      t,
      pens: [snapPen(world.pens[0]), snapPen(world.pens[1])],
      shards: world.shards.map((s) => ({ ...s, pos: copy(s.pos), vel: copy(s.vel) })),
    };
    if (this.ring.length >= this.cap) {
      this.ring.shift();
    }
    this.ring.push(frame);
  }

  frames(): readonly ReplayFrame[] {
    return this.ring;
  }

  clear(): void {
    this.ring = [];
  }

  get length(): number {
    return this.ring.length;
  }
}
