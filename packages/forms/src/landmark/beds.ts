// What is planted about a landmark and on its ledges: drifts of flowers where somebody
// tends it, and meadow, fern and bramble where nobody does.

import {
  TAU,
  type Vec3,
  along,
  drawsFrom,
  lerp,
  noise,
  oneOf,
} from "@gaia/numbers";
import * as planting from "../beds/index.ts";
import { type Draw, wobble } from "../beds/chance.ts";
import type { Ground } from "../beds/plot.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { pad } from "../paint/masses.ts";
import { Paint, TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { type PaintsThing, type Put, nearest } from "./cover.ts";
import type { Site } from "./site.ts";
import { levelAt } from "./trees.ts";

const DRIFTS = [
  [R.rose, R.violet, R.daisy],
  [R.coral, R.sun, R.daisy],
  [R.sky, R.violet, R.rose],
  [R.sun, R.daisy, R.violet],
] as const;
/** How tall the shared bushes are for their width. */
const FULL = [0.5, 0.68, 0.92, 1.25, 1.7] as const;
const HERE = { x: 0, z: 0 } as const;
const LEVEL = levelAt(0);

/** Where something may be planted. */
export interface Bedded {
  readonly x: number;
  readonly z: number;
  /** The height it is planted at. At 0 it stands on the ground. */
  readonly y?: number;
  /** From 0 in the front of a bed to 1 at its back. */
  readonly back: number;
}

interface Bush {
  readonly w: number;
  readonly h: number;
  readonly row: number | undefined;
  readonly leaf?: number;
  readonly n?: number;
}

const bushOf =
  (k: number): PaintsThing =>
  (paint, draw) =>
    planting.bush({ paint }, draw, LEVEL, {
      ...HERE,
      w: 0.8,
      h: (0.8 * k) / planting.swell(HERE),
      row: TINT,
      leaf: TINT,
      n: 600,
    });
const meadow: PaintsThing = (paint, draw) =>
  planting.meadow({ paint }, draw, LEVEL, {
    ...HERE,
    w: 0.5,
    h: 0.55,
    row: TINT,
    n: 18,
  });
const mat: PaintsThing = (paint, draw) =>
  planting.mat({ paint }, draw, LEVEL, { ...HERE, w: 0.7, row: TINT });

/** One stretch of garden. */
class Garden {
  readonly #paint: Paint;
  readonly #site: Site;
  readonly #plot: planting.Plot;
  readonly #draw: Draw;
  /** Turns the shared plants, apart from what decides which are planted. */
  readonly #turns: Draw;
  readonly #family: (typeof DRIFTS)[number];
  readonly #size: number;
  /** Bushes, meadows and mats are painted once for all and placed. Each still paints one of its own here, that nobody sees, for the draws it makes decide what is planted after it. */
  readonly #unseen: planting.Bed;

  constructor(site: Site, seed: number, draw: Draw, size: number) {
    this.#paint = new Paint(site.parts);
    this.#plot = new planting.Plot(this.#paint);
    this.#site = site;
    this.#draw = draw;
    this.#turns = drawsFrom(seed);
    this.#family = oneOf(DRIFTS, draw);
    this.#size = size * (1 + 0.12 * site.rank);
    this.#unseen = { paint: new Paint(site.parts) };
  }

  #place(
    key: string,
    paintIt: PaintsThing,
    at: Omit<Put, "turn" | "tone">,
  ): void {
    const { cover } = this.#site;
    cover.place(this.#paint, key, cover.next(key, 12), paintIt, {
      ...at,
      turn: wobble(this.#turns, 0.9),
      tone: wobble(this.#turns, 0.05),
    });
  }

  /** A bush from the shared ones, the nearest in shape and brought to its size. */
  #bush([x, y, z]: Vec3, ground: Ground, asked: Bush): void {
    const { w, row, leaf = R.leaf, n = 430 } = asked;
    planting.bush(this.#unseen, this.#draw, ground, { x, z, ...asked });
    const h = asked.h * planting.swell({ x, z });
    const k = nearest(FULL, (full) => (full * w) / h);
    this.#place(`bush ${k}`, bushOf(k), {
      p: [x, y, z],
      size: Math.sqrt((w / 0.8) * (h / (0.8 * k))),
      mark: 1,
      full: Math.min(1, n / 600),
      rows: { leaves: leaf, bloom: row },
    });
  }

  #meadow(
    [x, y, z]: Vec3,
    ground: Ground,
    asked: Pick<Bush, "w" | "h" | "n"> & { readonly row: number },
  ): void {
    const { w, row } = asked;
    planting.meadow(this.#unseen, this.#draw, ground, { x, z, ...asked });
    this.#place("meadow", meadow, {
      p: [x, y, z],
      size: w / 0.5,
      mark: Math.sqrt(w / 0.5),
      rows: { leaves: R.leaf, bloom: row },
    });
  }

  #mat(
    [x, y, z]: Vec3,
    ground: Ground,
    asked: {
      readonly w: number;
      readonly row: number;
      readonly flowers?: number;
    },
  ): void {
    const { w, row } = asked;
    planting.mat(this.#unseen, this.#draw, ground, { x, z, ...asked });
    this.#place("mat", mat, {
      p: [x, y, z],
      size: w / 0.7,
      mark: 1,
      rows: { leaves: R.leaf, bloom: row },
    });
  }

  /** By its own chance what stands in a place. Broad modeled leaves are for beds one can kneel at, and high on a ledge bushes do as well at a tenth of the cost. */
  #chance(y: number, back: number): number {
    const k = this.#draw();
    if (y <= 3) return k;
    if (!this.#site.isTended) return k >= 0.7 && k < 0.86 ? 0.2 : k;
    const isMiddle = back > 0.33 && back <= 0.66;
    return isMiddle && k >= 0.3 && k < 0.64 ? 0.9 : k;
  }

  plant({ x, z, y: up = 0, back }: Bedded): void {
    const y = up === 0 ? this.#site.ground(x, z) : up;
    const ground = levelAt(y);
    const zone = Math.min(2, Math.floor(noise(x * 0.35 + 7, z * 0.35 + 3) * 3));
    const row = this.#family[zone] as number;
    const k = this.#chance(y, back);
    const p: Vec3 = [x, y, z];
    if (!this.#site.isTended) this.#wild(p, ground, k, back);
    else if (back > 0.66) this.#behind(p, ground, k, row);
    else if (back > 0.33) this.#middle(p, ground, k, row);
    else this.#front(p, ground, k, row);
  }

  #behind(p: Vec3, ground: Ground, k: number, row: number): void {
    const s = this.#size;
    const at = { x: p[0], z: p[2] };
    const draw = this.#draw;
    const plot = this.#plot;
    if (k < 0.34) {
      planting.drift(plot, draw, ground, { ...at, n: 5, h: 1.05 * s, row });
    } else if (k < 0.62) {
      const own = row === R.sun ? R.sky : row;
      const size = { w: 0.55 * s, h: 0.75 * s };
      planting.hydrangea(plot, draw, ground, { ...at, ...size, row: own });
    } else {
      const flower = k < 0.8 ? row : undefined;
      const size = { w: 0.7 * s, h: 0.85 * s, n: 520 };
      this.#bush(p, ground, { ...size, row: flower });
    }
  }

  #middle(p: Vec3, ground: Ground, k: number, row: number): void {
    const s = this.#size;
    const at = { x: p[0], z: p[2] };
    const draw = this.#draw;
    const plot = this.#plot;
    if (k < 0.3) this.#meadow(p, ground, { w: 0.42 * s, h: 0.46 * s, row });
    else if (k < 0.5) planting.hosta(plot, draw, ground, { ...at, size: s });
    else if (k < 0.64) {
      planting.daylily(plot, draw, ground, { ...at, size: 0.8 * s });
    } else this.#bush(p, ground, { w: 0.58 * s, h: 0.52 * s, row });
  }

  #front(p: Vec3, ground: Ground, k: number, row: number): void {
    const s = this.#size;
    if (k < 0.6) {
      this.#mat(p, ground, { w: 0.62 * s, row });
      return;
    }
    const size = { x: p[0], z: p[2], w: 0.4 * s, h: 0.36 * s };
    planting.lavender(this.#plot, this.#draw, ground, size);
  }

  /** What has seeded itself. */
  #wild(p: Vec3, ground: Ground, k: number, back: number): void {
    const s = this.#size;
    const draw = this.#draw;
    if (k < 0.42) {
      this.#bush(p, ground, {
        w: 0.72 * s,
        h: lerp(0.4, 0.95, back) * s,
        leaf: k < 0.2 ? R.moss : R.leaf,
        row: k < 0.12 ? R.daisy : undefined,
        n: 640,
      });
    } else if (k < 0.7) {
      const row = oneOf([R.daisy, R.violet, R.sun], draw);
      this.#meadow(p, ground, { w: 0.5 * s, h: 0.55 * s, n: 12, row });
    } else if (k < 0.86) {
      const at = { x: p[0], z: p[2], size: 0.95 * s };
      planting.hosta(this.#plot, draw, ground, at);
    } else this.#mat(p, ground, { w: 0.7 * s, row: R.daisy, flowers: 40 });
  }

  done(): Paint {
    return this.#plot.done();
  }
}

