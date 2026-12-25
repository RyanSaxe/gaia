// The body of the painting. A stone is a light plane, a middle one and a dark one,
// and the edge between two of them is firm. Inside a plane lie many broad dry
// strokes in very close values, along it and a little across, so the brush can be
// seen and no patch stands out. Low down and in the gaps the color turns cooler.

import {
  type Stream,
  type Vec3,
  add,
  along,
  clamp,
  cross,
  distance,
  dot,
  lerp,
  noise,
  onto,
  scale,
  smooth,
  speckle,
  sub,
  totalOf,
  unit,
  oneOf,
} from "@gaia/numbers";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { levelAt, roll } from "./chances.ts";
import { edgesLit } from "./edges.ts";
import { ledges } from "./ledges.ts";
import { type Body, planeAt } from "./body.ts";
import { type Place, type Skin, onSkin } from "./skin.ts";
import { type Plane, type Stone, facets } from "./stone.ts";
import {
  type Canvas,
  type Look as Part,
  layOn,
  spread,
} from "../paint/touches.ts";
import {
  type Look,
  areaOf,
  beyond,
  looksOf,
  valued,
  wear,
  worn,
} from "./worn.ts";

/** Brush shapes that end in a taper or a ragged rim. A square end shows as a chip of its own, however close its value is. */
const BRUSH = [
  MARK.streak,
  MARK.ragged,
  MARK.streak,
  MARK.streak,
  MARK.blot3,
] as const;
const STROKES = 32;

/** Slate is darker than stone at the same value, so it is laid this much lighter and only the color is seen to turn. */
const COOL = 0.235;

/** Broad dry strokes that lie flat over a plane. Some of them may be cool, and some may go across. */
const strokes = (key: string, cool: number, crossing: number): Part => ({
  key,
  count: STROKES,
  variants: 24,
  bag: "solids",
  paintIt: (marks, draw, ao): void => {
    for (const [x, z] of spread(STROKES, draw)) {
      // Most lie along the plane, and `crossing` of them go a little across it. All are hardly lighter or darker than each other.
      const w = lerp(0.6, 1.4, draw());
      const isAcross = draw() < crossing;
      const mark = oneOf(BRUSH, draw);
      const side = draw() < 0.5 ? -1 : 1;
      const a = isAcross ? side * lerp(0.45, 0.95, draw()) : roll(draw, 0.34);
      const thick = mark === MARK.streak ? 1.25 : 1;
      const h = w * lerp(0.34, 0.56, draw()) * thick;
      const isCool = draw() < cool;
      marks.add({
        p: [x, 0, z],
        n: [0, 1, 0],
        dir: levelAt(a),
        w: isAcross ? w * 0.75 : w,
        h,
        mark,
        row: isCool ? R.slate : TINT,
        tone: isCool ? COOL + roll(draw, 0.03) : roll(draw, 0.066),
        ao,
        face: 0,
        lift: 0.05 + 0.03 * draw(),
        seed: draw(),
      });
    }
  },
});
export const DRY = strokes("rock/dry strokes", 0, 0.2);
const LOW = strokes("rock/cool strokes", 0.12, 0.2);
/** For a place beside an edge, where a stroke that went across would stick out past it. */
const BESIDE = strokes("rock/strokes beside an edge", 0, 0);

/** The way the hand keeps on each plane: near the bed of the stone or, on a stone that stands, near its fall. */
function waysOf(s: Stone): Vec3[] {
  const ends = facets(s).flatMap((g) => g.points);
  const span = (axis: 0 | 1 | 2): number =>
    Math.max(...ends.map((p) => p[axis])) -
    Math.min(...ends.map((p) => p[axis]));
  const stands = span(1) > 0.95 * Math.max(span(0), span(2));
  return s.planes.map(({ n }, i) => {
    const level = unit(cross(n, s.bed), [1, 0, 0]);
    const chance = speckle(i * 5 + 1, s.key * 17) - 0.5;
    const a = chance * 1.3 + (stands ? 1.45 : 0);
    return unit(
      add(scale(level, Math.cos(a)), scale(cross(n, level), Math.sin(a))),
    );
  });
}

