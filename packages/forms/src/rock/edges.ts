// Edges that catch the sun are worn light, here and there, in a broken line.

import {
  type Vec3,
  add,
  along,
  clamp,
  distance,
  dot,
  lerp,
  mix,
  noise,
  smooth,
  sub,
  unit,
} from "@gaia/numbers";
import { SUN } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import type { Body } from "./body.ts";
import { levelAt, roll } from "./chances.ts";
import { isHidden } from "./cracks.ts";
import { type Plane, facets } from "./stone.ts";
import {
  type Canvas,
  type Look as Part,
  dab,
  layOn,
} from "../paint/touches.ts";
import { type Look, valued, wear } from "./worn.ts";

/** The worn light along an edge, two meters long: a thin line that breaks and starts again. */
export const WORN: Part = {
  key: "rock/worn edge",
  count: 16,
  variants: 24,
  bag: "solids",
  paintIt: (marks, draw, ao) => {
    const gap = lerp(-0.5, 0.5, draw());
    for (let i = 0; i < 16; i++) {
      const even = lerp(-1, 1, (i + draw()) / 16);
      const aside = even < gap ? -0.2 : 0.2;
      const x = Math.abs(even - gap) < 0.17 ? even + aside : even;
      const w = lerp(0.09, 0.24, draw());
      marks.add({
        p: [x, 0, roll(draw, 0.11)],
        n: [0, 1, 0],
        dir: levelAt(roll(draw, 0.26)),
        w,
        h: w * lerp(0.16, 0.34, draw()),
        mark: draw() < 0.5 ? MARK.streak : MARK.ragged,
        row: TINT,
        tone: roll(draw, 0.06),
        ao,
        face: 0,
        lift: 0.08,
        seed: draw(),
      });
    }
  },
};

/** An edge between two planes of a stone. */
interface Edge {
  readonly a: Vec3;
  readonly b: Vec3;
  readonly i: number;
  readonly j: number;
  /** The value of the lighter of its planes in the sun. */
  readonly lit: number;
}

/** The edges that catch the sun, each found once. */
function edgesOf({ s, looks }: Body, least: number): Edge[] {
  return facets(s).flatMap(({ n, points }) => {
    const i = s.planes.findIndex((q) => q.n === n);
    return points.flatMap((a, t): Edge[] => {
      const b = points[(t + 1) % points.length] as Vec3;
      const m = mix(a, b, 0.5);
      const j = s.planes.findIndex(
        (q) => q.n !== n && Math.abs(dot(q.n, m) - q.d) < 1e-4,
      );
      if (j < i || distance(a, b) < least || m[1] < 0.04) return [];
      const other = (s.planes[j] as Plane).n;
      const lit = Math.max((looks[i] as Look).sun, (looks[j] as Look).sun);
      const isDull = lit < 0.35 && dot(unit(add(n, other)), SUN) < 0.45;
      if (dot(n, other) > 0.93 || isDull) return [];
      return [{ a, b, i, j, lit }];
    });
  });
}

/** On a great stone the light runs along the edge as one thin line that breaks off and starts again. */
function lineAlong(
  { paint }: Canvas,
  body: Body,
  { a, b, i, j, lit }: Edge,
): void {
  const { sk, rand, rows, o, faceAt, mossAt } = body;
  const steps = Math.round(distance(a, b) / 0.1);
  let last = faceAt(mix(a, b, 0.04)).p;
  for (let k = 1; k <= steps; k++) {
    const from = last;
    const { p, n } = faceAt(mix(a, b, 0.04 + (0.92 * k) / steps));
    last = p;
    const thick = noise(k * 0.21 + o, i * 5 + j);
    if (thick < 0.42 || p[1] < 0.04) continue;
    if (isHidden(sk, p, -0.02) || mossAt(p) > -0.05) continue;
    dab(paint.bags.solids, {
      p: mix(from, p, 0.5),
      n,
      dir: sub(p, from),
      w: distance(from, p) * 0.95,
      h: 0.003 + 0.013 * smooth(0.42, 0.75, thick),
      mark: MARK.dab,
      row: rows[0] as number,
      ...valued(n, Math.min(0.84, lit + 0.1), 0.4),
      face: 0,
      lift: 0.05,
      seed: rand.next(),
    });
  }
}

/** On a small stone it is a few worn places, each a part. */
function placesAlong(
  canvas: Canvas,
  body: Body,
  { a, b, i, lit }: Edge,
  long: number,
): void {
  const { sk, rand, rows, o, f, out, faceAt, mossAt } = body;
  const l = distance(a, b);
  const count = Math.max(1, Math.round(l / (1.7 * long)));
  const way = unit(sub(b, a));
  const half = Math.min(long, 0.42 * l);
  const most = 0.004 + 0.2 * wear(sk.of);
  for (let k = 0; k < count; k++) {
    const x = mix(a, b, (k + 0.5) / count);
    const { p, n } = faceAt(x);
    const chance = noise(x[0] * 2.6 * f + o, (x[1] + x[2]) * 2.6 * f + i);
    if (chance < 0.4 || p[1] < 0.03) continue;
    if (isHidden(sk, p, -0.02) || mossAt(p) > -0.05) continue;
    const outAt = (e: number): number => out(along(p, way, e * half));
    if (Math.max(outAt(-1.15), outAt(1.15)) > most) continue;
    layOn(
      canvas,
      WORN,
      {
        p: along(p, n, -Math.max(0, outAt(-1), outAt(1))),
        n,
        wide: half,
        size: half,
        ...valued(n, Math.min(0.84, lit + 0.1), 0.4),
        full: rand.range(0.5, 0.95),
        row: rows[0] as number,
      },
      { rand, way, stray: 0.02 },
    );
  }
}

export function edgesLit(canvas: Canvas, body: Body): void {
  const { s, sk } = body;
  const { r } = sk.of;
  const long = clamp(0.3 * r, 0.05, 0.34);
  for (const edge of edgesOf(body, 0.8 * long)) {
    const { a, b, i, j } = edge;
    if (distance(a, b) <= 0.6 || r <= 0.6) {
      placesAlong(canvas, body, edge, long);
      continue;
    }
    // Against the sky the line would only fray the outline.
    const up = Math.max(
      (s.planes[i] as Plane).n[1],
      (s.planes[j] as Plane).n[1],
    );
    const isSkyline = up > 0.6 && mix(a, b, 0.5)[1] > 1;
    if (!isSkyline) lineAlong(canvas, body, edge);
  }
}
