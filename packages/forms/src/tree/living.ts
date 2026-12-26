// A standing tree in leaf, or partly in leaf: its wood, its crown, and what the
// years have taken from it.

import {
  type Vec3,
  add,
  along,
  clamp,
  dot,
  lerp,
  mix,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, gapOf, squareTo } from "../beds/chance.ts";
import { times } from "../crowns/lobes.ts";
import { type Skin, limbOf } from "../limb.ts";
import { type Line, curve, fork, longOf, pointOn, wayOn } from "../lines.ts";
import { R } from "../paint/light.ts";
import { normalized } from "../paint/turns.ts";
import { BARK, bark, isRough } from "./bark.ts";
import { type Ask, type Door, type Trunk, bole } from "./bole.ts";
import { foliage } from "./crown.ts";
import { crook, dead, kneesOf, straightened } from "./dead.ts";
import type { Plan } from "./dome.ts";
import {
  type Bough,
  type Frame,
  type Mass,
  type Stem,
  type Thick,
  type Wood,
  grow,
  isBough,
  isDead,
  lobesOf,
} from "./grow.ts";
import { sizeOf, timber } from "./growth.ts";
import type { Leafing, Lobe, Tint } from "./leafing.ts";
import type { Nature } from "./natures.ts";
import { strand, thread } from "./twigs.ts";
import { cracks, splinter, weathered } from "./weather.ts";
import { type Fate, wither } from "./wither.ts";

export interface Grown {
  readonly trunks: readonly Trunk[];
  /** The limbs that still stand. */
  readonly boughs: readonly Bough[];
  readonly thickness: Frame["thickness"];
  readonly lobes: readonly Lobe[];
}

interface Lives {
  readonly plan: Plan;
  readonly nature: Pick<Nature, "bark" | "leaf">;
  readonly fate: Fate;
  /** Whether its trunk is hollow. */
  readonly isHollow: boolean;
  /** Whether an old bole has lost its top, so that the break shows between its limbs. */
  readonly isTorn: boolean;
}

/** The color a crown turns to before its time. */
function fadedOf(plan: Plan, { row, needle }: Leafing): Tint {
  const isBlossom = plan.masses[0]?.tint !== undefined || row === R.blossom;
  if (isBlossom) return { row: R.wild, under: R.wild, tone: 0.03 };
  return { row: R.moss, under: R.moss, tone: needle ? -0.1 : -0.035 };
}

/** The share of a limb's line that still lies inside the wood it grows from. */
function emerges(line: Line, parent: Line, at: number, radius: number): number {
  const inside = Array.from({ length: 50 }, (_, i) =>
    pointOn(parent, at - 0.2 + i / 100),
  );
  for (let i = 0; i <= 40; i++) {
    const p = pointOn(line, i / 40);
    if (inside.every((q) => gapOf(q, p) > 0.95 * radius)) return i / 40;
  }
  return 0;
}

/** What a tree is painted from, once it is planned and has divided. */
interface Standing extends Frame {
  readonly ask: Ask;
  readonly lives: Lives;
  /** How far up its wood each stem still goes. */
  readonly ends: ReadonlyMap<Stem, number>;
  /** How thick a limb is drawn, before anything holds it back. An old bole keeps a share of its girth to its top. */
  readonly girthAt: (wood: Wood) => Thick;
}

/** The line and the thickness of a trunk that goes on past the end of its stem, or breaks off below it. */
interface Riser {
  readonly line: Line;
  readonly thick: Thick;
}

/** An old bole that is whole doesn't end between its limbs. It reaches on, ever thinner, into the nearest leaves above it, so none is bare at the top and no crown is without wood. Only a stem that no leaves are near has lost its top, and shows the break. */
function risersOf(tree: Standing): ReadonlyMap<Stem, Riser> {
  const { ask, lives, stems, boughs } = tree;
  const risers = new Map<Stem, Riser>();
  const leafy = boughs.flatMap(({ mass }) => (mass.full > 0 ? [mass.c] : []));
  const isOld = lives.plan.stout !== undefined && ask.weight > 1;
  if (!isOld || lives.isTorn || leafy.length === 0) return risers;
  for (const stem of stems) {
    const riser = riserOf(tree, stem, leafy);
    if (riser !== undefined) risers.set(stem, riser);
  }
  return risers;
}