/** Where a part may lie: a little over the skin, facing as it does there. */
interface Bed {
  readonly p: Vec3;
  readonly n: Vec3;
}

/** One stroke that is still to be laid. */
interface Stroke {
  readonly p: Vec3;
  /** The plane it lies on. */
  readonly i: number;
  readonly less: number;
  readonly open: number;
}

/** How far a place lies from the nearest other plane, and which one that is. */
interface Nearest {
  readonly j: number;
  readonly slack: number;
}

/** Eight ways round, as the hand feels for an edge. */
const ROUND = [0, 0.8, 1.57, 2.36, 3.14, 3.93, 4.71, 5.5] as const;

/** Lays broad strokes over the planes of one stone. */
class Brush {
  readonly #canvas: Canvas;
  readonly #body: Body;
  readonly #ways: readonly Vec3[];
  /** The size of a broad stroke, in meters. */
  readonly #size: number;
  readonly #high: number;

  constructor(canvas: Canvas, body: Body, size: number) {
    this.#canvas = canvas;
    this.#body = body;
    this.#ways = waysOf(body.s);
    this.#size = size;
    this.#high = Math.max(
      0.2,
      ...facets(body.s).flatMap((g) => g.points.map((p) => p[1])),
    );
  }

  wayOf(i: number): Vec3 {
    return this.#ways[i] as Vec3;
  }

  /** How the skin really lies about a place. */
  #bedAt(p: Vec3, way: Vec3, side: Vec3, far: number, most: number): Bed {
    const [a, b, c, d] = [
      scale(way, far),
      scale(side, far),
      scale(way, -far),
      scale(side, -far),
    ].map((to) => this.#body.faceAt(add(p, to)).p) as [Vec3, Vec3, Vec3, Vec3];
    const n = unit(cross(sub(b, d), sub(a, c)));
    const up = dot(n, cross(way, side)) < 0 ? scale(n, -1) : n;
    const middle = scale(add(add(a, b), add(c, d)), 0.25);
    const over = Math.max(
      ...[p, a, b, c, d].map((q) => dot(sub(q, middle), up)),
    );
    return { p: along(middle, up, Math.min(most * far, over) + 0.002), n: up };
  }

  /** How far a place on a plane lies past the plane's own edge, measured along it. Two planes that meet at a shallow angle hardly differ in depth there. */
  #past(i: number, p: Vec3): number {
    const { planes } = this.#body.s;
    const { n } = planes[i] as Plane;
    return planes.reduce(
      (most, q, k) =>
        k === i
          ? most
          : Math.max(most, (dot(q.n, p) - q.d) / slantOf(q.n, n, 0.12)),
      -1e9,
    );
  }

  /** The ramp of a stroke, how far its value drifts and whether it is a cool one. */
  #colorAt(
    q: Vec3,
    side: Vec3,
    way: Vec3,
    { i, less, open }: Stroke,
    step: number,
  ): { readonly row: number; readonly drift: number; readonly cool: number } {
    const { o, f, rows } = this.#body;
    const x = dot(q, way) * 1.3 * f + o + i * 7;
    const y = dot(q, side) * 3.4 * f + o;
    const low = 0.6 * smooth(0.45, 0.02, q[1] / this.#high);
    const mottled = noise(
      q[0] * 1.6 * f + o + 40,
      q[2] * 1.6 * f + q[1] * 2 * f,
    );
    const own = Math.floor(clamp(mottled, 0, 0.999) * rows.length);
    return {
      row: step > 1 ? R.lichen : (rows[own] as number),
      drift: less * 0.7 + 0.05 * (noise(x, y) - 0.5),
      cool: clamp(low + 0.8 * smooth(0.95, 0.5, open)),
    };
  }

  /** The plane whose value a part takes. A chip smaller than the part takes that of the plane around it. */
  #under(q: Vec3, i: number, way: Vec3, side: Vec3, far: number): number {
    const { s, sizes } = this.#body;
    const about = [1, -1].flatMap((a) => [
      along(q, way, a * far * 0.7),
      along(q, side, a * far * 0.7),
    ]);
    return [q, ...about]
      .map((x) => planeAt(s, x))
      .reduce(
        (a, b) => ((sizes[b] as number) > (sizes[a] as number) * 1.5 ? b : a),
        i,
      );
  }

  /** Lays one stroke, drawn in until every mark of it keeps to its plane, so the edge between two planes is firm and the outline against the sky is one smooth line. */
  put(stroke: Stroke, broad: number, way = this.wayOf(stroke.i)): void {
    const { s, out, sk } = this.#body;
    const { p, i } = stroke;
    const { n, d } = s.planes[i] as Plane;
    const side = cross(n, way);
    const far = 1.65 * broad;
    const e = wear(sk.of);
    // A face swells a little past its own plane.
    const rise = Math.min(0.03, Math.max(0, dot(n, p) - d));
    const isBroad = broad >= this.#size;
    let q = p;
    for (let k = 1; k > 0.2; k *= 0.8) {
      const w = broad * Math.max(0.5, k);
      const worst = ROUND.map((a) => {
        const to = add(
          scale(way, Math.cos(a) * (far * k + 1.45 * w)),
          scale(side, Math.sin(a) * (far * k + 0.85 * w)),
        );
        const x = add(q, to);
        const over = Math.max(
          this.#past(i, x) - (0.012 - 0.25 * e),
          out(x) - (0.001 + 0.05 * e) - rise,
        );
        return { to, out: over };
      }).reduce((a, b) => (b.out > a.out ? b : a));
      if (worst.out >= 0) {
        q = along(q, worst.to, isBroad ? -0.22 : -0.1);
        continue;
      }
      const isTop = n[1] > 0.3 && q[1] > 0.9;
      const bed = this.#bedAt(q, way, side, far * k * 0.8, isTop ? 0 : 0.05);
      // Near a worn edge the skin turns away, and a flat part would stand out from it and prick the outline.
      if (dot(bed.n, n) < 0.98) continue;
      this.#lay({ ...stroke, p: q }, bed, way, side, { k, far, w, isBroad });
      return;
    }
  }

  #lay(
    stroke: Stroke,
    bed: Bed,
    way: Vec3,
    side: Vec3,
    {
      k,
      far,
      w,
      isBroad,
    }: {
      /** The share of its full width it was drawn in to. */
      readonly k: number;
      readonly far: number;
      readonly w: number;
      readonly isBroad: boolean;
    },
  ): void {
    const { s, looks, rand } = this.#body;
    const { p: q, i } = stroke;
    const { n } = s.planes[i] as Plane;
    const on = this.#under(q, i, way, side, far * k);
    const { step, sun, shade } = looks[on] as Look;
    const { row, drift, cool } = this.#colorAt(q, side, way, stroke, step);
    const isChilled = rand.next() < smooth(0.15, 0.75, cool);
    const usual = isBroad ? DRY : BESIDE;
    layOn(
      this.#canvas,
      isChilled ? LOW : usual,
      {
        ...bed,
        wide: far * k,
        size: w,
        ...valued(n, sun + drift, shade + drift * 0.7),
        faces: n,
        full: Math.min(1, 0.35 + k),
        row,
      },
      { rand, way, stray: 0.1 },
    );
  }
}

