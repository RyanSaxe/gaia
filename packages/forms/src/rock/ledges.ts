// No large face of a stone is empty: a few broken ledges follow its bed across it.

import {
  type Vec3,
  add,
  along,
  clamp,
  cross,
  distance,
  dot,
  lerp,
  mix,
  noise,
  onto,
  scale,
  sub,
} from "@gaia/numbers";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { type Body, planeAt } from "./body.ts";
import { isHidden } from "./cracks.ts";
import { type Facet, type Plane, facets } from "./stone.ts";
import { type Canvas, dab } from "../paint/touches.ts";
import { type Look, valued, wear } from "./worn.ts";

/** The least face that gets ledges, in square meters. */
const LARGE = 0.9;

/** One piece of a ledge, in meters: `at` walks it from 0 to 1. */
interface Piece {
  readonly at: (t: number) => Vec3;
  readonly long: number;
  readonly thick: number;
  /** The plane it crosses, and the way down it. */
  readonly i: number;
  readonly down: Vec3;
}

/** Whether a piece may be laid between two places: on its own plane, clear of its edges, of the ground, of other stones and of moss. */
function isClear(body: Body, i: number, from: Vec3, to: Vec3): boolean {
  const { s, sk, out, mossAt } = body;
  const p = mix(from, to, 0.5);
  const most = 0.012 + 0.25 * wear(sk.of);
  const isOver = [-2.2, 2.2].some(
    (e) => out(along(p, sub(to, from), e)) > most,
  );
  return (
    planeAt(s, p) === i &&
    !isOver &&
    p[1] >= 0.05 &&
    !isHidden(sk, p, -0.03) &&
    mossAt(p) <= -0.04
  );
}

/** A worn light lip, the dark under it, and below that the shade, which fades. It follows the skin and runs out at both ends. */
function lay(
  { paint }: Canvas,
  body: Body,
  { at, long, thick, i, down }: Piece,
): void {
  const { rand, s, looks, rows, faceAt } = body;
  const steps = Math.max(4, Math.round(long / 0.17));
  const o = rand.range(0, 90);
  const { step, sun, shade } = looks[i] as Look;
  const row = step > 1 ? R.lichen : (rows[0] as number);
  const { n } = s.planes[i] as Plane;
  let last = faceAt(at(0)).p;
  for (let j = 1; j <= steps; j++) {
    const from = last;
    const to = faceAt(at(j / steps)).p;
    last = to;
    if (!isClear(body, i, from, to)) continue;
    const t = (j - 0.5) / steps;
    const uneven = lerp(0.6, 1.3, noise(j * 0.45 + o, 2));
    const full = Math.sin(Math.PI * t) ** 0.7 * uneven;
    const w = distance(from, to);
    const stroke = (
      below: number,
      [wide, high]: readonly [wide: number, high: number],
      by: number,
      mark: number,
      lift: number,
    ): void =>
      dab(paint.bags.solids, {
        p: along(mix(from, to, 0.5), down, below),
        n,
        dir: sub(to, from),
        w: wide,
        h: high,
        mark,
        row,
        ...valued(n, sun + by, shade + by * 0.7),
        face: 0,
        lift,
        seed: rand.next(),
      });
    if (j % 2 === 1) {
      const below = thick * rand.range(3, 4.4) * full;
      const mark = rand.pick([MARK.ragged, MARK.streak]);
      stroke(below, [w * 2, thick * 2.4 * full], -0.03, mark, 0.05);
    }
    const under: readonly [number, number] = [w * 1.5, thick * 1.5 * full];
    stroke(thick * 1.5 * full, under, -0.065, MARK.ragged, 0.055);
    stroke(0, [w * 0.95, thick * 0.5 * full], -0.13, MARK.dab, 0.06);
    if (j % 5 > 0) {
      const lip: readonly [number, number] = [w * 0.95, thick * 0.45 * full];
      stroke(-thick * 0.95 * full, lip, 0.085, MARK.streak, 0.065);
    }
  }
}

/** A face as one sees it, laid flat: `u` runs along its ledges and `v` down it. */
class Flat {
  readonly u: Vec3;
  readonly v: Vec3;
  readonly #middle: Vec3;
  readonly #rim: readonly (readonly [x: number, y: number])[];