function riserOf(
  { ask: { H }, girthAt }: Standing,
  stem: Stem,
  leafy: readonly Vec3[],
): Riser | undefined {
  const end = pointOn(stem.line, 1);
  const way = wayOn(stem.line, 1);
  const near = (c: Vec3): number =>
    gapOf(c, end) + 2 * Math.max(0, end[1] + 0.06 * H - c[1]);
  const goal = leafy.reduce((p, q) => (near(q) < near(p) ? q : p));
  const far = gapOf(goal, end);
  // Its own leaves have died, and with them its top.
  if (far > 0.32 * H || dot(sub(goal, end), way) < 0.25 * far) {
    return undefined;
  }
  const line = curve(
    [
      ...Array.from({ length: 9 }, (_, i) => pointOn(stem.line, i / 8)),
      mix(along(end, way, 0.35 * far), goal, 0.45),
      goal,
    ],
    60,
  );
  const wide = girthAt(stem);
  const long = longOf(line);
  const bare = longOf(stem.line);
  const thick = (t: number): number => {
    const over = Math.max(0, t * long - 0.8 * bare) / (long - 0.8 * bare);
    const own = wide(Math.min(1, (t * long) / bare));
    return own * lerp(1, 0.2, over ** 0.8);
  };
  return { line, thick };
}

/** What is left of a stem that ends a share `cut` of the way up. */
function brokenAt({ line }: Stem, thick: Thick, cut: number): Riser {
  if (cut >= 1) return { line, thick };
  return {
    line: line.map((_, i) => pointOn(line, (cut * i) / (line.length - 1))),
    thick: (t) => thick(t * cut),
  };
}

/** The mouth of a hollow in a bole of this girth. */
const doorIn = (draw: Draw, girth: number): Door => ({
  at: girth * 0.75,
  turn: Math.PI / 2 + 0.9 * (draw() - 0.5),
  wide: girth * 0.42,
  tall: girth * 1.05,
});

function trunksOf(
  { ask, lives, stems, ends, girthAt }: Standing,
  risers: ReadonlyMap<Stem, Riser>,
): readonly Trunk[] {
  const { plan, nature, isHollow } = lives;
  // Stems that share a foot are carved by the same draws.
  const carved = ask.draw("bole");
  const main = stems[0] as Stem;
  const isStout = plan.stout !== undefined;
  const shared = {
    kind: nature.bark,
    marks: (ask.marks * (isStout ? 1.7 : 0.6)) / stems.length,
    gnarl: plan.gnarl,
  };
  return stems.map((stem, i) => {
    const gap = gapOf(stem.line[0] as Vec3, main.line[0] as Vec3);
    // One that shares the foot of the first comes out of it a little way up.
    const isInner = i > 0 && gap < 0.01;
    const usual = girthAt(stem);
    const thick = isInner
      ? (t: number): number => usual(t) * lerp(0.72, 1, smooth(0.05, 0.4, t))
      : usual;
    const girth = thick(0);
    const riser = risers.get(stem);
    const door = isHollow && i === 0 ? doorIn(carved, girth) : undefined;
    const isCrowned = isStout && ask.weight > 1;
    const top =
      riser === undefined
        ? { ...brokenAt(stem, thick, ends.get(stem) ?? 1), isCrowned }
        : { ...riser, crest: 1 };
    const foot = isInner
      ? { roots: 0, like: girthAt(main)(0) }
      : { roots: plan.roots };
    const own = { ...shared, ...top, ...foot, door };
    return bole(ask, isInner ? ask.draw("bole") : carved, own);
  });
}

/** Where a limb comes out of its parent, and how far its wood runs along it. */
interface Collar {
  /** The share of the limb inside its parent, which way the parent runs there, and where. */
  readonly out: number;
  readonly trunkward: Vec3;
  readonly root: Vec3;
  /** How far the wood of the limb runs along its parent. */
  readonly web: number;
  /** How thick the parent is there. */
  readonly wide: number;
}

/** A living limb as it is drawn. */
interface Reached {
  readonly bough: Bough;
  readonly i: number;
  /** Whether its own end has died, but not all that grows from it, and where it ends. */
  readonly isShort: boolean;
  readonly cut: number;
  readonly line: Line;
  /** How thick its foot was grown, how far that is held back, and its thickness along it. */
  readonly thick: number;
  readonly own: Thick;
  readonly base: number;
  readonly radius: (t: number, turn?: number) => number;
  readonly collar: Collar;
  /** Where on the limb each ring is, by its share of the drawn wood. */
  readonly place: (f: number) => number;
}