/** How much farther one goes along a plane than straight out to reach another. */
const slantOf = (a: Vec3, b: Vec3, least: number): number =>
  Math.max(least, Math.sqrt(Math.max(0, 1 - dot(a, b) ** 2)));

/** The nearest edge of the plane a place lies on. */
function nearestEdge(s: Stone, i: number, p: Vec3): Nearest {
  const { n } = s.planes[i] as Plane;
  let j = -1;
  let slack = 1e9;
  for (const [k, q] of s.planes.entries()) {
    const d = (q.d - dot(q.n, p)) / slantOf(q.n, n, 0.25);
    if (k === i || d >= slack) continue;
    slack = d;
    j = k;
  }
  return { j, slack };
}

/** Keeps strokes on one plane at least `gap` meters from each other. Places left to chance lie in clumps with bare stone between them. */
function apart(gap: number): (p: Vec3, i: number) => boolean {
  const had: { readonly p: Vec3; readonly i: number }[] = [];
  return (p, i) => {
    if (had.some((q) => q.i === i && distance(q.p, p) < gap)) return false;
    had.push({ p, i });
    return true;
  };
}

/** Visits places on bare stone that a person can see, `per` to the square meter. */
function onBare(
  { sk, s, rand }: Body,
  per: number,
  visit: (at: Stroke) => void,
): void {
  onSkin(
    sk,
    per,
    () => rand.next(),
    ({ p, moss, open, less }: Place) => {
      if (moss > -0.01 || open < 0.3) return;
      const i = planeAt(s, p);
      const { n } = s.planes[i] as Plane;
      if (n[1] < -0.35 || (n[1] > 0.6 && p[1] > 1.2)) return;
      visit({ p, i, less, open });
    },
  );
}

