// Lays grown trees, bushes and soft touches of shade on the far hills.

import {
  MARK,
  PER_MARK,
  Paint,
  type Parts,
  R,
  SUN,
  normalized,
} from "@gaia/forms";
import { TAU, type Vec3, noise, oneOf } from "@gaia/numbers";
import type { Draw } from "../relief/stones.ts";
import type { Country } from "./country.ts";
import type { GrownBush, Nursery, Range, Stock, TreeKind } from "./nursery.ts";

/** Meters past the edge up to which a tree is painted finely and throws a shadow. A bush is painted finely up to half of that. */
const CLOSE = 66;

/** The way from the sun over the ground. */
const AWAY = normalized([-SUN[0], 0, -SUN[2]]);

/** Wood gathered from many trees. */
interface Pile {
  readonly casts: boolean;
  readonly positions: number[];
  readonly normals: number[];
  readonly rows: number[];
  readonly tone: number[];
  readonly index: number[];
}

/** Where a grown plant is stamped. */
interface Stamp {
  readonly p: Vec3;
  /** How much larger it is than it was grown. */
  readonly size: number;
  readonly tone: number;
  readonly row: number;
  /** How fast the ground rises along x and z. A low plant follows it. */
  readonly rise?: readonly [number, number];
}

/** A soft flat touch on the ground. */
interface Touch {
  readonly x: number;
  readonly z: number;
  readonly dir: Vec3;
  /** Half its length and half its width. */
  readonly w: number;
  readonly h: number;
  readonly tone: number;
  readonly seed: number;
}

interface Bush {
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly tone: number;
  readonly row: number;
}

/** A tree of the woods. */
interface Tree {
  readonly x: number;
  readonly z: number;
  readonly kind: TreeKind;
  readonly high: number;
  /** Whether all of it shows, and not its top alone. */
  readonly isWhole: boolean;
}

/** Copies the wood of a tree that reaches above `from` to a pile. */
function hew(pile: Pile, { wood, from }: Stock, p: Vec3, size: number): void {
  for (const { surface, row, tone } of wood) {
    const { positions, normals, index } = surface;
    const put = new Map<number, number>();
    const placed = (i: number): number => {
      const had = put.get(i);
      if (had !== undefined) return had;
      const own = pile.rows.length;
      put.set(i, own);
      for (let k = 0; k < 3; k++) {
        const at = positions[i * 3 + k] as number;
        pile.positions.push((p[k] as number) + at * size);
        pile.normals.push(normals[i * 3 + k] as number);
      }
      pile.rows.push(row);
      pile.tone.push(tone + (surface.tone?.[i] ?? 0));
      return own;
    };
    for (let t = 0; t < index.length; t += 3) {
      const corners = index.slice(t, t + 3);
      const isUnder = corners.every(
        (i) => (positions[i * 3 + 1] as number) < from,
      );
      if (!isUnder) pile.index.push(...corners.map(placed));
    }
  }
}

export class Planting {
  readonly paint: Paint;
  readonly country: Country;
  readonly draw: Draw;
  readonly #grown: Nursery;
  /** The wood lies in pieces of the round, so that what stands behind the eye is not drawn. */
  readonly #timber = new Map<string, Pile>();

  constructor(country: Country, grown: Nursery, draw: Draw, parts: Parts) {
    this.paint = new Paint(parts);
    this.country = country;
    this.draw = draw;
    this.#grown = grown;
  }

  /** A number from -0.5 to 0.5 times `much`. */
  stray(much: number): number {
    return much * (this.draw() - 0.5);
  }

