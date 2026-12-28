// An old apple tree: a leaning trunk, crooked boughs that divide down to twigs,
// and leaf in separate clouds with air between.

import {
  type Vec3,
  add,
  along,
  drawsFrom,
  lerp,
  mix,
  noise,
  scale,
  smooth,
} from "@gaia/numbers";
import { type Draw, strayed, wobble } from "../beds/chance.ts";
import { times } from "../crowns/lobes.ts";
import type { Age } from "../form.ts";
import { limbOf } from "../limb.ts";
import { type Line, curve, fork, pointOn } from "../lines.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { blossom } from "../shrub/blossom.ts";
import { bark } from "../tree/bark.ts";
import { foliage } from "../tree/crown.ts";
import {
  type Mass,
  type Thick,
  type Wood,
  type Frame,
  grow,
  isBough,
  lobesOf,
} from "../tree/grow.ts";
import { BROADLEAF, type Lobe } from "../tree/leafing.ts";
import { thread } from "../tree/twigs.ts";
import { ROUND } from "../shrub/strokes.ts";
import { MIDDLE, type Site, type Yard, standIn, turf, wildAt } from "./yard.ts";

/** By its age: how large it still is, how thick its leaves stand on all of it and on a bough, and the share of its boughs that are bare. */
const YEARS = [
  { size: 1.05, leaves: 1, full: 1, bare: 0 },
  { size: 1, leaves: 1, full: 1, bare: 0 },
  { size: 1, leaves: 0.74, full: 0.9, bare: 0 },
  { size: 1.05, leaves: 0.62, full: 0.72, bare: 0.4 - 0.12 },
  { size: 1.1, leaves: 0.5, full: 0.55, bare: 0.4 },
] as const;

/** A tree while it is painted round its own foot. */
interface Tree {
  readonly site: Site;
  readonly draw: Draw;
  readonly age: Age;
  readonly seed: number;
  /** How large it is. */
  readonly k: number;
}

/** Clouds of leaves in a ring about the head of the trunk, and one over them. */
function cloudsOf({ draw, age, k }: Tree, lean: Vec3, h: number): Mass[] {
  const { full, bare } = YEARS[age];
  const many = 6 + Math.trunc(draw() * 2);
  const first = draw() * ROUND;
  return Array.from({ length: many }, (_, i): Mass => {
    const isTop = i === many - 1;
    const a = first + (i / (many - 1)) * ROUND + wobble(draw, 0.5);
    const o = (isTop ? 0.2 : lerp(0.8, 1.2, draw())) * k;
    const w = lerp(0.52, 0.7, draw()) * k;
    const y = (isTop ? 2.72 : lerp(1.8, 2.35, draw())) * k;
    const isBare = bare > 0 && !isTop && draw() < bare;
    return {
      c: [lean[0] * h + Math.cos(a) * o, y, lean[2] * h + Math.sin(a) * o],
      r: [w, w * 0.68],
      full: isBare ? 0 : full,
    };
  });
}

/** How thick a bough is drawn. None is thicker than the one it grows from is there. */
function drawnBy(frame: Frame, wood: Wood): Thick {
  const own = frame.thickness(wood);
  const wide = wideAt(frame, wood);
  return (t) => Math.min(own(t), wide * (0.72 + 0.1 * Math.exp(-t * 12)));
}
const wideAt = (frame: Frame, wood: Wood): number =>
  isBough(wood) ? drawnBy(frame, wood.parent)(wood.at) : 9;

/** One length of wood, with the bark on it. */
function woodOf(
  { site, age, seed }: Tree,
  frame: Frame,
  wood: Wood,
  i: number,
  isDead: boolean,
): void {
  const { line } = wood;
  const { paint } = site;
  const thick = drawnBy(frame, wood);
  const isStem = i === 0;
  const swell = (t: number): number =>
    isStem ? 1 + 0.55 * smooth(0.24, 0.08, t) : 1;
  const limb = limbOf(line, (t) => Math.max(0.008, thick(t)) * swell(t), {
    sides: isStem ? 10 : 7,
    ...(isBough(wood)
      ? {
          joins: {
            line: wood.parent.line,
            at: wood.at,
            radius: wideAt(frame, wood),
          },
        }
      : {}),
  });
  // Dead wood is the living wood bleached: the same brown, paler, under silver strokes.
  if (isDead) paint.wood.add(limb.surface, R.timber, 0.02);
  else paint.wood.add(limb.surface, R.bark, -0.07 - 0.04 * wildAt(age));
  bark(paint, limb, {
    kind: isDead ? "silver" : "furrowed",
    n: isStem ? 150 : 26,
    seed: (seed % 900) + i,
    size: 0.42,
    grain: line,
  });
}

