// Trees on and about a landmark. A tree is grown mark by mark, and then its leaves
// and its bark are gathered into shared sprays and strips, each at the place, the
// light, the shade and the fullness of the marks it stands for.

import {
  TAU,
  type Vec3,
  add,
  along,
  cross,
  dot,
  drawsFrom,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import type { Ground } from "../beds/plot.ts";
import { birches, crownTree } from "../crowns/index.ts";
import { Cubes } from "../cubes.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Marks, PER_MARK } from "../paint/marks.ts";
import { type Paint, TINT, rankOf } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import {
  ASIDE,
  type PaintsThing,
  bell,
  facing,
  fill,
  squared,
} from "./cover.ts";
import { type Site, seedOf } from "./site.ts";

/** Level ground at a height. */
export const levelAt = (y: number): Ground => ({
  height: () => y,
  normal: () => UP,
  tone: () => -0.1,
  onPath: () => 0,
});

/** A mark as its numbers have it. */
const MIDDLE = 0;
const HALF_WIDE = 3;
const FACING = 4;
const HALF_HIGH = 7;
const WAY = 8;
const ROW = 13;
const TONE = 14;
const vecAt = (of: readonly number[], i: number): Vec3 => [
  of[i] as number,
  of[i + 1] as number,
  of[i + 2] as number,
];

const SPRAYS = 128;
const LEAVES = 56;
/** The side of a crown that each variant of a spray looks out from. */
const LOOKS = Array.from({ length: SPRAYS }, (_, i): Vec3 => {
  const y = 1 - (2 * (i + 0.5)) / SPRAYS;
  const e = Math.sqrt(1 - y * y);
  return [Math.cos(i * 2.39996) * e, y, Math.sin(i * 2.39996) * e];
});
const SMALL = [
  MARK.birch,
  MARK.birch,
  MARK.ragged,
  MARK.birch,
  MARK.leaves,
] as const;
const BROAD = [MARK.birch, MARK.ragged, MARK.birch] as const;

/** A spray of leaves, one unit from its middle to its edge. Its leaves are one unit long. */
const spray: PaintsThing = ({ bags: { canopy } }, draw, variant) => {
  for (let j = 0; j < LEAVES; j++) {
    // One in eight is a broad dab behind the rest, spread evenly over the order in which a sparse spray loses its marks.
    const order = Math.floor(rankOf(j) * LEAVES);
    const isUnder = order % 8 === 3;
    const k = (isUnder ? 0.62 : 1) * draw() ** 0.45;
    const h = draw() * TAU;
    const v = 1 - 2 * draw();
    const w = Math.sqrt(1 - v * v);
    const o: Vec3 = [Math.cos(h) * w * k, v * k * 0.62, Math.sin(h) * w * k];
    const rise = dot(o, SUNUP);
    const size = isUnder ? 1.7 : 0.7 + 0.6 * draw();
    canopy.add({
      p: along(o, LOOKS[variant] as Vec3, isUnder ? -0.35 : 0),
      n: [draw() - 0.5, draw() - 0.5, draw() - 0.5],
      dir: [draw() - 0.5, draw() - 0.75, draw() - 0.5],
      w: size,
      h: size * 0.85,
      mark: oneOf<number>(isUnder ? BROAD : SMALL, draw),
      row: TINT,
      tone: (isUnder ? -0.035 : 0.06 * rise) + wobble(draw, 0.016),
      face: 0.6,
      seed: draw(),
      flex: 0.02,
    });
  }
};

/** A run of leaves that were painted as one spray. */
interface Run {
  readonly from: number;
  to: number;
  /** The sums of the places and the values of its leaves so far. */
  sum: Vec3;
  tone: number;
}

/** Gives the leaves of a tree to shared sprays. */
class Spraying {
  readonly #site: Site;
  readonly #tree: Paint;
  readonly #of: readonly number[];
  readonly #draw: Draw;
  /** How long a usual leaf is. */
  readonly #usual: number;
  /** What no spray took. */
  readonly #left: number[] = [];

  constructor(site: Site, tree: Paint) {
    this.#site = site;
    this.#tree = tree;
    const { numbers } = tree.bags.canopy;
    this.#of = [...numbers];
    this.#draw = drawsFrom(site.cover.uses.length + 5);
    let usual = 0;
    for (let i = HALF_WIDE; i < numbers.length; i += PER_MARK) {
      usual += ((numbers[i] as number) * PER_MARK) / numbers.length;
    }
    this.#usual = usual;
  }

  #at(i: number): number {
    return this.#of[i] as number;
  }

  #keep(from: number, to: number): void {
    for (let i = from; i < to; i++) this.#left.push(this.#at(i));
  }

  /** The tree paints its leaves spray by spray, so a new one begins where the ramp, the shade or the place jumps. */
  gather(): void {
    let run: Run | undefined;
    for (let i = 0; i < this.#of.length; i += PER_MARK) {
      const shape = this.#at(i + HALF_HIGH) / this.#at(i + HALF_WIDE);
      // The broad dabs under all the sprays are cut a little squarer than leaves are.
      if (Math.abs(shape - 0.85) > 0.02) {
        this.#close(run);
        run = undefined;
        this.#keep(i, i + PER_MARK);
        continue;
      }
      if (run !== undefined && !this.#goesOn(run, i)) {
        this.#close(run);
        run = undefined;
      }
      run ??= { from: i, to: i, sum: [0, 0, 0], tone: 0 };
      run.to = i + PER_MARK;
      run.sum = add(run.sum, vecAt(this.#of, i + MIDDLE));
      run.tone += this.#at(i + TONE);
    }
    this.#close(run);
    fill(this.#tree.bags.canopy, this.#left);
  }

  #goesOn({ from, sum, tone }: Run, i: number): boolean {
    const n = (i - from) / PER_MARK;
    const usual = this.#usual;
    const by = sub(vecAt(this.#of, i + MIDDLE), scale(sum, 1 / n));
    return (
      this.#at(i + ROW) === this.#at(from + ROW) &&
      Math.abs(this.#at(i + TONE) - tone / n) <= 0.085 &&
      Math.hypot(by[0], by[2]) <= usual * (n < 4 ? 7.5 : 5.5) &&
      Math.abs(by[1]) <= usual * 5.5
    );
  }

  #isBroad(i: number): boolean {
    return this.#at(i + HALF_WIDE) > this.#usual * 1.25;
  }

  #close(run: Run | undefined): void {
    if (run === undefined) return;
    const { from, to } = run;
    const marks = Array.from(
      { length: (to - from) / PER_MARK },
      (_, i) => from + i * PER_MARK,
    );
    const n = marks.length;
    // The broad ones behind it lie nearer to the heart of the crown.
    const leaves = marks.filter((i) => !this.#isBroad(i));
    if (n < 9 || leaves.length < n / 2) {
      this.#keep(from, to);
      return;
    }
    let [middle, light]: [Vec3, Vec3] = [
      [0, 0, 0],
      [0, 0, 0],
    ];
    let [leaf, tone] = [0, 0];
    for (const i of marks) {
      light = add(light, vecAt(this.#of, i + FACING));
      tone += this.#at(i + TONE) / n;
    }
    for (const i of leaves) {
      middle = add(middle, vecAt(this.#of, i + MIDDLE));
      leaf += this.#at(i + HALF_WIDE) / leaves.length;
    }
    const p = scale(middle, 1 / leaves.length);
    const spread = marks.reduce(
      (sum, i) =>
        sum + ((this.#at(i) - p[0]) ** 2 + (this.#at(i + 2) - p[2]) ** 2) / n,
      0,
    );
    this.#lay(from, n, { p, light: normalized(light), leaf, tone, spread });
  }

  #lay(
    from: number,
    n: number,
    {
      p,
      light,
      leaf,
      tone,
      spread,
    }: Readonly<Record<"p" | "light", Vec3>> &
      Readonly<Record<"leaf" | "tone" | "spread", number>>,
  ): void {
    const draw = this.#draw;
    const near = LOOKS.map(
      (look, i) => [dot(look, light), i] as const,
    ).toSorted((a, b) => b[0] - a[0]);
    const [, variant] = near[Math.trunc(draw() * 10)] as (typeof near)[number];
    const f = LOOKS[variant] as Vec3;
    const off = Math.atan2(f[2], f[0]) - Math.atan2(light[2], light[0]);
    const level = Math.min(
      Math.hypot(f[0], f[2]),
      Math.hypot(light[0], light[2]),
    );
    this.#site.cover.place(this.#tree, "spray", variant, spray, {
      p,
      turn:
        Math.atan2(Math.sin(off), Math.cos(off)) * smooth(0.1, 0.35, level) +
        wobble(draw, 0.3),
      // Leaves spread over a ball as these are stand so far out, on average, from its upright axis.
      size: Math.min(Math.sqrt(spread / 0.35), leaf * 5.2),
      mark: leaf * Math.max(1, Math.sqrt(n / LEAVES)),
      full: Math.min(1, n / LEAVES),
      rows: this.#at(from + ROW),
      tone,
      light,
      own: 0.14,
    });
  }
}

const BARK = 20;
const STREAKS = [MARK.streak, MARK.streak, MARK.ragged] as const;
/** Strokes of bark along y, on a strip of a stem that looks along z. */
const strip: PaintsThing = ({ bags: { solids } }, draw) => {
  for (let i = 0; i < BARK; i++) {
    solids.add({
      p: [bell(draw) * 0.09, bell(draw) * 0.36, 0],
      n: normalized([wobble(draw, 0.3), 0, 1]),
      dir: [wobble(draw, 0.16), 1, 0],
      w: 0.7 + 0.6 * draw(),
      h: 0.16 + 0.16 * draw(),
      mark: oneOf(STREAKS, draw),
      row: TINT,
      tone: wobble(draw, 0.09),
      face: 0,
      lift: 0.008,
      seed: draw(),
    });
  }
};

/** The side of the cubes that strokes of bark are filed by. */
const CUBE = 0.3;

/** Gathers the bark of a tree into shared strips. */
function gatherBark({ cover }: Site, tree: Paint): void {
  const bag = tree.bags.solids;
  const { count } = bag;
  if (count < 200) return;
  const of = [...bag.numbers];
  const at = (i: number): Vec3 => vecAt(of, i * PER_MARK + MIDDLE);
  const faces = (i: number): Vec3 => vecAt(of, i * PER_MARK + FACING);
  const rowOf = (i: number): number => of[i * PER_MARK + ROW] as number;
  const filed = new Cubes<number>(CUBE);
  for (let i = 0; i < count; i++) filed.add(at(i), i);
  const left: number[] = [];
  const taken = new Set<number>();
  const draw = drawsFrom(count + 1);
  for (let i = 0; i < count; i++) {
    if (taken.has(i)) continue;
    const p = at(i);
    const n = faces(i);
    const dir = vecAt(of, i * PER_MARK + WAY);
    const way = normalized(along(dir, n, -dot(n, dir)));
    const side = cross(way, n);
    const isBeside = (j: number): boolean => {
      const v = sub(at(j), p);
      return (
        rowOf(j) === rowOf(i) &&
        Math.abs(dot(v, way)) < 0.3 &&
        Math.abs(dot(v, side)) < 0.075 &&
        Math.abs(dot(v, n)) < 0.06 &&
        dot(faces(j), n) > 0.8
      );
    };
    const beside = filed
      .about(p)
      .flat()
      .filter((j) => !taken.has(j) && isBeside(j));
    if (beside.length < 4) {
      taken.add(i);
      left.push(...of.slice(i * PER_MARK, (i + 1) * PER_MARK));
      continue;
    }
    // The nearest go together, and the stroke it began from is always among them.
    const near =
      beside.length > BARK
        ? beside
            .toSorted((a, b) => squared(at(a), p) - squared(at(b), p))
            .slice(0, BARK)
        : beside;
    let [middle, face]: [Vec3, Vec3] = [
      [0, 0, 0],
      [0, 0, 0],
    ];
    let [tone, long] = [0, 0];
    for (const j of near) {
      taken.add(j);
      middle = add(middle, at(j));
      face = add(face, faces(j));
      tone += (of[j * PER_MARK + TONE] as number) / near.length;
      long += (of[j * PER_MARK + HALF_WIDE] as number) / near.length;
    }
    cover.place(tree, "bark", cover.next("bark", 64), strip, {
      p: scale(middle, 1 / near.length),
      turn: facing(normalized(face), draw() < 0.5 ? 0 : Math.PI, way),
      aside: ASIDE.grain,
      size: 0.8,
      mark: long,
      full: near.length / BARK,
      rows: rowOf(i),
      tone,
    });
  }
  fill(bag, left);
}

/** Gathers the marks of whatever was planted into shared parts. */
export function gather(site: Site, tree: Paint): void {
  new Spraying(site, tree).gather();
  gatherBark(site, tree);
}

type TreeKind = "lime" | "poplar" | "oak" | "birch";

interface Planted {
  readonly x: number;
  readonly y?: number;
  readonly z: number;
  readonly kind: TreeKind;
  readonly scale: number;
  readonly leaves: number;
  /** Whether it is only seen from below, through a ruin. */
  readonly isFar?: boolean;
}

/** Keeps an even share of the bark, whose strokes grow to cover for the rest. It is laid by area, and a thick stem has far more than anyone can see. */
export function thinBark(
  bark: Marks,
  most: number,
  grown: (share: number) => number,
): void {
  const share = Math.min(1, most / bark.count);
  if (share >= 1) return;
  const nth = (i: number): number => Math.floor(i * share);
  bark.thin((i) => nth(i + 1) > nth(i), grown(share));
}

/** Drops the triangles of a paint's wood that don't stay. A triangle is known by its first corner. */
export function keepWood(
  { wood }: Paint,
  stays: (corner: number) => boolean,
): void {
  const { positions, normals, rows, tone } = wood;
  let kept = 0;
  for (let i = 0; i < rows.length; i += 3) {
    if (!stays(i)) continue;
    positions.copyWithin(kept * 3, i * 3, i * 3 + 9);
    normals.copyWithin(kept * 3, i * 3, i * 3 + 9);
    rows.copyWithin(kept, i, i + 3);
    tone.copyWithin(kept, i, i + 3);
    kept += 3;
  }
  positions.length = kept * 3;
  normals.length = kept * 3;
  rows.length = kept;
  tone.length = kept;
}

/** Drops only degenerate sub-2mm wood slivers so real twigs and branches remain visibly connected under every crown. */
function pruned(tree: Paint): void {
  const of = tree.wood.positions;
  const isApart = (a: number, b: number): boolean => {
    const by = sub(vecAt(of, a), vecAt(of, b));
    return Math.hypot(...by) >= 0.002;
  };
  keepWood(tree, (corner) => {
    const i = corner * 3;
    return isApart(i, i + 3) && isApart(i + 3, i + 6) && isApart(i + 6, i);
  });
}

/** A tree that stands on something of ours. */
export function plant(site: Site, draw: Draw, asked: Planted): Paint {
  const { x, y = 0, z, kind, scale: size, leaves, isFar = false } = asked;
  const seed = seedOf(draw);
  const ground = levelAt(y);
  const many = Math.round(leaves);
  const birch = { x, z, h: 10.5 * size, leaves: many * 0.75, isFar };
  const tree =
    kind === "birch"
      ? birches(seed, ground, birch, site.parts)
      : crownTree(
          seed,
          ground,
          { x, z, kind, scale: size, leaves: many, row: R.oak },
          site.parts,
        );
  const { solids, stains } = tree.bags;
  thinBark(solids, 1800 + 900 * site.rank, (share) =>
    Math.min(1.6, share ** -0.3),
  );
  // Moss on a thick stem stays inside its outline.
  for (let i = 0; i < stains.numbers.length; i += PER_MARK) {
    stains.numbers[i + HALF_WIDE] =
      (stains.numbers[i + HALF_WIDE] as number) * 0.6;
    stains.numbers[i + HALF_HIGH] =
      (stains.numbers[i + HALF_HIGH] as number) * 0.5;
  }
  if (size < 0.9) pruned(tree);
  site.more.push(tree);
  return tree;
}