/** Plants beds in these places. */
export function garden(
  site: Site,
  spots: readonly Bedded[],
  draw: Draw,
  size = 1,
): void {
  const [first] = spots;
  const seed =
    first === undefined
      ? 1
      : Math.round(1 + Math.abs(first.x * 311 + first.z * 173));
  const own = new Garden(site, seed, draw, size);
  for (const spot of spots) own.plant(spot);
  site.more.push(own.done());
}

/** How far an angle is from the way a landmark faces. */
export const aside = (a: number): number =>
  Math.abs(((a + Math.PI) % TAU) - Math.PI);

interface FootBeds {
  readonly n: number;
  readonly y?: number;
  /** Half the angle that is kept open before the door. */
  readonly clear: number;
  readonly size?: number;
}

/** Plants in clumps round the foot of a round thing, away from its door. */
export function footBeds(
  site: Site,
  draw: Draw,
  radius: number,
  { n, y = 0, clear, size = 1 }: FootBeds,
): void {
  const spots: Bedded[] = [];
  const o = draw() * 50;
  const many = site.isThriving ? Math.round(n * 1.6) : n;
  const least = site.isThriving ? 0.22 : 0.34;
  const put = (a: number, d: number, back: number): void => {
    spots.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, y, back });
  };
  for (let i = 0; i < many; i++) {
    const a = ((i + draw() * 0.8) / many) * TAU;
    if (aside(a) < clear || noise(a * 1.6 + o, 2) < least) continue;
    put(a, radius + 0.3, 0.8);
    if (draw() < 0.75) put(a + 0.06, radius + 0.95, 0.45);
    if (draw() < 0.45) put(a - 0.05, radius + 1.5, 0.1);
  }
  garden(site, spots, draw, size);
}