/** Every bough runs out in crooked spurs. Gives back points along them for anchoring foliage. */
function spursOf(
  { site, draw, k }: Tree,
  line: Line,
  isDead: boolean,
): readonly Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < (isDead ? 8 : 4); i++) {
    const a = pointOn(line, lerp(0.35, 1, draw()));
    const l = lerp(0.18, 0.42, draw()) * k;
    const d = normalized([
      wobble(draw, 1.6),
      0.45 + wobble(draw, 0.7),
      wobble(draw, 1.6),
    ]);
    const bent = add(along(a, d, l * 0.5), strayed(draw, 0.09, 0.09, 0.09));
    const spur = curve([a, bent, along(a, d, l)], 5);
    thread(site.paint.bags.leaves, spur, {
      half: (u) => 0.0075 * (1 - 0.6 * u),
      row: isDead ? R.timber : R.bark,
      tone: isDead ? -0.02 : -0.12,
      seed: draw(),
    });
    if (!isDead) out.push(...spur.slice(1));
  }
  return out;
}

/** An apple is round from every side: a dark body, its lit upper half, a soft light on that, and a stalk with a leaf. */
function apple({ paint }: Site, c: Vec3, y: number): void {
  const deep = -0.26 + 0.05 * y;
  const lay = (
    up: number,
    own: Pick<Mark, "w" | "h" | "tone"> & Partial<Mark>,
  ): void =>
    paint.bags.bloom.add({
      p: add(c, [0, up, 0]),
      n: SUNUP,
      dir: [1, 0, 0],
      mark: MARK.dab,
      row: R.coral,
      face: 0.9,
      seed: 0.5,
      ...own,
    });
  // A dab is wider than high, so a round one is asked for higher than wide, and two of them across each other have a calm edge.
  const body = { w: 0.037, h: 0.051, tone: deep };
  lay(0, body);
  lay(0, { ...body, lift: 0.002, dir: [0, 1, 0] });
  lay(0.005, { w: 0.03, h: 0.038, tone: deep + 0.11, lift: 0.012 });
  lay(0.013, { w: 0.014, h: 0.014, tone: deep + 0.24, lift: 0.024 });
  lay(0.04, {
    w: 0.009,
    h: 0.0035,
    tone: -0.15,
    lift: 0.014,
    dir: [0.25, 1, 0],
    mark: MARK.streak,
    row: R.bark,
  });
  lay(0.046, {
    w: 0.03,
    h: 0.013,
    tone: -0.08,
    lift: 0.018,
    dir: [1, 0.35, 0.3],
    mark: MARK.blade,
    row: R.leaf,
  });
}

/** Nearest living wood node to a candidate blossom/fruit position, snapped within tight contact reach. */
function nearNode(want: Vec3, nodes: readonly Vec3[], maxOff: number): Vec3 {
  let best: Vec3 | undefined;
  let bestD2 = Infinity;
  for (const node of nodes) {
    const dx = node[0] - want[0];
    const dy = node[1] - want[1];
    const dz = node[2] - want[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= bestD2) continue;
    bestD2 = d2;
    best = node;
  }
  if (best === undefined || bestD2 <= maxOff * maxOff) return want;
  return mix(best, want, maxOff / Math.sqrt(bestD2));
}

/** Flowers or fruit, anchored tightly to living twigs out where the light is. */
function bearing(
  { site, draw, age, seed }: Tree,
  lobes: readonly Lobe[],
  nodes: readonly Vec3[],
): void {
  const isFruit = noise(seed % 91, 5) > 0.5;
  for (const lobe of lobes) {
    for (let j = 0; j < (age < 4 ? 2 : 1); j++) {
      const a = draw() * ROUND;
      const y = lerp(-0.35, 0.85, draw());
      const e = Math.sqrt(1 - y * y);
      const d: Vec3 = [Math.cos(a) * e, y, Math.sin(a) * e];
      const raw = add(scale(times(d, lobe.r), 0.9), lobe.c);
      const c = nearNode(raw, nodes, 0.12);
      if (isFruit) {
        if (j % 2 === 1) apple(site, c, y);
        continue;
      }
      for (let i = 0; i < 5; i++) {
        blossom(site, draw, {
          p: add(c, strayed(draw, 0.08, 0.07, 0.08)),
          n: d,
          size: lerp(0.02, 0.028, draw()),
          row: R.blossom,
          tone: wobble(draw, 0.06),
        });
      }
    }
  }
}

