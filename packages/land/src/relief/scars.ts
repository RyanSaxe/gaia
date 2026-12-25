// What the wild hills wear, seen from the land and never walked up to: one broken
// band of rock along a headland, and hedges between old fields.

import { MARK, type Paint, R, normalized } from "@gaia/forms";
import {
  TAU,
  type Vec3,
  cross,
  dot,
  drawsFrom,
  fbm,
  lerp,
  noise,
  oneOf,
  smooth,
  sub,
} from "@gaia/numbers";
import { chanceAt } from "./broken.ts";
import type { Land } from "./land.ts";
import type { Draw } from "./stones.ts";

const chanceOf = (k: number, n: number): number => chanceAt(k, n, 0, 0);

/** Rows of a band from its foot to its head, as how high they lie and how far back into the slope, for a band one meter high. Two beds, the upper one set back on a ledge, and then its turf runs level into the hill. */
const ROWS = [
  [-0.35, 0],
  [0.12, 0.02],
  [0.46, 0.1],
  [0.54, 0.3],
  [0.66, 0.42],
  [0.92, 0.5],
  [1, 0.72],
  [1.04, 1.5],
  [1, 2.5],
] as const;

/** The row of its ledge, and the first of its turfed head. */
const LEDGE = 3;
const HEAD = ROWS.length - 3;

/** How much turf lies on a row, `t` meters along the coast. */
function turfOn(row: number, t: number): number {
  if (row >= HEAD) return 1;
  const share = smooth(0.55, 0.75, noise(t / 3.1 + 4, row * 0.8));
  return share * (row === LEDGE ? 1 : 0.55);
}

/** Meters from one place along the coast to the next. */
const PACE = 0.9;

/** Where a band stands at one place along the coast. */
interface Stand {
  /** Meters along the coast. */
  readonly t: number;
  /** The foot of the band, the way inland and the way along. */
  readonly x: number;
  readonly z: number;
  readonly ix: number;
  readonly iz: number;
  readonly along: Vec3;
  readonly high: number;
  /** The long block it belongs to, and whether that ends here in a joint. */
  readonly block: number;
  readonly isJoint: boolean;
}

/** Rock along the headlands: upright beds in long blocks, their joints running straight down, and turf over the head. */
class Band {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly tone: number[] = [];
  readonly ao: number[] = [];
  readonly share: number[] = [];
  readonly index: number[] = [];
  readonly #land: Land;
  #block = 0;
  /** Places left until the block ends. */
  #left = 0;

  constructor(land: Land) {
    this.#land = land;
  }

  /** The next place along the coast, if the band stands there. */
  standAt(t: number): Stand | undefined {
    const { wild, past, rough } = this.#land;
    const [sx, sz] = wild.shoreAt(t);
    const [qx, qz] = wild.shoreAt(t + 3);
    const l = Math.hypot(qx - sx, qz - sz) || 1;
    const isInland =
      wild.toSea(sx + (-(qz - sz) / l) * 4, sz + ((qx - sx) / l) * 4) >= 0;
    const side = isInland ? 1 : -1;
    const ix = (-(qz - sz) / l) * side;
    const iz = ((qx - sx) / l) * side;
    const { much, up } = wild.band(sx + ix * 12, sz + iz * 12);
    const x = sx + ix * up;
    const z = sz + iz * up;
    if (much < 0.05 || past(x, z) < 60) return undefined;
    if (this.#left <= 0) {
      this.#block++;
      this.#left = 2 + Math.trunc(chanceOf(this.#block, 1) * 5);
    } else this.#left--;
    const block = this.#block;
    // Each block has its own height. At its ends the band sinks into the turf.
    const tall = 3.6 * much * (0.62 + 0.55 * chanceOf(block, 2));
    // Never higher than the hill behind it, or it would stand up on the skyline.
    const hill = rough(x + ix * tall * 2, z + iz * tall * 2) - rough(x, z);
    const high = Math.min(tall, 1.05 * hill);
    if (high < 0.5) return undefined;
    return {
      t,
      x,
      z,
      ix,
      iz,
      along: [(qx - sx) / l, 0.05, (qz - sz) / l],
      high,
      block,
      isJoint: this.#left === 0,
    };
  }

  /** The places of its rows. */
  raise({ t, x: x0, z: z0, ix, iz, high, block }: Stand): void {
    const { rough } = this.#land;
    const y0 = rough(x0, z0);
    const last = ROWS.length - 1;
    // Each stands out by its own measure.
    const out = 1.1 * (chanceOf(block, 3) - 0.3) * Math.min(1, high / 2);
    for (const [k, [v, back]] of ROWS.entries()) {
      const d =
        back * high * 0.8 -
        out * (k < last ? 1 : 0) +
        0.5 * (noise(t / 1.3, k * 1.7) - 0.5);
      const x = x0 + ix * d;
      const z = z0 + iz * d;
      const own = y0 + v * high + 0.35 * (noise(t / 2.1, k + 9) - 0.5);
      const least = k > ROWS.length - 4 ? rough(x, z) + 0.05 : -1e9;
      this.positions.push(
        x,
        k === last ? rough(x, z) - 0.25 : Math.max(own, least),
        z,
      );
    }
  }