/** The limbs of a tree while they are painted, from the stem outward. */
class Limbs {
  readonly #tree: Standing;
  readonly #risers: ReadonlyMap<Stem, Riser>;
  readonly #draw: Draw;
  /** How far along each limb its wood still goes. */
  readonly #ends: Map<Wood, number>;
  /** How far the wood of a limb was held back to fit its parent, and the lines of dead ones after they bent. */
  readonly #held = new Map<Wood, number>();
  readonly #bent = new Map<Wood, Line>();
  /** Dead limbs that broke off, and those that still reach out whole. The others fell long ago and left a stub. */
  readonly #snapped: ReadonlySet<Bough>;
  readonly #proud: ReadonlySet<Bough>;
  /** An old bole breaks into a few limbs almost as stout as itself, which swell out of it. */
  readonly #great: ReadonlySet<Bough>;
  /** All the wood there is to paint bark on. */
  readonly #heft: number;
  /** The last twigs of a full crown are as green as the shade they stand in. In a thin one they show as wood. */
  readonly #ink: { readonly row: number; readonly tone: number };
  readonly lobes: Lobe[] = [];
  readonly tips: (readonly [at: Vec3, lobe: Lobe])[] = [];
  readonly nodes: Vec3[] = [];

  constructor(tree: Standing, risers: ReadonlyMap<Stem, Riser>, draw: Draw) {
    const { ask, lives, boughs, ends } = tree;
    const { fate, plan, nature } = lives;
    const { leaf } = nature;
    const heft = (bough: Bough): number => tree.thickness(bough)(0);
    const stoutest = (of: readonly Bough[], many: number): Set<Bough> =>
      new Set(of.toSorted((a, b) => heft(b) - heft(a)).slice(0, many));
    this.#tree = tree;
    this.#risers = risers;
    this.#draw = draw;
    this.#ends = new Map(ends);
    const gone = boughs.filter(isDead);
    const snapped = stoutest(gone, fate.torn);
    this.#snapped = snapped;
    this.#proud = stoutest(
      gone.filter((bough) => !snapped.has(bough)),
      [1, 1, 2, 3, 4][ask.weight] as number,
    );
    const first = boughs.filter((b) => !isBough(b.parent) && !isDead(b));
    this.#great = stoutest(first, plan.stout === undefined ? 0 : 4);
    this.#heft = boughs.reduce((sum, b) => sum + heft(b) * longOf(b.line), 0);
    const { row, tone } = BARK[nature.bark];
    this.#ink =
      fate.full < 0.8 || leaf.row === R.blossom
        ? { row, tone: tone - 0.17 }
        : { row: leaf.under, tone: leaf.tone - 0.14 };
  }

  /** Whether the wood it grew from is no longer there. */
  #isGone(wood: Wood): boolean {
    if (!isBough(wood)) return false;
    const { parent, at } = wood;
    return (
      (isBough(parent) && this.#snapped.has(parent)) ||
      at > (this.#ends.get(parent) ?? 1) ||
      this.#isGone(parent)
    );
  }

  /** How thick the parent of a limb is where the limb leaves it. */
  #wideAt({ parent, at }: Bough): number {
    return this.#tree.girthAt(parent)(at) * (this.#held.get(parent) ?? 1);
  }

  paint(): void {
    for (const [i, bough] of this.#tree.boughs.entries()) {
      if (this.#isGone(bough)) continue;
      if (isDead(bough)) this.#deadLimb(bough, i);
      else this.#limb(bough, i);
    }
  }

  /** The limbs that still stand once all are painted. */
  get left(): readonly Bough[] {
    return this.#tree.boughs.filter(
      (bough) => !this.#isGone(bough) && !this.#snapped.has(bough),
    );
  }

  /** The share of a dead limb that is left. Of those that fell long ago some left no stub at all, nor do those at a place where the trunk itself goes on. */
  #cutOf(bough: Bough): number {
    const draw = this.#draw;
    if (this.#risers.has(bough.parent) && bough.at > 0.8) return 0;
    if (this.#snapped.has(bough)) return 0.3 + 0.2 * draw();
    if (this.#proud.has(bough)) return 0.62 + 0.24 * draw();
    const stub = 0.13 + 0.15 * draw();
    return draw() < 0.45 ? 0 : stub;
  }

  /** A stout limb that has died still wears its bark. Only its thinner wood has bleached. */
  #deadLimb(bough: Bough, i: number): void {
    const { ask, lives, thickness } = this.#tree;
    const { H, weight } = ask;
    const draw = this.#draw;
    const { parent, at } = bough;
    const cut = this.#cutOf(bough);
    this.#ends.set(bough, cut);
    if (cut === 0) return;
    const isWhole = this.#proud.has(bough);
    const from = this.#bent.get(parent) ?? parent.line;
    const line = this.#bentLine(bough, from, cut);
    const own = thickness(bough);
    const wide = this.#wideAt(bough);
    const base = Math.min(1, (0.62 * wide) / own(0));
    this.#bent.set(bough, line);
    this.#held.set(bough, base);
    const { row, tone } = BARK[lives.nature.bark];
    dead(ask, draw, {
      line,
      thick: (t) => own(t) * base * (1 + 0.4 * Math.exp(-t * 14)),
      row,
      tone: tone - 0.05,
      H,
      marks: isWhole ? 260 + 170 * weight : 60 + 40 * weight,
      seed: 60 + i,
      joins: { line: from, at, radius: wide },
      cut,
      arms: isWhole ? 2 + Math.trunc(draw() * 2) : 1,
      depth: isWhole && weight > 2 ? 1 : 0,
      rags: 0.6,
    });
  }

  /** The line of a dead limb, thrown into knees, on a parent that has bent to `from`. */
  #bentLine({ parent, at, line }: Bough, from: Line, cut: number): Line {
    const shift = sub(pointOn(from, at), pointOn(parent.line, at));
    const grew = line.map((p) => add(p, shift));
    return crook(
      cut < 0.55 ? straightened(grew, cut) : grew,
      kneesOf(this.#draw, line, 0.9),
    );
  }

  #reached(bough: Bough, i: number): Reached {
    const { lives, thickness } = this.#tree;
    const { plan } = lives;
    const { parent, at, mass, kids } = bough;
    const isStout = plan.stout !== undefined;
    const isShort = mass.full <= 0;
    const alive = kids.filter((kid) => !isDead(kid)).map((kid) => kid.at);
    const cut = isShort ? Math.min(0.94, Math.max(...alive) + 0.07) : 1;
    const grown = thickness(bough);
    const own = isShort
      ? (t: number): number => Math.max(grown(t), 0.7 * grown(0.4 * cut))
      : grown;
    const line =
      cut < 1
        ? Array.from({ length: 9 }, (_, j) =>
            pointOn(bough.line, (j / 8) * cut),
          )
        : bough.line;
    const thick = own(0);
    const wide = this.#wideAt(bough);
    // A limb is never thicker than the wood it leaves, nor is anything that leaves it in turn.
    const base = Math.min(1, (wide * (isStout ? 0.8 : 0.9)) / thick);
    const swell = this.#great.has(bough)
      ? Math.max(1, (0.62 * wide) / (thick * base))
      : 1;
    const footAt = (t: number): number =>
      isStout
        ? 0.06 + 0.94 * smooth(0, 0.2, t)
        : 0.5 + 0.5 * smooth(0, 0.055, t);
    const radius = (t: number, h = 0): number => {
      const round =
        own(t * cut) *
        base *
        (1 + (swell - 1) * Math.exp(-t * 4.5)) *
        (1 + 0.42 * Math.exp(-t * 15)) *
        footAt(t);
      const lumps =
        thick > 0.12
          ? 0.06 * Math.cos(3 * h + 5 * t) + 0.04 * Math.cos(5 * h - 9 * t + i)
          : 0;
      return Math.max(0.004, Math.min(round, wide * 0.9) * (1 + lumps));
    };
    // A level limb would stand on a stout bole like a pipe. Its wood runs up and down the bole where it comes out, in a curve that meets the bole's own surface.
    const isCollared = plan.collar !== undefined && !isShort;
    const out = isCollared ? emerges(line, parent.line, at, wide) : 0;
    const web =
      out > 0 ? Math.min(0.9 * wide, (plan.collar ?? 0) * radius(out)) : 0;
    const near = Math.min(0.5, out + (1.3 * web) / longOf(line));
    const place = (f: number): number => {
      if (out === 0) return f;
      if (f < 0.15) return (f / 0.15) * 0.9 * out;
      return f < 0.6
        ? lerp(0.9 * out, near, (f - 0.15) / 0.45)
        : lerp(near, 1, (f - 0.6) / 0.4);
    };
    const collar = {
      out,
      trunkward: wayOn(parent.line, at),
      root: pointOn(parent.line, at),
      web,
      wide,
    };
    return {
      bough,
      i,
      isShort,
      cut,
      line,
      thick,
      own,
      base,
      radius,
      collar,
      place,
    };
  }

  /** Limbs taper all the way to a twig inside the leaves, and grow darker and cooler as they go in. */
  #limb(bough: Bough, i: number): void {
    const { ask, lives } = this.#tree;
    const { bark: kind, leaf } = lives.nature;
    const { paint } = ask.planter;
    const draw = this.#draw;
    const limb = this.#reached(bough, i);
    const { isShort, line, thick, radius, collar, place, base } = limb;
    const { parent, at } = bough;
    const thin = (t: number, h = 0): number =>
      isShort
        ? radius(t, h)
        : Math.max(0.005, radius(t, h) * (1 - 0.78 * smooth(0.5, 0.95, t)));
    // At head height the tip of a bough is green too, for the same reason as its twigs.
    const isMet = !isShort && (line.at(-1) as Vec3)[1] < 4.4;
    const last = isMet
      ? ([0.5, 0.6, 0.7, 0.8].find((t) => thin(t) < 0.012) ?? 1)
      : 1;
    const isCollared = collar.out > 0;
    const rings = isCollared ? 26 : 18;
    const drawn = isShort
      ? line
      : Array.from({ length: rings }, (_, j) =>
          pointOn(line, place(j / (rings - 1)) * last),
        );
    const settle = settleOf(limb, last);
    const wood = limbOf(drawn, (t, h) => thin(place(t) * last, h), {
      sides: Math.max(
        isCollared ? 10 : 0,
        clamp(Math.round(thick * 36), 5, 26),
      ),
      ...(settle === undefined ? {} : { settle }),
      joins: { line: parent.line, at, radius: collar.wide },
      tone: (t) => -0.2 * smooth(0.08, 0.5, place(t)),
    });
    this.#held.set(bough, base);
    if (last < 1) {
      const tip = Array.from({ length: 6 }, (_, j) =>
        pointOn(line, lerp(last - 0.03, 1, j / 5)),
      );
      thread(paint.bags.leaves, tip, {
        half: (t) => thin(lerp(last, 1, t)),
        row: leaf.under,
        tone: leaf.tone - 0.24,
        seed: draw(),
        parts: 5,
        stem: ask.stem,
      });
    }
    const { row, tone } = BARK[kind];
    timber(ask, wood, row, tone - 0.02);
    this.#barked(limb, wood, drawn);
    if (!isShort) {
      this.#leafed(limb);
      return;
    }
    this.#ends.set(bough, limb.cut);
    cracks(paint, wood, draw, {
      n: clamp(Math.round(thick * 26), 2, 6),
      row,
      tone: tone - 0.02,
      size: clamp(0.5 + 2.4 * thick, 0.55, 1.4),
    });
    splinter(ask, draw, line, radius(1), true);
  }

  #barked(limb: Reached, wood: ReturnType<typeof limbOf>, grain: Line): void {
    const { ask, lives } = this.#tree;
    const { bark: kind } = lives.nature;
    const { paint } = ask.planter;
    const { bough, i, line, thick, collar } = limb;
    const size = Math.sqrt(ask.H / 9);
    const n = (ask.marks * 0.4 * thick * longOf(line)) / this.#heft;
    const skip = webOf(limb);
    if (ask.weight > 0 && thick > 0.03) {
      bark(paint, wood, {
        kind,
        n,
        seed: 60 + i,
        axis: wayOn(line, 0.4),
        grain,
        size: 0.75 * size,
        until: longOf(bough.line) * 0.6,
        dim: 0.02,
        skip,
      });
    }
    if (thick <= 0.1 || !isRough(kind)) return;
    const { row, tone } = BARK[kind];
    weathered(paint, wood, {
      line: grain,
      n,
      seed: 260 + i,
      row,
      tone: tone - 0.05,
      size: 0.8 * size,
      rags: 0.25,
      lichen: 0.12,
      swell: 0.7 * collar.wide,
      skip,
    });
  }

  /** Opens the mass at the end of a limb into lobes, with a twig to each. */
  #leafed({ bough: { line, mass }, own, base }: Reached): void {
    const { ask, lives } = this.#tree;
    const { plan } = lives;
    const { weight } = ask;
    const more = Number(weight > 2) + Number(weight > 3);
    const tight = (plan.tight ?? 0.62) * (weight > 2 ? 1.1 : 1);
    const mine = lobesOf(this.#draw, mass, plan.lobes + more, tight);
    this.lobes.push(...mine);
    this.nodes.push(...line.slice(Math.trunc(line.length * 0.4)));
    for (const [j, lobe] of mine.slice(1).entries()) {
      const at = 0.5 + (0.42 * j) / mine.length;
      const how = { lift: 0.1, sway: 0.15, steps: 9 };
      const twig = fork(this.#draw, line, at, lobe.c, how);
      const wide = Math.min(own(0.5) * base * 0.5, 0.04 * longOf(twig));
      this.#twig(twig, Math.max(0.006, wide));
      this.tips.push([lobe.c, lobe]);
      this.nodes.push(...twig.slice(3));
      this.#spurs(twig, lobe);
    }
  }

  /** A twig as thick as a finger is drawn as wood. As strokes it would cross the sky in straight dashes. At head height it is green and lies among the leaves, or it would be left hanging alone there when they fade before the eye. */
  #twig(twig: Line, wide: number): void {
    const { ask, lives } = this.#tree;
    const { bark: kind, leaf } = lives.nature;
    const { row, tone } = BARK[kind];
    const isMet = wide < 0.03 && pointOn(twig, 0.5)[1] < 4.4;
    if (!isMet && wide > 0.011) {
      const line = Array.from({ length: 7 }, (_, k) => pointOn(twig, k / 6));
      const limb = limbOf(line, (t) => wide * (0.1 + 0.9 * (1 - t) ** 0.8), {
        sides: wide > 0.035 ? 5 : 4,
      });
      timber(ask, limb, row, tone - 0.16);
      return;
    }
    const green = { row: leaf.under, tone: leaf.tone - 0.24 };
    strand(ask, isMet ? "leaves" : "canopy", twig, {
      half: (t) => 0.75 * wide * (0.12 + 0.88 * (1 - t) ** 0.8),
      ...(isMet ? green : { row, tone: tone - 0.16 }),
      seed: this.#draw(),
    });
  }

  /** The last short twigs, each to a place just inside the edge of a lobe. */
  #spurs(twig: Line, lobe: Lobe): void {
    const { ask } = this.#tree;
    const draw = this.#draw;
    const size = Math.sqrt(ask.H / 9);
    for (let k = 0; k < (ask.weight > 2 ? 2 : 3); k++) {
      const a = k * 2.4 + draw() * 2;
      const v = lerp(-0.4, 0.7, draw());
      const e = Math.sqrt(1 - v * v);
      const out: Vec3 = [Math.cos(a) * e, v, Math.sin(a) * e];
      const way = normalized(along(out, wayOn(twig, 0.9), 0.9));
      const tip = add(scale(times(way, lobe.r), 0.74), lobe.c);
      this.tips.push([tip, lobe]);
      const how = { lift: 0.12, sway: 0.16, steps: 6 };
      const spur = fork(draw, twig, 0.35 + 0.18 * k, tip, how);
      this.nodes.push(...spur.slice(2));
      strand(ask, "canopy", spur, {
        half: (t) => size * lerp(0.011, 0.003, t),
        ...this.#ink,
        seed: draw(),
      });
    }
  }

  /** One more twig from the drawn wood to a spray. */
  tie(line: Line): void {
    const { ask } = this.#tree;
    const size = Math.sqrt(ask.H / 9);
    strand(ask, "canopy", line, {
      half: (t) => size * lerp(0.0075, 0.003, t),
      ...this.#ink,
    });
  }
}

