// How far the land opens at a place. In 48 directions it asks how far one sees over the
// ground before something stands in the way that is taller than the far land behind it.
// What counts is the widest run of neighboring directions that stay free, how far they
// reach, and how low the skyline lies behind them.

import { smooth } from "@gaia/numbers";

const RAYS = 48;
/** So far one looks, and from this distance on a direction is free, in meters. */
const REACH = 150;
const FREE = 55;
/** Meters between two questions about the ground, and across a drawer of what stands on it. */
const CELL = 3;
const DRAWER = 30;
/** The height of an eye. */
const EYE = 1.7;
/** So far past the land's edge the ground is asked, in meters. */
const PAST = 60;

/** What stands in the way, from `low` to `high` in meters over the sea. One sees through under a crown, and never through a house. */
export interface Block {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly low: number;
  readonly high: number;
}

export interface View {
  /** 0 closed to 1 open all round to the far land. */
  readonly open: number;
  /** Its middle, clockwise from north in radians. */
  readonly toward: number;
}

type At<T> = (x: number, z: number) => T;

/** The ground, asked once for every few meters. */
function groundOf(height: At<number>, half: number): At<number> {
  const edge = half + PAST;
  const n = Math.ceil((2 * edge) / CELL) + 1;
  const heights = new Float32Array(n * n).fill(NaN);
  const place = (v: number): number =>
    Math.min(n - 1, Math.max(0, Math.round((v + edge) / CELL)));
  return (x, z) => {
    const i = place(x);
    const j = place(z);
    const k = j * n + i;
    if (Number.isNaN(heights[k])) {
      heights[k] = height(i * CELL - edge, j * CELL - edge);
    }
    return heights[k] as number;
  };
}

const drawerOf = (v: number): number => Math.floor(v / DRAWER);

/** All that stands over a place or near it. */
function blocksOf(blocks: readonly Block[]): At<readonly Block[]> {
  const drawers = new Map<string, Block[]>();
  for (const block of blocks) {
    const { x, z, radius } = block;
    for (let i = drawerOf(x - radius); i <= drawerOf(x + radius); i++) {
      for (let j = drawerOf(z - radius); j <= drawerOf(z + radius); j++) {
        const own = drawers.get(`${i},${j}`) ?? [];
        drawers.set(`${i},${j}`, own);
        own.push(block);
      }
    }
  }
  return (x, z) => drawers.get(`${drawerOf(x)},${drawerOf(z)}`) ?? [];
}

/** One direction: how many meters of it are free, and how high the skyline stands there, as rise over distance. */
interface Ray {
  readonly free: number;
  readonly skyline: number;
}

/** What stands higher than this ends the view, and so does ground that does. Below it far land still shows. */
const COVERS = 0.05;
const CLIMBS = 0.07;
/** What begins higher than this is a crown one looks under. */
const UNDER = 0.06;

/** Walks out from an eye in one direction. */
class Look {
  readonly #x: number;
  readonly #z: number;
  readonly #eye: number;
  readonly #dx: number;
  readonly #dz: number;
  readonly #seen = new Set<Block>();
  #free = REACH;
  #skyline = 0;

  constructor(x: number, z: number, eye: number, angle: number) {
    this.#x = x;
    this.#z = z;
    this.#eye = eye;
    this.#dx = Math.sin(angle);
    this.#dz = -Math.cos(angle);
  }

  at(d: number): readonly [x: number, z: number] {
    return [this.#x + this.#dx * d, this.#z + this.#dz * d];
  }

  ground(d: number, height: number): void {
    const slope = (height - this.#eye) / d;
    this.#skyline = Math.max(this.#skyline, slope);
    if (slope > CLIMBS) this.#free = Math.min(this.#free, d);
  }

  /** Takes a block into account once it is not farther than `d`. */
  meet(block: Block, d: number): void {
    if (this.#seen.has(block)) return;
    const { x, z, radius, low, high } = block;
    const ahead = (x - this.#x) * this.#dx + (z - this.#z) * this.#dz;
    const aside = Math.abs((x - this.#x) * this.#dz - (z - this.#z) * this.#dx);
    if (ahead <= 0.5 || aside > radius || ahead - radius > d + CELL) return;
    this.#seen.add(block);
    const top = (high - this.#eye) / ahead;
    this.#skyline = Math.max(this.#skyline, top);
    if (top > COVERS && (low - this.#eye) / ahead < UNDER) {
      this.#free = Math.min(this.#free, Math.max(1, ahead - radius * 0.5));
    }
  }

  get ray(): Ray {
    return { free: this.#free, skyline: this.#skyline };
  }
}

/** Far mountains and sky are seen only over a low skyline, so a free meadow with a wood behind it counts for little. */
const LOW = 0.09;
const CLOSES = 0.24;
const skyOver = (skyline: number): number =>
  1 - smooth(0, 1, (skyline - LOW) / CLOSES);

/** No view is wider than this share of a circle, and from so many degrees on it is as open as can be. */
const WIDEST = 0.6;
const FULL = 150;

/** The widest run of free directions. A narrow thing in it, such as a lone trunk, does not end it. */
function widest(rays: readonly Ray[]): View {
  let best: View = { open: 0, toward: 0 };
  for (let k = 0; k < RAYS; k++) {
    let sum = 0;
    let holes = 0;
    for (let w = 1; w <= RAYS * WIDEST; w++) {
      const { free, skyline } = rays[(k + w - 1) % RAYS] as Ray;
      sum += free * skyOver(skyline);
      if (free < FREE) {
        if (++holes > 1 + Math.floor(w / 8)) break;
        continue;
      }
      const wide = Math.min((w * 360) / RAYS, FULL) / FULL;
      const open = wide * (sum / w / REACH);
      if (open <= best.open) continue;
      best = {
        open,
        toward: (((k + (w - 1) / 2) / RAYS) % 1) * 2 * Math.PI,
      };
    }
  }
  return best;
}

export function viewsOver(
  height: At<number>,
  blocks: readonly Block[],
  half: number,
): At<View> {
  const ground = groundOf(height, half);
  const standing = blocksOf(blocks);
  const rayFrom = (x: number, z: number, angle: number): Ray => {
    const look = new Look(x, z, ground(x, z) + EYE, angle);
    for (let d = 2; d < REACH; d += CELL) {
      const [px, pz] = look.at(d);
      look.ground(d, ground(px, pz));
      for (const block of standing(px, pz)) look.meet(block, d);
    }
    return look.ray;
  };
  return (x, z) =>
    widest(
      Array.from({ length: RAYS }, (_, k) =>
        rayFrom(x, z, (k * 2 * Math.PI) / RAYS),
      ),
    );
}
