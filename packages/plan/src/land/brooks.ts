// A brook's own shape: it runs downhill as one ribbon, and only where the land is
// steep does it go over a fall into a pool. It is made from the even fall of the
// plan's streams. Their surface never rises downstream and neither does this one,
// and it never stands above it, so banks made for the one hold the other.

import {
  type Stream as Chances,
  lerp,
  noise,
  smooth,
  streamOf,
} from "@gaia/numbers";
import type { Crossing, Stream } from "../world.ts";

/** One point of running water. */
export interface Reach {
  readonly x: number;
  readonly z: number;
  /** Half its width. */
  readonly half: number;
  readonly level: number;
  /** 0 in a pool and 1 in a fall. */
  readonly rush: number;
  /** How sharply it turns, one over the bend's radius in meters: above zero toward +x when it runs toward +z. */
  readonly bend: number;
}

/** Meters from one point to the next. */
const STEP = 0.8;

type Course = Pick<Reach, "x" | "z" | "half" | "level">;

/** An entry, or the first or last one past either end. */
const near = <T>(of: readonly T[], i: number): T =>
  of[Math.max(0, Math.min(of.length - 1, i))] as T;

/** Walks a stream's points in even steps, along a smooth line through them. */
function walked({ points, half, surface }: Stream): Course[] {
  const out: Course[] = [];
  const last = points.length - 1;
  for (let i = 0; i < last; i++) {
    const a = near(points, i - 1);
    const b = near(points, i);
    const c = near(points, i + 1);
    const d = near(points, i + 2);
    const n = Math.max(
      1,
      Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / STEP),
    );
    const through = (k: 0 | 1, t: number): number =>
      0.5 *
      (2 * b[k] +
        (c[k] - a[k]) * t +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
        (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push({
        x: through(0, t),
        z: through(1, t),
        half: lerp(near(half, i), near(half, i + 1), t),
        level: lerp(near(surface, i), near(surface, i + 1), t),
      });
    }
  }
  const [x, z] = near(points, last);
  out.push({ x, z, half: near(half, last), level: near(surface, last) });
  return out;
}

/** How free each point is to wander: not at all where its bed must stay and at both ends, and wholly nine steps from there. */
const freedomOf = (held: readonly boolean[]): number[] =>
  held.map((_, i) => {
    let free = 1;
    for (let q = -8; q <= 8; q++) {
      if (held[i + q] ?? true) free = Math.min(free, Math.abs(q) / 9);
    }
    return free;
  });

/** Lets it wander from side to side, a little in a narrow brook and a stride in a broad one. */
const wandered = (
  line: readonly Course[],
  free: readonly number[],
  off: number,
): Course[] =>
  line.map((p, i) => {
    const a = near(line, i - 2);
    const b = near(line, i + 2);
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const by =
      (free[i] as number) *
      (0.45 + 0.55 * Math.min(1.2, p.half)) *
      (1.7 * (noise(i / 13 + off, 1.5) - 0.5) +
        0.7 * (noise(i / 5 + off, 7.5) - 0.5));
    return {
      ...p,
      x: p.x - ((b.z - a.z) / l) * by,
      z: p.z + ((b.x - a.x) / l) * by,
    };
  });

/** Where the water that begins to fall at `i` lands: 2.2 m down at the most, eleven steps on, or before the next held point. */
function footOf(
  line: readonly Course[],
  held: readonly boolean[],
  i: number,
): number {
  const top = near(line, i - 1).level;
  let k = i;
  while (
    k < line.length - 2 &&
    k - i < 11 &&
    held[k + 1] !== true &&
    top - near(line, k).level < 2.2
  ) {
    k++;
  }
  return k;
}

/** The water's level at each point. Now and then, where the land drops, it goes over a fall all at once and then lies in a pool as long as the land took to come down. A stair of small ones would never read as one stream. */
function levelsOf(
  line: readonly Course[],
  held: readonly boolean[],
  chances: Chances,
): number[] {
  const n = line.length;
  const level = line.map((p) => p.level);
  let next = Math.round(chances.range(4, 12));
  for (let i = 1; i < n - 1; i++) {
    if (i < next) continue;
    const k = footOf(line, held, i);
    const low = near(line, k).level;
    const drop = near(line, i - 1).level - low;
    if (held[i] === true || drop < 0.75 || near(line, i).half < 0.4) continue;
    for (let q = i; q <= k; q++) {
      level[q] = low + 0.1 * (1 - (q - i) / Math.max(1, k - i));
    }
    next = k + Math.round(chances.range(9, 26));
  }
  for (let i = 1; i < n; i++) {
    level[i] = Math.min(level[i] as number, level[i - 1] as number);
  }
  return level;
}

function bendAt(line: readonly Course[], i: number): number {
  const a = near(line, i - 4);
  const b = near(line, i);
  const c = near(line, i + 4);
  const u = Math.atan2(b.x - a.x, b.z - a.z);
  const v = Math.atan2(c.x - b.x, c.z - b.z);
  return Math.sin(v - u) / (4 * STEP);
}

/** How many times as wide a brook is where it runs into still water, and the meters over which it opens. */
const MOUTH = { wide: 1.4, long: 6 } as const;

/** A place where a brook's bed must stay as it was planned. */
interface Fixed {
  readonly x: number;
  readonly z: number;
  readonly within: number;
}

function brookOf(
  stream: Stream,
  fixed: readonly Fixed[],
  chances: Chances,
): Reach[] {
  const straight = walked(stream);
  const held = straight.map((p) =>
    fixed.some(({ x, z, within }) => Math.hypot(x - p.x, z - p.z) < within),
  );
  const off = chances.range(0, 900);
  const free = freedomOf(held);
  const line = wandered(straight, free, off);
  const level = levelsOf(line, held, chances);
  const rush = level.map((h, i) =>
    i === 0 ? 0 : smooth(0.05, 0.7, ((level[i - 1] as number) - h) / STEP),
  );
  return line.map((p, i) => {
    // Water quickens just before a fall and boils for a stride after it, and pools are wider than riffles.
    let quick = 0;
    for (let k = -3; k <= 5; k++) {
      quick = Math.max(quick, (rush[i - k] ?? 0) * (1 - Math.abs(k) / 6));
    }
    const varied = lerp(
      1,
      0.66 + 0.75 * noise(i / 10 + off, 13.5),
      0.35 + 0.65 * (free[i] as number),
    );
    const left = (line.length - 1 - i) * STEP;
    const open =
      stream.joins < 0 ? lerp(MOUTH.wide, 1, smooth(0, MOUTH.long, left)) : 1;
    return {
      x: p.x,
      z: p.z,
      half: p.half * lerp(1.18, 0.86, quick) * varied * open,
      level: level[i] as number,
      rush: Math.max(rush[i] as number, quick * 0.55),
      bend: bendAt(line, i),
    };
  });
}

/** Every stream as the brook it is, a point every step from its spring to its end. It keeps its bed where another comes in and at every ford. */
export const brooksOf = (
  streams: readonly Stream[],
  crossings: readonly Crossing[],
  seed: number,
): Reach[][] =>
  streams.map((stream, id) => {
    const meets = streams
      .filter((o) => o.joins === id)
      .map(({ points }): Fixed => {
        const [x, z] = near(points, 1e9);
        return { x, z, within: 5 };
      });
    const fords = crossings
      .filter((c) => c.stream === id)
      .map(({ x, z }): Fixed => ({ x, z, within: 7 }));
    return brookOf(
      stream,
      [...fords, ...meets],
      streamOf(`${seed}/brook/${id}`),
    );
  });