/** How the finished places of a limb are moved: torn at an end that broke, or spread over the wood it comes out of. */
function settleOf(
  { isShort, line, i, radius, collar, place }: Reached,
  last: number,
): Skin["settle"] {
  if (isShort) {
    return (p, t, h) => {
      if (t <= 0.9) return p;
      const torn =
        0.9 * Math.max(0, Math.cos(h - i)) ** 3 +
        0.35 * Math.sin(5 * h + i) -
        0.2;
      return along(p, wayOn(line, 1), radius(1) * torn * smooth(0.9, 1, t));
    };
  }
  const { out, trunkward, root, web, wide } = collar;
  if (out === 0) return undefined;
  return (p, t) => {
    const at = place(t) * last;
    const above = dot(sub(p, pointOn(line, at)), trunkward);
    const off = sizeOf(squareTo(sub(p, root), trunkward));
    const free = clamp((off - 0.94 * wide) / web);
    const up = web * (above > 0 ? 0.6 : 1) * (1 - free) ** 2 * above;
    return along(p, trunkward, up / Math.max(1e-3, radius(at)));
  };
}

/** Where the wood of a limb runs along its parent. The grain of the limb would lie across it, so no stroke of its bark goes there. */
function webOf({
  line,
  radius,
  collar,
  place,
}: Reached): ((p: Vec3) => boolean) | undefined {
  const { out, trunkward, root, web, wide } = collar;
  if (out === 0) return undefined;
  const heart = Array.from({ length: 11 }, (_, i) =>
    pointOn(line, lerp(0.5 * out, 1.3 * place(0.6), i / 10)),
  );
  return (p) => {
    const off = sizeOf(squareTo(sub(p, root), trunkward)) - wide;
    if (off > web) return false;
    const near = Math.min(...heart.map((q) => gapOf(p, q)));
    return near > 1.12 * radius(out);
  };
}