interface Brushing {
  readonly rand: Stream;
  readonly most: number;
  readonly rows: readonly number[];
}

/** Lays the broad strokes, then finer ones where a plane runs out, because a broad one has to keep away from the edge. Those run along it, so none sticks out past it. */
function layStrokes(
  canvas: Canvas,
  body: Body,
  size: number,
  gap: number,
  most: number,
): void {
  const { s, rand } = body;
  const { paint } = canvas;
  const brush = new Brush(canvas, body, size);
  const start = paint.marks;
  const isFree = apart(gap);
  onBare(body, 5 / gap ** 2, (at) => {
    if (isFree(at.p, at.i)) brush.put(at, size);
  });
  const isClear = apart(0.62 * gap);
  const fine: (() => void)[] = [];
  onBare(body, 18 / gap ** 2, (at) => {
    const { p, i } = at;
    const { j, slack } = nearestEdge(s, i, p);
    if (j < 0 || slack > 2 * size || !isClear(p, i)) return;
    const { n } = s.planes[i] as Plane;
    const own = brush.wayOf(i);
    const edge = unit(cross(n, (s.planes[j] as Plane).n), own);
    const hand = 0.3 * (dot(edge, own) < 0 ? -1 : 1);
    const way = onto(add(edge, scale(own, hand)), n);
    fine.push(() => brush.put(at, 0.58 * size, way));
  });
  // The finer ones are taken in no order until the paint is spent, so no face is left out.
  for (let i = fine.length; i > 0 && paint.marks - start < most; i--) {
    const k = Math.floor(rand.next() * i);
    (fine[k] as () => void)();
    fine[k] = fine[i - 1] as () => void;
  }
}

/** Paints the faces of a stone. */
export function brushed(
  canvas: Canvas,
  sk: Skin,
  { rand, most, rows }: Brushing,
): void {
  const { s, r, at: heart } = sk.of;
  const o = rand.range(0, 90);
  // How much of the stone is bare and can be seen.
  const per = 500 / Math.max(0.02, totalOf([...sk.areas]));
  const seen: { readonly p: Vec3; readonly moss: number }[] = [];
  let bareCount = 0;
  onSkin(
    sk,
    per,
    () => rand.next(),
    ({ p, n, moss, open }) => {
      seen.push({ p, moss });
      if (moss < -0.01 && open > 0.3 && n[1] > -0.35) bareCount++;
    },
  );
  const bare = bareCount / per;
  if (bare < 0.004 || most < 16) return;
  const face = worn(sk.of);
  const body: Body = {
    sk,
    rand,
    s,
    looks: looksOf(s),
    sizes: s.planes.map((q) => areaOf(s, q.n)),
    rows,
    o,
    f: 1 / (0.3 + 0.5 * r),
    out: beyond(sk.of),
    faceAt: (p) => face(unit(sub(p, heart))),
    mossAt: (p) =>
      seen.reduce((a, b) => (distance(b.p, p) < distance(a.p, p) ? b : a)).moss,
  };
  // The strokes are broad for their stone, and broader still where too few of them would leave it bare.
  const size = Math.max(
    Math.min(0.2, 0.09 * r + 0.028),
    Math.sqrt((3 * bare) / (most * 0.6)),
  );
  const gap = Math.max(
    0.72 * (1.65 * size),
    Math.sqrt((0.7 * bare * STROKES) / (most * 0.6)),
  );
  layStrokes(canvas, body, size, gap, most);
  ledges(canvas, body);
  edgesLit(canvas, body);
}