  /** The light and the color of its rows. */
  shade({ t, ix, iz, block, isJoint }: Stand): void {
    const warm = smooth(0.2, 0.7, chanceOf(block, 6));
    const own = -0.07 + 0.14 * (chanceOf(block, 5) - 0.5);
    for (const k of ROWS.keys()) {
      const isTop = k === LEDGE || k >= HEAD;
      const turf = turfOn(k, t);
      const flat = isTop ? 0.35 : 1;
      this.normals.push(-ix * flat, isTop ? 1 : 0.35, -iz * flat);
      this.tone.push(
        own +
          (k < 3 ? -0.02 : 0.05) +
          (k === 2 ? -0.05 : 0) +
          (isJoint ? -0.08 : 0) -
          0.05 * turf,
      );
      this.ao.push(isJoint && !isTop ? 0.7 : 1);
      this.share.push(
        1 - turf,
        0.45 * warm * (1 - turf),
        0.5 * (1 - turf) * smooth(0.5, 0.7, fbm(t / 6, k, 2)),
        1.3 * turf,
      );
    }
  }

  /** Joins the last two places. */
  join(): void {
    const m = ROWS.length;
    const second = this.tone.length - m;
    for (let k = 0; k < m - 1; k++) {
      const a = second - m + k;
      const b = second + k;
      this.index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }

  /** Dry strokes along its beds, and a dark one down each joint, so that near the land it is painted stone. */
  stroke(paint: Paint, { t, ix, iz, along, isJoint }: Stand): void {
    const seed = Math.round(t / PACE) * 7919 + this.#land.plan.seed;
    const draw = drawsFrom(Math.trunc(seed));
    const m = ROWS.length;
    const first = this.tone.length - m;
    const n = normalized([-ix, 0.4, -iz]);
    for (let c = 0; c < 9; c++) {
      const v = 0.4 + 4.4 * draw();
      const k = Math.trunc(v);
      const between = (axis: number): number => {
        const a = (first + k) * 3 + axis;
        return lerp(
          this.positions[a] as number,
          this.positions[a + 3] as number,
          v - k,
        );
      };
      const side = (draw() - 0.5) * PACE;
      const isDark = isJoint && c < 3;
      paint.bags.solids.add({
        p: [
          between(0) + along[0] * side - ix * 0.12,
          between(1),
          between(2) + along[2] * side - iz * 0.12,
        ],
        n,
        dir: isDark ? [0.1, 1, 0.1] : along,
        w: isDark ? 0.5 : 0.35 + 0.5 * draw(),
        h: isDark ? 0.07 : 0.1 + 0.13 * draw(),
        mark: oneOf([MARK.flat, MARK.ragged, MARK.streak], draw),
        row: isDark
          ? R.stone
          : oneOf([R.stone, R.bone, R.soil, R.lichen], draw),
        tone: isDark
          ? -0.26
          : (this.tone[first + k] as number) + 0.12 * (draw() - 0.45),
        face: 0,
        lift: 0.02,
        seed: draw(),
      });
    }
  }

  #place(k: number): Vec3 {
    return this.positions.slice(k * 3, k * 3 + 3) as [number, number, number];
  }

