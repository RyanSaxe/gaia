// What a hillside wears, so that its size can be read from across a valley: tracks
// that beasts have trodden along it, tongues of longer and of drier grass, and low
// scrub where a fold gathers water. Level ground has none of it. Each thing has its
// own seed and place, so squares may be painted in any order.

import { MARK, R, normalized } from "@gaia/forms";
import {
  type Vec3,
  add,
  along,
  clamp,
  drawsFrom,
  fbm,
  lerp,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { type Standing, bramble } from "./bushes.ts";
import { CHUNK } from "./laid.ts";
import type { Land } from "./land.ts";
import { type Draw, type Near, boulder } from "./stones.ts";

/** How the land lies at a point over a few strides. */
interface Slope {
  readonly steep: number;
  /** How far it lies under what is about it. */
  readonly hollow: number;
  /** The level way along it. */
  readonly ax: number;
  readonly az: number;
  readonly n: Vec3;
}

function slopeAt({ height }: Land, x: number, z: number): Slope {
  const e = 2.2;
  const gx = (height(x + e, z) - height(x - e, z)) / (2 * e);
  const gz = (height(x, z + e) - height(x, z - e)) / (2 * e);
  const steep = Math.hypot(gx, gz);
  const about =
    (height(x + 5, z) +
      height(x - 5, z) +
      height(x, z + 5) +
      height(x, z - 5)) /
    4;
  return {
    steep,
    hollow: about - height(x, z),
    ax: -gz / (steep || 1),
    az: gx / (steep || 1),
    n: normalized([-gx, 1, -gz]),
  };
}

const whole = (draw: Draw): number => Math.trunc(draw() * 1e9);

/** The same thing as it is painted a step coarser. */
const coarser = (site: Standing): Standing => ({
  ...site,
  fine: Math.min(2, site.fine + 1) as Near,
});

/** Meters between places where something may lie on a long climb. */
const CLIMB = 5;

/**
 * What a long climb wears besides its light and shade: scrub that gathers in its
 * hollows and thins out toward its foot, and stones that have come to rest on it. Only where the land rises some three meters within sixteen, so meadows have
 * none.
 */
function climbOn(site: Standing, i: number, j: number): void {
  const { land } = site;
  const n = Math.ceil(CHUNK / CLIMB);
  for (let b = 0; b < n; b++) {
    for (let a = 0; a < n; a++) {
      const draw = drawsFrom(
        ((a + i * 97) * 83492791) ^
          ((b + j * 89) * 19349663) ^
          (land.plan.seed + 77),
      );
      const x = i * CHUNK + ((a + draw()) * CHUNK) / n;
      const z = j * CHUNK + ((b + draw()) * CHUNK) / n;
      const slope = slopeAt(land, x, z);
      if (slope.steep < 0.14 || slope.steep > 0.95) continue;
      if (land.worn(x, z) > 0.1 || land.damp(x, z) > 0.3) continue;
      if (land.rock(x, z) > 0.05) continue;
      climbAt(site, draw, x, z, slope);
    }
  }
}

function climbAt(
  site: Standing,
  draw: Draw,
  x: number,
  z: number,
  { hollow, ax, az }: Slope,
): void {
  const { land } = site;
  const { height } = land;
  const [ux, uz] = [-az, ax];
  const h = height(x, z);
  const below = Math.abs(height(x + ux * 14, z + uz * 14) - h);
  const above = Math.abs(h - height(x - ux * 14, z - uz * 14));
  const long = smooth(2.4, 4, (below + above) * 0.57);
  if (long <= 0) return;
  // 0 at the brow of the climb to 1 at its foot.
  const down = smooth(0.8, 0.2, below / (below + above + 0.01));
  const company = smooth(0.44, 0.6, noise(x / 21 + 4, z / 21 + 60));
  const gathers = 0.1 + 0.45 * smooth(0.02, 0.3, hollow);
  const own = drawsFrom(whole(draw));
  const near = (v: number, far: number): number => v + (own() - 0.5) * far;
  if (own() < long * company * gathers * lerp(1, 0.25, down)) {
    for (let k = 2 + Math.trunc(own() * 4); k > 0; k--) {
      const wide = lerp(0.5, 1.5, own() ** 1.5) * lerp(1, 0.6, down);
      const sx = near(x, 4.5);
      const sz = near(z, 4.5);
      bramble(coarser(site), own, {
        at: [sx, height(sx, sz) - 0.12, sz],
        wide,
        high: wide * (0.6 + 0.4 * own()),
      });
    }
  }
  const stony = smooth(0.5, 0.66, noise(x / 27 + 80, z / 27 + 3));
  if (own() >= 0.05 * long * stony) return;
  for (let k = 1 + Math.trunc(own() * 3); k > 0; k--) {
    boulder(site, own, {
      x: near(x, 3),
      z: near(z, 3),
      size: 0.2 + 0.8 * own() ** 2,
      tone: -0.08,
      row: R.stone,
    });
  }
}

/** Meters between places where a hillside may wear something. */
const PLOT = 6;

/** What one plot of a hillside is painted with. */
interface Plot {
  readonly x: number;
  readonly z: number;
  readonly at: Slope;
  /** How much of a slope it is, and so how much it wears. */
  readonly slope: number;
}

class Wear {
  readonly #site: Standing;
  /** Seen from afar only the broad things count, and they are laid broader. */
  readonly #wide: number;
  readonly #much: number;

  constructor(site: Standing) {
    this.#site = site;
    this.#wide = [1, 1.15, 1.7][site.fine] as number;
    this.#much = [0.4, 1.7, 0.2][site.fine] as number;
  }

  #isOpen(x: number, z: number): boolean {
    const { land } = this.#site;
    return land.worn(x, z) < 0.1 && land.damp(x, z) < 0.3;
  }

  square(i: number, j: number): void {
    const { land } = this.#site;
    const draw = drawsFrom((i * 83492791) ^ (j * 19349663) ^ land.plan.seed);
    const n = CHUNK / PLOT;
    for (let k = 0; k < n * n; k++) {
      const q = drawsFrom(whole(draw));
      const x = i * CHUNK + ((k % n) + q()) * PLOT;
      const z = j * CHUNK + (Math.floor(k / n) + q()) * PLOT;
      const at = slopeAt(land, x, z);
      if (at.steep < 0.1 || at.steep > 0.8 || !this.#isOpen(x, z)) continue;
      // Each kind of thing has its own dice, because not all of them are painted at every distance.
      const beasts = drawsFrom(whole(q));
      const grass = drawsFrom(whole(q));
      const scrub = drawsFrom(whole(q));
      const slope = this.#much * smooth(0.1, 0.24, at.steep);
      const plot = { x, z, at, slope };
      this.#track(plot, beasts);
      // The hillside at the land's end is far steeper and has thickets of its own: broad touches would lie on it like smears.
      const isEnd = (land.wild.slope(x, z) ?? -Infinity) > -14;
      if (this.#site.fine > 0 && !isEnd) this.#tongues(plot, grass);
      this.#scrub(plot, scrub, isEnd);
    }
  }

  /** A track goes along the hill and keeps its height, a hand's breadth cut into the turf: shade under its upper side and a worn pale tread. */
  #track({ x, z, slope }: Plot, beasts: Draw): void {
    const { land } = this.#site;
    const common = smooth(0.36, 0.52, noise(x / 44 + 19, z / 44));
    if (beasts() >= 0.5 * slope * common) return;
    const tread = drawsFrom(whole(beasts));
    const h = land.height(x, z);
    const side = beasts() < 0.5 ? 1 : -1;
    const steps = 6 + Math.trunc(beasts() * 9);
    let [px, pz] = [x, z];
    for (let s = 0; s < steps; s++) {
      const o = slopeAt(land, px, pz);
      if (o.steep < 0.08 || !this.#isOpen(px, pz)) break;
      // It strays no more than a little from the height it started at.
      const back = clamp((h - land.height(px, pz)) / o.steep, -0.5, 0.5);
      const dx = o.ax * side + o.az * back * 0.5;
      const dz = o.az * side - o.ax * back * 0.5;
      const l = Math.hypot(dx, dz);
      const nx = px + (dx / l) * 1.8;
      const nz = pz + (dz / l) * 1.8;
      const thin = Math.min(1, 0.35 + s / 3, 0.35 + (steps - s) / 3);
      this.#pace([px, pz], [nx, nz], o, thin, beasts, tread);
      [px, pz] = [nx, nz];
    }
  }

  /** One pace of a track. Seen from across a valley it is one thin shade. Close by it is trodden turf: short soft touches that lie apart and stray, never a ruled line. */
  #pace(
    [px, pz]: readonly [number, number],
    [nx, nz]: readonly [number, number],
    { n, ax, az }: Slope,
    thin: number,
    beasts: Draw,
    tread: Draw,
  ): void {
    const { land, canvas, fine } = this.#site;
    const { stains } = canvas.paint.bags;
    const { height } = land;
    const tone = land.tone(px, pz);
    const [mx, mz] = [(px + nx) / 2, (pz + nz) / 2];
    const p: Vec3 = [mx, height(mx, mz), mz];
    const way: Vec3 = [nx - px, height(nx, nz) - height(px, pz), nz - pz];
    const up: Vec3 = [az, 0, -ax];
    const touch = { n, face: 0, lift: 0.03 };
    if (fine > 1) {
      stains.add({
        ...touch,
        p: along(p, up, 0.16),
        dir: way,
        w: 1.2,
        h: 0.13 * this.#wide * thin,
        mark: MARK.flat,
        row: R.lawn,
        tone: tone - 0.12,
        seed: beasts(),
      });
      return;
    }
    for (const [across, deep, row] of [
      [0.17, -0.075, R.lawn],
      [0, 0.03, R.wild],
      [-0.04, 0.045, R.lawn],
    ] as const) {
      if (tread() < 0.3) continue;
      const onward = tread() - 0.5;
      const stray = (tread() - 0.5) * 0.16;
      const size = (0.3 + 0.3 * tread()) * thin;
      stains.add({
        ...touch,
        p: along(along(p, way, onward), up, across + stray),
        dir: along(way, up, (tread() - 0.5) * 0.7),
        w: size,
        h: size * (0.26 + 0.2 * tread()),
        mark: oneOf([MARK.dab, MARK.blot, MARK.ragged], tread),
        row,
        tone: tone + deep,
        seed: tread(),
      });
    }
  }

  /** Grass changes in long tongues that lie along the hill: ripe where it is dry and high, deep and cool in the hollows. Underfoot the ground cover shows this itself. */
  #tongues({ x, z, at, slope }: Plot, grass: Draw): void {
    const { land, canvas } = this.#site;
    if (grass() >= 1.1 * slope) return;
    const field = fbm(x / 34 + 7, z / 26 + 3, 2);
    const isRipe = field > 0.52;
    if (grass() >= smooth(0.02, 0.1, Math.abs(field - 0.52))) return;
    for (let k = 2 + Math.trunc(grass() * 2); k > 0; k--) {
      const u = (grass() - 0.5) * 6;
      const v = (grass() - 0.5) * 3.4;
      const sx = x + at.ax * u + at.az * v;
      const sz = z + at.az * u - at.ax * v;
      const o = slopeAt(land, sx, sz);
      const w = (1.6 + 1.9 * grass()) * this.#wide;
      if (o.steep < 0.07 || !this.#isOpen(sx, sz)) continue;
      const row = (): number => {
        if (isRipe) return grass() < 0.45 ? R.wild : R.lawn;
        return grass() < 0.5 ? R.moss : R.lawn;
      };
      canvas.paint.bags.stains.add({
        p: [sx, land.height(sx, sz), sz],
        n: o.n,
        dir: [o.ax, 0, o.az],
        w,
        h: w * (0.2 + 0.14 * grass()),
        mark: oneOf([MARK.ragged, MARK.flat, MARK.dab], grass),
        row: row(),
        tone:
          land.tone(sx, sz) + (isRipe ? 0.03 : -0.06) + 0.03 * (grass() - 0.5),
        face: 0,
        lift: 0.03,
        seed: grass(),
      });
    }
  }

  /** Scrub stands in the folds, low and rounded, a few bushes together. Each has its own dice, for a bush takes fewer marks from afar, and as many stand there as near. */
  #scrub({ x, z, at }: Plot, scrub: Draw, isEnd: boolean): void {
    const { land } = this.#site;
    const share =
      0.088 * smooth(0.1, 0.24, at.steep) * smooth(0.14, 0.4, at.hollow);
    if (scrub() >= share) return;
    for (let k = 1 + Math.trunc(scrub() * 2); k > 0; k--) {
      const wide = 0.45 + 0.6 * scrub();
      const high = wide * (0.6 + 0.4 * scrub());
      const sx = x + (scrub() - 0.5) * 3;
      const sz = z + (scrub() - 0.5) * 3;
      const own = drawsFrom(whole(scrub));
      if (isEnd || !this.#isOpen(sx, sz)) continue;
      const foot = add([sx, land.height(sx, sz), sz], [0, -0.1, 0]);
      bramble(coarser(this.#site), own, { at: foot, wide, high });
    }
  }
}

/** Lays all of it on the square (i, j). */
export function wearOn(site: Standing, i: number, j: number): void {
  climbOn(site, i, j);
  new Wear(site).square(i, j);
}