interface LedgeBush {
  readonly n?: number;
  readonly row?: number;
  /** The ramp of its flowers, if it has any. */
  readonly bloom?: number | undefined;
}

/** A shrub that has seeded itself in a wall or on a ledge. */
export function ledgeBush(
  { paint }: Site,
  p: Vec3,
  w: number,
  seed: number,
  { n = 260, row = R.leaf, bloom }: LedgeBush,
): void {
  pad(paint.bags.leaves, p, [w, w * 0.7, w], n, seed, {
    size: 0.07 + 0.03 * w,
    row,
    under: R.deep,
    low: -0.6,
    tone: -0.05,
    flex: 0.012,
    lump: 0.45,
  });
  if (bloom === undefined) return;
  const draw = drawsFrom(seed + 1);
  for (let i = 0; i < n * 0.2; i++) {
    const y = 0.1 + 0.9 * draw();
    const a = draw() * TAU;
    const e = Math.sqrt(1 - y * y);
    const d: Vec3 = [Math.cos(a) * e, y * 0.7, Math.sin(a) * e];
    paint.bags.bloom.add({
      p: along(p, d, w * 0.95),
      n: normalized(d),
      dir: [draw() - 0.5, draw() - 0.5, 0],
      w: 0.04,
      h: 0.036,
      mark: MARK.petal,
      row: bloom,
      tone: -0.04 + 0.1 * (draw() - 0.5),
      face: 0.8,
      seed: draw(),
      flex: 0.01,
    });
  }
}
