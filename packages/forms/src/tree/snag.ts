// A tree that has died and still stands: a silver snag that lost its top in a
// storm, with ivy on it and young shoots at its foot.

import {
  TAU,
  type Vec3,
  add,
  along,
  clamp,
  cross,
  dot,
  lerp,
  mix,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { limbOf } from "../limb.ts";
import { type Line, curve, pointOn, wayOn } from "../lines.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { polar } from "../shrub/growing.ts";
import { BARK, type Bark } from "./bark.ts";
import { type Ask, type Door, type Trunk, bole, shards } from "./bole.ts";
import { foliage } from "./crown.ts";
import { crook, dead, kneesOf, straightened } from "./dead.ts";
import type { Plan } from "./dome.ts";
import { type Bough, type Frame, type Stem, type Thick, grow } from "./grow.ts";
import { type Growth, raised, reachOf, timber } from "./growth.ts";
import { ivy } from "./ivy.ts";
import type { Leafing, Lobe } from "./leafing.ts";
import { strand } from "./twigs.ts";
import { weathered } from "./weather.ts";

interface Shoots {
  readonly at: readonly Vec3[];
  readonly tall: number;
  /** About how many marks they may have. */
  readonly n: number;
  readonly leaf: Leafing;
}

/** Young shoots: slim stems that fan from one root, with small sprays up their whole length, open enough to see the stems between. */
export function shoots(
  of: Growth,
  draw: Draw,
  { at, tall, n, leaf }: Shoots,
): void {
  const nodes: Vec3[] = [];
  const lobes = at.flatMap((from) => {
    const many = 2 + Math.trunc(draw() * 3);
    return Array.from({ length: many }, (_, i) =>
      shoot(of, draw, from, tall, i === 0, nodes),
    ).flat();
  });
  foliage(of, {
    lobes,
    n,
    seed: Math.trunc(draw() * 1e6),
    leaf: {
      ...leaf,
      tone: leaf.tone + 0.01,
      air: 0.14,
      size: leaf.size * 0.8,
      spray: leaf.spray * 0.5,
      per: 20,
      loose: 0.08,
    },
    size: clamp(tall, 0.5, 1.2) ** 2,
    twigs: {
      nodes,
      draw: (line) =>
        strand(of, "canopy", line, {
          half: (t) => lerp(0.006, 0.0025, t),
          row: R.bark,
          tone: -0.1,
          stem: 0,
        }),
    },
  });
}

function shoot(
  of: Growth,
  draw: Draw,
  from: Vec3,
  tall: number,
  isFirst: boolean,
  nodes: Vec3[],
): readonly Lobe[] {
  const a = draw() * TAU;
  const h = tall * (isFirst ? 0.9 + 0.4 * draw() : 0.45 + 0.4 * draw());
  const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
  const to = raised(along(from, out, (isFirst ? 0.1 : 0.3) * h), h);
  const round: Vec3 = [-out[2], 0, out[0]];
  const bow = (draw() - 0.5) * 0.3 * h;
  const bent = (t: number, k: number): Vec3 =>
    along(along(mix(from, to, t), out, 0.1 * h), round, k);
  const line = curve([from, bent(0.3, bow), bent(0.68, -0.4 * bow), to], 12);
  const limb = limbOf(
    line,
    (t) => Math.max(0.0035, 0.012 * tall * (1 - 0.8 * t)),
    { sides: 5, free: true },
  );
  timber(of, limb, R.bark, -0.06);
  nodes.push(...line.slice(2));
  return [0.34, 0.46, 0.58, 0.7, 0.82, 0.95].map((t, j) => {
    const w = h * (0.12 - 0.012 * j) * (0.6 + 0.8 * draw());
    const b = a + j * 2.4 + draw();
    const o = w * (0.2 + 0.45 * draw());
    return {
      c: add(pointOn(line, t), [
        Math.cos(b) * o,
        (draw() - 0.5) * 0.5 * w,
        Math.sin(b) * o,
      ]),
      r: [w, w * 0.7, w],
      m: pointOn(line, 0.7),
      full: 0.9,
    };
  });
}

interface Brackets {
  readonly line: Line;
  readonly thick: Thick;
  readonly n: number;
  /** The angle they face, and between which shares of the line they sit. */
  readonly turn: number;
  readonly from: number;
  readonly to: number;
  /** Whether the wood lies on the ground. */
  readonly isLying?: boolean;
}

/** Bracket fungus: half discs stepped up the side of dead wood. */
export function brackets(
  of: Growth,
  draw: Draw,
  { line, thick, n, turn, from, to, isLying = false }: Brackets,
): void {
  for (let i = 0; i < n; i++) {
    const t = lerp(from, to, draw());
    const a = turn + (draw() - 0.5) * 0.9;
    const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const way = wayOn(line, t);
    const side = isLying ? way : normalized(cross(way, out));
    const g = thick(t);
    const w = Math.min(g * (0.22 + 0.25 * draw()), 0.1 + 0.14 * draw());
    const p = along(pointOn(line, t), out, g * 0.96);
    const edge = [-1, -0.6, 0, 0.6, 1].map((s) =>
      along(along(p, side, s * w), out, w * 0.8 * Math.sqrt(1 - s * s)),
    );
    const limb = limbOf(
      curve(edge, 8),
      (u) => w * 0.3 * Math.sin(Math.PI * clamp(u, 0.06, 0.94)) + 0.004,
      {
        sides: 8,
        settle: ([x, y, z]) => [x, p[1] + (y - p[1]) * 0.4, z],
      },
    );
    timber(of, limb, i % 3 === 0 ? R.bone : R.straw, -0.08);
  }
}

export interface Snag {
  readonly plan: Plan;
  readonly leaf: Leafing;
  readonly bark: Bark;
  /** Whether ivy climbs it. */
  readonly isClimbed: boolean;
  /** Whether a head of young rods springs from its broken top. A willow never quite dies. */
  readonly sprouts: boolean;
  /** Whether ivy has all of it but the tip, and holds it up. */
  readonly isTower: boolean;
}

/** What is left of a tree, how far it reaches and how high it is. */
interface Remains {
  readonly trunks: readonly Trunk[];
  readonly radius: number;
  readonly height: number;
}

/** A trunk whose top a storm took. */
interface Top {
  readonly line: Line;
  readonly thick: Thick;
  readonly cut: number;
}

/** Between which shares of its height a stem broke. */
function breaksAt(
  { plan, sprouts }: Snag,
  H: number,
): readonly [number, number] {
  if (sprouts) return [0.32, 0.5];
  return plan.girth < 0.03 * H ? [0.38, 0.66] : [0.62, 0.86];
}

/** Where a stem broke. It keeps its girth to there, so it ends as a torn stump of wood and not a needle. */
function topOf(
  ask: Ask,
  draw: Draw,
  asked: Snag,
  { thickness }: Frame,
  stem: Stem,
  isFirst: boolean,
): Top {
  const second = stem.kids.map(({ at }) => at).toSorted((p, q) => p - q)[1];
  const low = asked.sprouts ? 0 : (second ?? 0);
  const broke = lerp(...breaksAt(asked, ask.H), draw()) * (isFirst ? 1 : 0.75);
  const cut = Math.max(broke, isFirst ? Math.min(0.88, low + 0.1) : 0);
  const own = thickness(stem);
  const foot = own(0);
  return {
    cut,
    line: Array.from({ length: 24 }, (_, j) =>
      pointOn(stem.line, (j / 23) * cut),
    ),
    thick: (t) =>
      Math.max(own(t * cut), foot * (0.74 - 0.2 * t)) * lerp(1, 0.9, t),
  };
}

function trunksOf(
  ask: Ask,
  draw: Draw,
  asked: Snag,
  frame: Frame,
): { readonly trunks: readonly Trunk[]; readonly tops: readonly Top[] } {
  const { plan, bark: kind } = asked;
  const { stems, thickness } = frame;
  const { paint } = ask.planter;
  const { row, tone } = BARK[kind];
  const isSilver = kind === "silver";
  const all = stems.map((stem, i) => {
    const isFirst = i === 0;
    const top = topOf(ask, draw, asked, frame, stem, isFirst);
    const { line, thick } = top;
    const g = thickness(stem)(0);
    const doorOf = (): Door => ({
      at: g * (plan.gnarl === undefined ? 1.9 : 0.8),
      turn: Math.PI / 2 + (draw() - 0.5),
      wide: g * 0.42,
      tall: g * 1.1,
    });
    const trunk = bole(ask, draw, {
      line,
      thick,
      roots: plan.roots,
      kind,
      broken: 0.75,
      gnarl: plan.gnarl,
      marks: (ask.marks * 1.6) / stems.length,
      door: ask.weight > 1 && isFirst ? doorOf() : undefined,
    });
    weathered(paint, trunk.limb, {
      line,
      n: (ask.leaves * 0.2) / stems.length,
      seed: 40 + i,
      row,
      tone,
      size: Math.sqrt(ask.H / 9),
      rags: 0.3,
      skip: trunk.inside,
    });
    if (plan.stout === undefined) {
      shards(ask, draw, {
        line,
        wide: thick(1),
        count: 14,
        row: isSilver ? R.bone : R.bark,
        tone: isSilver ? -0.08 : -0.07,
      });
    }
    return { trunk, top };
  });
  return {
    trunks: all.map(({ trunk }) => trunk),
    tops: all.map(({ top }) => top),
  };
}

/** The limbs of a snag while they are painted. */
class Limbs {
  readonly #ask: Ask;
  readonly #draw: Draw;
  readonly #isStout: boolean;
  readonly #thickness: Frame["thickness"];
  readonly #tops: ReadonlyMap<Stem, Top>;
  readonly #keep: readonly Bough[];
  /** How far out they reach, and how high. */
  radius: number;
  height: number;

  constructor(
    ask: Ask,
    draw: Draw,
    { plan }: Snag,
    { stems, boughs, thickness }: Frame,
    trunks: readonly Trunk[],
    tops: readonly Top[],
  ) {
    this.#ask = ask;
    this.#draw = draw;
    this.#isStout = plan.stout !== undefined;
    this.#thickness = thickness;
    this.#tops = new Map(stems.map((stem, i) => [stem, tops[i] as Top]));
    // Its stoutest limbs still hold. The rest have fallen.
    const heft = (bough: Bough): number => thickness(bough)(0);
    this.#keep = boughs
      .filter(
        ({ parent, at }) => at < (this.#tops.get(parent)?.cut ?? 0) * 0.94,
      )
      .toSorted((a, b) => heft(b) - heft(a))
      .slice(0, [1, 3, 6, 9, 12][ask.weight]);
    this.radius = Math.max(0.6, (trunks[0] as Trunk).girth * 2);
    this.height = Math.max(
      ...trunks.map(({ line }) => (line.at(-1) as Vec3)[1]),
    );
  }

  paint(): void {
    for (const [i, bough] of this.#keep.entries()) {
      this.#limb(bough, 0, this.#shortness(i), bough.parent.line, 1);
    }
  }

  /** The share of kept limb `i` that is left. Of the stoutest every other one is nearly whole. */
  #shortness(i: number): number {
    const draw = this.#draw;
    if (i > 3) return 0.24 + 0.16 * draw();
    if (i % 2 === 1 || draw() < 0.3) return 0.3 + 0.35 * draw();
    return 0.76 + 0.16 * draw();
  }

  /** How thick the wood is that a limb leaves. */
  #wideAt({ parent, at }: Bough, slim: number): number {
    const top = this.#tops.get(parent);
    if (top !== undefined) return top.thick(at / top.cut);
    return this.#thickness(parent)(at) * slim;
  }

  /** A limb of which the share `short` is left, that grew from a limb which has bent since. */
  #limb(
    bough: Bough,
    depth: number,
    short: number,
    from: Line,
    slim: number,
  ): void {
    const { weight, H, leaves } = this.#ask;
    const draw = this.#draw;
    const { parent, at, kids } = bough;
    const own = this.#thickness(bough);
    const shift = sub(pointOn(from, at), pointOn(parent.line, at));
    const grew = bough.line.map((p) => add(p, shift));
    const line = crook(
      short < 0.55 ? straightened(grew, short) : grew,
      kneesOf(draw, bough.line),
      34,
    );
    const wide = this.#wideAt(bough, slim);
    const base = Math.min(1, ((this.#isStout ? 0.5 : 0.8) * wide) / own(0));
    const left = kids.filter(
      (kid) => kid.at < short * 0.92 && draw() < 0.7 && depth < 2,
    );
    const { row, tone } = BARK.silver;
    const isWhole = short > 0.7;
    const few = (): number => (draw() < 0.5 ? 1 : 0);
    dead(this.#ask, draw, {
      line,
      thick: (t) => own(t) * base * (1 + 0.4 * Math.exp(-t * 14)),
      row,
      tone,
      H,
      marks: (leaves * 0.3) / (this.#keep.length * (1 + depth * 2)),
      seed: 90 + depth * 9 + at * 50,
      joins: { line: from, at, radius: wide },
      cut: short,
      arms: isWhole ? 2 + Math.trunc(draw() * 2) : few(),
      depth: weight > 2 && depth < 2 ? 1 : 0,
      forks: left.map((kid) => kid.at),
      isMossy: true,
    });
    for (const p of line) {
      this.radius = Math.max(this.radius, reachOf(p));
      this.height = Math.max(this.height, p[1]);
    }
    for (const kid of left) {
      const rest = draw() < 0.45 ? 0.35 + 0.3 * draw() : 0.74 + 0.18 * draw();
      this.#limb(kid, depth + 1, rest, line, base);
    }
  }
}

/** A head of young rods from a broken top. Gives back how high they stand. */
function rods(
  ask: Ask,
  draw: Draw,
  { line, thick }: Top,
  leaf: Leafing,
  share: number,
): number {
  const { weight, leaves } = ask;
  const many = 7 + weight;
  const tall = 1.1 + 0.75 * weight;
  const first = draw() * TAU;
  const per = Math.round((leaves * 0.2) / (many * share));
  let height = 0;
  for (let i = 0; i < many; i++) {
    const a = first + i * 2.4;
    const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const wide = 0.3 + 0.6 * draw();
    const long = tall * (0.36 + 0.8 * draw());
    const stem = 0.6 + 1.3 * draw() ** 2;
    const sway = 0.12 * (draw() - 0.5);
    const top = pointOn(line, 0.8 + 0.15 * draw());
    const from = along(top, out, thick(1) * 0.55 * Math.sqrt(draw()));
    const round: Vec3 = [-out[2], 0, out[0]];
    const steps = [
      [0, 0],
      [0.35, 0.4],
      [0.75, 0.74],
      [1.25, 1.02 - 0.62 * wide],
    ] as const;
    const rod = curve(
      steps.map(([on, up], j) => {
        const p = j === 0 ? from : along(from, out, on * wide * long);
        const at = j === 0 ? p : raised(p, up * long);
        return along(at, round, sway * j * long);
      }),
      12,
    );
    const limb = limbOf(rod, (t) => 0.011 * stem * tall * (1 - 0.8 * t), {
      sides: 6,
    });
    timber(ask, limb, R.bark, -0.06);
    height = Math.max(height, (rod.at(-1) as Vec3)[1]);
    leafed(ask, draw, rod, out, leaf, per);
  }
  return height;
}

/** Leaves along a rod, in seven bunches. */
function leafed(
  { planter, H }: Ask,
  draw: Draw,
  rod: Line,
  out: Vec3,
  { row, tone }: Leafing,
  per: number,
): void {
  const { canopy } = planter.paint.bags;
  const size = Math.sqrt(H / 9);
  const toSun = dot(raised(scale(out, 0.8), 0.4), SUNUP);
  const sun = smooth(-0.7, 0.9, toSun);
  for (let k = 0; k < per; k++) {
    const bunch = ((k * 5) % 7) / 7;
    const t = Math.min(1, 0.22 + 0.8 * bunch + 0.09 * draw());
    const off = 0.1 * size * (1.2 - 0.6 * t) * (0.5 + draw());
    const w = (0.045 + 0.03 * draw()) * size;
    canopy.add({
      p: add(pointOn(rod, t), [
        (draw() - 0.5) * 2 * off,
        (draw() - 0.5) * 2 * off,
        (draw() - 0.5) * 2 * off,
      ]),
      n: normalized(raised(scale(out, 0.7), 0.7)),
      dir: add(wayOn(rod, t), [
        (draw() - 0.5) * 2,
        (draw() - 0.7) * 1.6,
        (draw() - 0.5) * 2,
      ]),
      w: w * 1.4,
      h: w * 0.7,
      mark: oneOf([MARK.leaves, MARK.birch, MARK.leaves], draw),
      row,
      tone:
        tone +
        lerp(-0.11, 0.05, sun) +
        0.05 * (t - 0.5) +
        0.02 * (draw() - 0.5),
      face: 0.6,
      seed: draw(),
      flex: 0.02 + 0.05 * t,
    });
  }
}

/** Young rods from every broken top. Gives back how high they stand. */
function heads(
  ask: Ask,
  draw: Draw,
  tops: readonly Top[],
  leaf: Leafing,
): number {
  const high = tops.map((top) => rods(ask, draw, top, leaf, tops.length));
  // Young leaves and moss hide the joint from which the rods spring.
  for (const { line, thick } of tops) {
    const g = thick(1);
    const end = pointOn(line, 0.9);
    shoots(ask, draw, {
      at: [0, 1, 2].map((i) =>
        add(end, [
          Math.cos(i * 2.1) * g * 0.8,
          -0.1 * i,
          Math.sin(i * 2.1) * g * 0.8,
        ]),
      ),
      tall: 0.45 + 0.16 * ask.weight,
      n: ask.leaves * 0.09,
      leaf,
    });
  }
  return Math.max(...high);
}

/** Ivy on every trunk, as high as `high` says of each. */
function climbed(
  ask: Ask,
  trunks: readonly Trunk[],
  share: number,
  high: (top: number) => number,
  lush = 1,
): void {
  for (const [i, { limb, line }] of trunks.entries()) {
    ivy(ask, limb, {
      n: (ask.leaves * share) / trunks.length,
      seed: 77 + i,
      high: high((line.at(-1) as Vec3)[1]),
      lush,
    });
  }
}

/** A slender mast is not quite dead: ivy has the lower half of it, and a spray or two breaks from its bark. */
function slender(
  ask: Ask,
  draw: Draw,
  { leaf, isClimbed }: Snag,
  trunks: readonly Trunk[],
  { line, thick }: Top,
): void {
  const { weight, leaves } = ask;
  if (!isClimbed && weight > 0) {
    climbed(ask, trunks, 0.3, (top) => top * (0.35 + 0.45 * draw()));
  }
  if (weight <= 1) return;
  const many = 1 + Math.trunc(draw() * 2);
  for (let i = 0; i < many; i++) {
    const t = 0.3 + 0.55 * draw() ** 0.7;
    const out = polar(draw() * TAU, 1);
    const from = add(pointOn(line, t), scale(out, thick(t) * 0.8));
    const big = 0.5 + 0.8 * draw();
    shoots(ask, draw, {
      at: i > 0 ? [from] : [from, raised(from, 0.25)],
      tall: (0.4 + 0.24 * weight) * big,
      n: leaves * 0.045 * (0.4 + big),
      leaf,
    });
  }
}

export function snag(ask: Ask, asked: Snag): Remains {
  const { weight, leaves } = ask;
  const { plan, leaf, isClimbed, isTower, sprouts } = asked;
  const draw = ask.draw("snag");
  const masses = plan.masses.map((mass) => ({ ...mass, full: 0 }));
  const frame = grow(draw, plan.stems, masses, plan.habit, plan.girth);
  const { trunks, tops } = trunksOf(ask, draw, asked, frame);
  const limbs = new Limbs(ask, draw, asked, frame, trunks, tops);
  limbs.paint();
  const [first] = tops as [Top, ...Top[]];
  if (weight > 0) {
    const n = 2 + weight * 2;
    const turn = 2.2 + draw();
    brackets(ask, draw, { ...first, n, turn, from: 0.08, to: 0.4 });
  }
  if (isClimbed) {
    const high = isTower ? 0.94 : 0.72;
    const share = isTower ? 0.72 : 0.42;
    climbed(ask, trunks, share, (top) => top * high, isTower ? 1.45 : 1);
  }
  const { girth } = trunks[0] as Trunk;
  shoots(ask, draw, {
    at: Array.from({ length: 2 + weight }, () =>
      polar(draw() * TAU, girth * (1.2 + 0.7 * draw()), -0.05),
    ),
    tall: 0.5 + 0.22 * weight,
    n: leaves * 0.2,
    leaf,
  });
  const sprouted = sprouts && weight > 0 ? heads(ask, draw, tops, leaf) : 0;
  if (plan.girth < 0.045 * ask.H) slender(ask, draw, asked, trunks, first);
  const height = Math.max(limbs.height, sprouted);
  return { trunks, radius: limbs.radius, height };
}