  /** Turns every face to the sea, whichever way the coast was walked. */
  faceSea(): void {
    const { index, normals } = this;
    for (let k = 0; k < index.length; k += 3) {
      const [a, b, c] = index.slice(k, k + 3) as [number, number, number];
      const p = this.#place(a);
      const n = cross(sub(this.#place(b), p), sub(this.#place(c), p));
      const out = normals.slice(a * 3, a * 3 + 3) as [number, number, number];
      if (dot(n, out) >= 0) continue;
      index[k + 1] = c;
      index[k + 2] = b;
    }
  }
}

export function bandsOn(paint: Paint, land: Land): void {
  if (land.wild.seaward === undefined) return;
  const { size } = land.plan;
  const reach = size * 1.5;
  const band = new Band(land);
  let isOn = false;
  for (let t = -reach; t < reach; t += PACE) {
    const stand = band.standAt(t);
    if (stand === undefined) {
      isOn = false;
      continue;
    }
    band.raise(stand);
    band.shade(stand);
    if (Math.hypot(stand.x, stand.z) < size * 0.5 + 260) {
      band.stroke(paint, stand);
    }
    if (isOn) band.join();
    isOn = true;
  }
  if (band.index.length === 0) return;
  band.faceSea();
  const { positions, normals, index, tone, ao, share } = band;
  const long = (k: number): number =>
    Math.hypot(...normals.slice(k - (k % 3), k - (k % 3) + 3));
  paint.washes.push({
    mesh: { positions, normals: normals.map((v, k) => v / long(k)), index },
    row: R.stone,
    rows: [R.stone, R.soil, R.moss, R.lawn],
    share,
    patch: 6,
    rough: 0.12,
    tone,
    ao,
    cast: false,
    order: 5,
  });
}

/** One hedge while it is laid. */
interface Hedge {
  /** Its own chance number. */
  readonly own: number;
  x: number;
  z: number;
  /** The way it runs, once it has begun. */
  turn: number | undefined;
}

/** Hedges and thin belts of trees, so that no slope this wide stands bare. */
export function hedgesOn(paint: Paint, land: Land): void {
  const { size, seed } = land.plan;
  const draw = drawsFrom(seed + 4177);
  const many = Math.round(34 + size / 11);
  for (let i = 0; i < many; i++) {
    const a = draw() * TAU;
    const off = 88 + 316 * draw() ** 1.5;
    const own = draw();
    const long = 50 + 130 * draw();
    let d = size * 0.5;
    while (land.past(Math.sin(a) * d, Math.cos(a) * d) < off) d += 4;
    const hedge: Hedge = {
      own,
      x: Math.sin(a) * d,
      z: Math.cos(a) * d,
      turn: undefined,
    };
    for (let s = 0; s < long && canStand(land, hedge); s += 1.5) {
      const turn = step(land, hedge);
      // Gaps where a gate was.
      if (noise(s / 11 + own * 90, own * 40) < 0.3) continue;
      leavesOn(paint, land, draw, { ...hedge, turn }, s);
    }
  }
}

/** None runs over the hillside at the land's end, where it would hang like a garland. */
const canStand = ({ rough, past, wild }: Land, { x, z }: Hedge): boolean =>
  rough(x, z) >= 2.4 &&
  past(x, z) >= 28 &&
  wild.slope(x, z) === undefined &&
  wild.toSea(x, z) >= 26;

/** Goes on a pace, and gives the way it went. That follows from the slope and turns slowly. */
function step({ rough }: Land, hedge: Hedge): number {
  const { own, x, z } = hedge;
  const gx = rough(x + 9, z) - rough(x - 9, z);
  const gz = rough(x, z + 9) - rough(x, z - 9);
  const way = Math.atan2(gx, -gz) + (own < 0.3 ? 1.57 : 0);
  const had = hedge.turn;
  const turn = had === undefined ? way : had + 0.05 * Math.sin(way - had);
  hedge.turn = turn;
  hedge.x += Math.sin(turn) * 1.5;
  hedge.z += Math.cos(turn) * 1.5;
  return turn;
}

function leavesOn(
  paint: Paint,
  { rough, past }: Land,
  draw: Draw,
  { own, x, z, turn }: Hedge & { readonly turn: number },
  s: number,
): void {
  const tall = (1 + 0.9 * noise(s / 6 + own * 30, 3)) * (own > 0.75 ? 1.5 : 1);
  const y = rough(x, z);
  const sx = Math.sin(turn);
  const sz = Math.cos(turn);
  // Its leaves are small near the land and broad touches far from it.
  const w = lerp(0.24, 1.15, smooth(30, 300, past(x, z)));
  const n = Math.min(70, (3.2 * tall) / (w * w));
  for (let k = 0; k < n; k++) {
    const onward = (draw() - 0.5) * 1.9;
    const b = draw() * Math.PI;
    const up = Math.sin(b);
    const lump = noise(
      (s + onward) / 1.1 + own * 50,
      up * 2.2 + (b > 1.57 ? 9 : 0),
    );
    const c = Math.cos(b) * (0.62 * (0.75 + 0.5 * lump));
    paint.bags.far.add({
      p: [
        x + sx * onward - sz * c,
        y + 0.1 + up * tall * (0.72 + 0.4 * lump),
        z + sz * onward + sx * c,
      ],
      n: normalized([
        -sz * Math.cos(b) * 0.8,
        0.35 + up,
        sx * Math.cos(b) * 0.8,
      ]),
      dir: [
        sx + 0.5 * (draw() - 0.5),
        0.6 * (draw() - 0.5),
        sz + 0.5 * (draw() - 0.5),
      ],
      w: w * (0.75 + 0.5 * draw()),
      h: w * (0.6 + 0.25 * draw()),
      mark: oneOf([MARK.leaves, MARK.ragged, MARK.clump], draw),
      row: own < 0.5 ? R.deep : R.leaf,
      tone: -0.15 + 0.17 * up + 0.16 * (lump - 0.5) + 0.04 * (draw() - 0.5),
      face: 0.6,
      seed: draw(),
    });
  }
}