  constructor({ n, points, middle }: Facet, way: Vec3) {
    const u = onto(way, n);
    this.u = cross(u, n)[1] > 0 ? scale(u, -1) : u;
    this.v = cross(this.u, n);
    this.#middle = middle;
    this.#rim = points.map((p) => {
      const by = sub(p, middle);
      return [dot(by, this.u), dot(by, this.v)];
    });
  }

  point(x: number, y: number): Vec3 {
    return add(this.#middle, add(scale(this.u, x), scale(this.v, y)));
  }

  /** Where it begins, and how far down it goes. A stone is sunk, and ledges are for what can be seen. */
  get span(): readonly [low: number, tall: number] {
    const ys = this.#rim.map(([, y]) => y);
    const low = Math.min(...ys);
    const down = this.v[1];
    const ground = down < -0.05 ? (0.16 - this.#middle[1]) / down : 1e9;
    return [low, Math.min(ground, Math.max(...ys)) - low];
  }

  /** Where a line across it at `y` meets its rim. */
  across(y: number): number[] {
    return this.#rim
      .flatMap((p, t) => {
        const q = this.#rim[(t + 1) % this.#rim.length] as typeof p;
        return p[1] < y === q[1] < y
          ? []
          : [lerp(p[0], q[0], (y - p[1]) / (q[1] - p[1]))];
      })
      .toSorted((a, b) => a - b);
  }
}

/** Ledges, each a chain of pieces that breaks off, steps aside and goes on. */
export function ledges(canvas: Canvas, body: Body): void {
  const { s, sizes } = body;
  for (const face of facets(s)) {
    const i = s.planes.findIndex((q) => q.n === face.n);
    const area = sizes[i] as number;
    if (area < LARGE || face.n[1] < -0.2 || face.n[1] > 0.8) continue;
    const flat = new Flat(face, cross(face.n, s.bed));
    const [, tall] = flat.span;
    if (tall < 0.4) continue;
    const count = area > 1.6 ? 3 : 2;
    for (let k = 0; k < count; k++) {
      ledge(canvas, body, { flat, area, i, k, count });
    }
  }
}

/** One ledge of a face, `k` of `count` from the top. */
function ledge(
  canvas: Canvas,
  body: Body,
  {
    flat,
    area,
    i,
    k,
    count,
  }: {
    readonly flat: Flat;
    readonly area: number;
    readonly i: number;
    readonly k: number;
    readonly count: number;
  },
): void {
  const { rand, o } = body;
  const [low, tall] = flat.span;
  let y = low + tall * ((k + rand.range(0.3, 0.75)) / count);
  const cuts = flat.across(y);
  if (cuts.length < 2) return;
  const start = cuts[0] as number;
  const whole = (cuts.at(-1) as number) - start;
  const long = whole * rand.range(0.45, 0.9);
  const isAtStart = rand.next() < 0.5;
  const end = start + (isAtStart ? long + 0.06 * whole : whole * 0.94);
  const usual = 0.35 + 0.35 * Math.sqrt(area);
  const thick = clamp(0.012 + 0.011 * Math.sqrt(area), 0.016, 0.045);
  /** Its height at a place, where the piece it is of begins at `from` and is `l` meters long. It wavers in long bends and small ones. */
  const heightAt = (u: number, from: number, l: number): number =>
    from +
    0.34 * l * (noise(u * 1.3 + o, k + i * 3) - 0.5) +
    0.05 * (noise(u * 5 + o, k + i * 3) - 0.5);
  let x = end - long;
  while (x < end - 0.15) {
    const l = Math.min(end - x, rand.range(0.4, 1) * usual);
    const [x0, y0] = [x, y];
    lay(canvas, body, {
      at: (t) => {
        const u = x0 + t * l;
        return flat.point(u, heightAt(u, y0, l));
      },
      long: l,
      thick: thick * rand.range(0.7, 1.2),
      i,
      down: flat.v,
    });
    x += l * rand.range(0.92, 1.12);
    y += rand.pick([-1, 1]) * thick * rand.range(1.5, 4);
  }
}