  #stamp(
    strokes: Float32Array,
    { p, size, tone, row, rise = [0, 0] }: Stamp,
  ): void {
    const { numbers } = this.paint.bags.far;
    const turn = this.draw();
    for (let i = 0; i < strokes.length; i += PER_MARK) {
      const at = (k: number): number => strokes[i + k] as number;
      const y = at(1) + at(0) * rise[0] + at(2) * rise[1];
      numbers.push(p[0] + at(0) * size, p[1] + y * size, p[2] + at(2) * size);
      numbers.push(at(3) * size, at(4), at(5), at(6), at(7) * size);
      numbers.push(at(8), at(9), at(10), 0.006, at(12), row, at(14) + tone);
      numbers.push(at(15), at(16), at(17), (at(18) + turn) % 1, 0);
    }
  }

  /** Lays a touch no longer than the ground stays flat under it, or it would hang in the air beyond a crest. */
  touch({ x, z, dir, w, h, tone, seed }: Touch): void {
    const { country, paint } = this;
    const { height } = country;
    const y = height(x, z);
    const [dx, dz] = country.rise(x, z);
    const hangs = (far: number, ux: number, uz: number): boolean =>
      [far, -far, far / 2, -far / 2].some(
        (d) =>
          y + (dx * ux + dz * uz) * d - height(x + ux * d, z + uz * d) > 0.25,
      );
    const fitting = (most: number, ux: number, uz: number): number => {
      let far = most;
      for (let k = 0; k < 6 && hangs(far, ux, uz); k++) far *= 0.7;
      return hangs(far, ux, uz) ? 0 : far;
    };
    const l = Math.hypot(dir[0], dir[2]);
    const long = fitting(w, dir[0] / l, dir[2] / l);
    const wide = fitting(h, -dir[2] / l, dir[0] / l);
    if (long === 0 || wide === 0) return;
    paint.bags.stains.add({
      p: [x, y + Math.min(0.35, 0.09 * long), z],
      n: normalized([-dx, 1, -dz]),
      dir,
      w: long,
      h: wide,
      mark: MARK.puff,
      row: R.lawn,
      tone,
      face: 0,
      seed,
    });
  }

  /** Shade under a tree, lying on the slope of the hill and stretched away from the sun. */
  shade(x: number, z: number, wide: number): void {
    for (const i of [0, 1]) {
      const out = 0.2 + 0.5 * i;
      this.touch({
        x: x + AWAY[0] * wide * out,
        z: z + AWAY[2] * wide * out,
        dir: AWAY,
        w: wide * (1.25 - 0.2 * i),
        h: wide * 0.85,
        tone: -0.22,
        seed: this.draw(),
      });
    }
  }

  /** Neighbors are of one kind, as they are in a wood. */
  kindAt(x: number, z: number): TreeKind {
    const k = this.country.firry(x, z) + this.stray(0.16);
    if (k > 0.62) return "fir";
    return k < 0.27 ? "birch" : "broad";
  }

  #rowOf(kind: TreeKind, x: number, z: number): number {
    const { o } = this.country;
    if (kind === "birch") return R.birch;
    if (kind === "fir") {
      const pale = noise(x / 40, z / 40 + 5 * o) + this.stray(0.4);
      return pale > 0.5 ? R.oak : R.deep;
    }
    const mossy = noise(x / 60 + 3 * o, z / 60) + this.stray(0.3);
    return mossy > 0.52 ? R.moss : R.oak;
  }

  tree({ x, z, kind, high, isWhole }: Tree): void {
    const { country } = this;
    const one = oneOf(this.#grown[kind], this.draw);
    const size = high / one.h;
    const e = country.past(x, z);
    const foot = isWhole ? country.height(x, z) : country.lie(x, z)[0];
    const slope = isWhole ? Math.hypot(...country.rise(x, z)) : 0;
    const sink = 0.25 + 0.5 * Math.min(1.4, slope);
    const p: Vec3 = [x, foot - sink, z];
    const isClose = e < CLOSE;
    const farther: Range = e < 180 ? "near" : "far";
    const stock = one[isClose ? "close" : farther][isWhole ? 0 : 1];
    const tone = country.sunny(x, z) + this.stray(0.05);
    const row = this.#rowOf(kind, x, z);
    this.#stamp(stock.strokes, { p, size, tone, row });
    const turn = (Math.atan2(z, x) + Math.PI) / TAU;
    hew(this.#pile(isClose, Math.floor(turn * 12) % 12), stock, p, size);
  }

  /** Only wood that is near throws a shadow. */
  #pile(casts: boolean, slice: number): Pile {
    const id = `${casts}|${slice}`;
    const had = this.#timber.get(id);
    if (had !== undefined) return had;
    const pile: Pile = {
      casts,
      positions: [],
      normals: [],
      rows: [],
      tone: [],
      index: [],
    };
    this.#timber.set(id, pile);
    return pile;
  }

  /** The hillside at the land's end is too steep for low bushes, which would lie on it like a cloth. It has thickets of its own. */
  isSteep(x: number, z: number): boolean {
    return Math.hypot(...this.country.rise(x, z)) > 0.6;
  }

  bush({ x, z, size, tone, row }: Bush): void {
    const { country } = this;
    const one = oneOf(this.#grown.bush, this.draw);
    const e = country.past(x, z);
    const farther: Range = e < 130 ? "near" : "far";
    const strokes = one[e < CLOSE / 2 ? "close" : farther];
    this.#stamp(this.isSteep(x, z) ? new Float32Array() : strokes, {
      p: [x, country.height(x, z) - 0.3 * size, z],
      size,
      tone,
      row,
      rise: country.rise(x, z),
    });
  }

  /** A bush among the stems of a wood, `low` meters under the ground. `size` and `tone` are drawn after the bush itself. */
  under(
    range: keyof GrownBush,
    [x, z]: readonly [number, number],
    low: number,
    look: () => Pick<Stamp, "size" | "tone" | "row">,
  ): void {
    const { country } = this;
    const strokes = oneOf(this.#grown.bush, this.draw)[range];
    const p: Vec3 = [x, country.height(x, z) - low, z];
    this.#stamp(strokes, { p, ...look(), rise: country.rise(x, z) });
  }

  /** Lays all wood that was gathered. */
  done(): void {
    for (const pile of this.#timber.values()) {
      const { positions, normals, index, rows, tone, casts } = pile;
      this.paint.washes.push({
        mesh: { positions, normals, index },
        row: rows,
        tone,
        patch: 1.6,
        rough: 0.12,
        cast: casts,
        apart: true,
      });
    }
  }
}