const spreadOf = (masses: readonly Mass[]): number =>
  masses.reduce((sum, { r, full }) => sum + r[0] ** 2 * full, 0);

/** A crown that has lost limbs has lost their leaves too. What is left does not grow denser for it. */
function shareLeft(now: readonly Mass[], once: readonly Mass[]): number {
  return Math.min(1, spreadOf(now) / Math.max(0.01, spreadOf(once))) ** 0.62;
}

/** How far up each stem still goes. A slender leader has nothing but its leaves to hide it. Where those have died it is long gone too, or a rod would stand against the sky. */
function endsOf(
  { stems }: Frame,
  { plan, fate }: Lives,
  H: number,
): ReadonlyMap<Stem, number> {
  if (plan.girth >= 0.03 * H) return new Map();
  const more = fate.lost > 0.4 ? 0.1 : 0.04;
  return new Map(
    stems.map((stem) => {
      const alive = stem.kids.filter((kid) => !isDead(kid));
      const top = Math.max(0.2, ...alive.map(({ at }) => at)) + more;
      return [stem, Math.min(1, top)];
    }),
  );
}

export function living(ask: Ask, lives: Lives): Grown {
  const { draw, H } = ask;
  const { plan, nature, fate } = lives;
  const { leaf } = nature;
  const own = draw("limbs");
  const faded = fadedOf(plan, leaf);
  const masses = wither(draw("fate"), plan.masses, fate, H, faded);
  const frame = grow(own, plan.stems, masses, plan.habit, plan.girth);
  const { thickness, boughs } = frame;
  const girthAt = (wood: Wood): Thick => {
    const thick = thickness(wood);
    const least = isBough(wood) ? 0 : thick(0) * (plan.stout ?? 0);
    return (t) => Math.max(thick(t), least * (1 - 0.12 * t));
  };
  const ends = endsOf(frame, lives, H);
  const tree = { ...frame, ask, lives, ends, girthAt };
  const risers = risersOf(tree);
  const trunks = trunksOf(tree, risers);
  const limbs = new Limbs(tree, risers, own);
  limbs.paint();
  const { lobes, tips, nodes } = limbs;
  const share = shareLeft(
    boughs.map(({ mass }) => mass),
    plan.masses,
  );
  foliage(ask, {
    lobes,
    n: ask.leaves * share,
    seed: Math.trunc(draw("leaves")() * 1e6),
    leaf,
    size: H / 9,
    tips,
    twigs: { nodes, draw: (line) => limbs.tie(line) },
  });
  return { trunks, boughs: limbs.left, thickness, lobes };
}