/** The leaves of the whole tree. Beside the eye each spray is tied to the wood by a twig. */
function leaved(
  { site, draw, age, seed }: Tree,
  lobes: readonly Lobe[],
  nodes: readonly Vec3[],
): void {
  const { leaves } = site.paint.bags;
  const tie = (line: Line): void =>
    thread(leaves, line, {
      half: () => 0.0045,
      row: R.bark,
      tone: -0.12,
      seed: draw(),
      parts: 2,
    });
  foliage(
    { planter: site, crown: "leaves", stem: 0, isBare: false },
    {
      lobes,
      n: 950 * YEARS[age].leaves,
      seed: seed % 9973,
      leaf: {
        ...BROADLEAF,
        per: 24,
        spray: 0.36,
        size: 0.063,
        air: 0.13,
        body: 0.17,
        form: 0.78,
        low: -0.85,
        tone: -0.02,
      },
      size: 0.62,
      twigs: { nodes, draw: tie },
    },
  );
}

/** Geometry returned from `appleTree` so variants can anchor attachments to the actual trunk. */
export interface AppleTrunk {
  readonly stem: Line;
  readonly k: number;
}

function appleOf(tree: Tree): Line {
  const { draw, k } = tree;
  const h = 1.75 * k;
  const lean: Vec3 = [wobble(draw, 0.5), 0, wobble(draw, 0.5)];
  const stem = curve(
    [
      [0, -0.3, 0],
      [0, 0.15, 0],
      [
        lean[0] * -0.1 * h + wobble(draw, 0.12),
        h * 0.5,
        lean[2] * -0.1 * h + wobble(draw, 0.12),
      ],
      [lean[0] * h, h, lean[2] * h],
    ],
    14,
  );
  const masses = cloudsOf(tree, lean, h);
  const habit = { from: 0.52, lift: 0.18, sway: 0.13, stem: 0.9, rise: 0.4 };
  const frame = grow(draw, [stem], masses, habit, 0.125 * k);
  const nodes: Vec3[] = [];
  const lobes: Lobe[] = [];
  for (const [i, wood] of [...frame.stems, ...frame.boughs].entries()) {
    const isDead = isBough(wood) && wood.mass.full === 0;
    woodOf(tree, frame, wood, i, isDead);
    if (!isDead) {
      for (let j = 0; j <= 8; j++) {
        nodes.push(pointOn(wood.line, 0.35 + 0.65 * (j / 8)));
      }
    }
    if (i > 0) nodes.push(...spursOf(tree, wood.line, isDead));
    if (!isBough(wood) || isDead) continue;
    const mine = lobesOf(draw, wood.mass, 4);
    lobes.push(...mine);
    for (const [j, lobe] of mine.slice(1).entries()) {
      const twig = fork(draw, wood.line, 0.45 + 0.15 * j, lobe.c, {
        lift: 0.08,
        sway: 0.1,
        steps: 6,
      });
      thread(tree.site.paint.bags.leaves, twig, {
        half: (u) => 0.008 * (1 - 0.55 * u),
        row: R.bark,
        tone: -0.12,
        seed: draw(),
        parts: 3,
      });
      nodes.push(...twig.slice(1));
    }
  }
  leaved(tree, lobes, nodes);
  bearing(tree, lobes, nodes);
  return stem;
}

export function appleTree(yard: Yard, seed: number): AppleTrunk {
  const { age } = yard;
  const draw = drawsFrom(seed + 3);
  const { size: k } = YEARS[age];
  let stem: Line = [];
  standIn(yard, MIDDLE, (site) => {
    stem = appleOf({ site, draw, age, seed, k });
  });
  const wild = wildAt(age);
  turf(yard, { ...MIDDLE, n: 14, wide: 0.32, tall: 0.22, wild });
  return { stem, k };
}
