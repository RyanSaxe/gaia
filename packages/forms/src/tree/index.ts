// Trees: thirteen species, from a whip of a sapling to a giant that a village
// gathers under, and from a full glowing crown to a silver snag or a mossy log
// with new growth on it.

import { type Stream, type Vec3, drawsFrom, totalOf } from "@gaia/numbers";
import type { Age, Form, Lamp, Post, Weight } from "../form.ts";
import { type Line, pointOn, wayOn } from "../lines.ts";
import { PER_MARK } from "../paint/marks.ts";
import { Paint, type Parts, type Placed } from "../paint/paint.ts";
import { Planter, standing as shownOf } from "../shrub/sow.ts";
import type { Bark } from "./bark.ts";
import type { Ask, Trunk } from "./bole.ts";
import type { Plan } from "./dome.ts";
import { fallen } from "./fallen.ts";
import { mast } from "./firs.ts";
import { ferns, petals, posy, tufts, tuftsAt } from "./foot.ts";
import { lantern, seat, stake, swing } from "./gifts.ts";
import { type Bough, isBough } from "./grow.ts";
import { atHeight, reachOf } from "./growth.ts";
import { ivy } from "./ivy.ts";
import { BROADLEAF, type Leafing } from "./leafing.ts";
import { mossy } from "./moss.ts";
import { NATURES, type Species, type Stance } from "./natures.ts";
import { type Snag, snag } from "./snag.ts";
import { grownAs } from "./stance.ts";
import { BIRCH, FIR, type Stood, standing } from "./standing.ts";

/** What keeps a tree company at its foot. */
type Company = "clear" | "ivy" | "flowers" | "moss";

export interface TreeAsked {
  readonly species: Species;
  readonly stance: Stance;
  readonly foot: Company;
  /** From trivial to vital, and from thriving to ruined. */
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Each weight's name in the seeds of its draws, its usual height and reach in meters, and the marks it is thinned toward. */
const SIZES = [
  { name: "trivial", high: 2.7, wide: 0.88, budget: 8000 },
  { name: "minor", high: 5.2, wide: 1.95, budget: 16000 },
  { name: "notable", high: 8.6, wide: 3.5, budget: 35000 },
  { name: "major", high: 12.4, wide: 5.1, budget: 70000 },
  { name: "vital", high: 17, wide: 7.3, budget: 130000 },
] as const;

/** A tree while it is painted: what was asked, and the marks it is planned for. */
interface Tree extends Omit<TreeAsked, "rand"> {
  readonly ask: Ask;
  readonly budget: number;
  /** The draws for what gathers at its foot. */
  readonly draw: () => number;
}

const natureOf = (species: Species): typeof BIRCH => {
  if (species === "birch") return BIRCH;
  return species === "fir" ? FIR : NATURES[species];
};

function treeOf(asked: TreeAsked, parts: Parts): Tree {
  const { weight, rand } = asked;
  // Nothing is ancient while it is small: a young elder is an oak.
  const isOak = asked.species === "elder" && weight < 2;
  const species = isOak ? "oak" : asked.species;
  const { name, high, wide, budget } = SIZES[weight];
  const drawOf = (part: string): (() => number) => {
    const own = rand.fork(`${part} ${species} ${name}`);
    return drawsFrom(Math.trunc(own.next() * 2 ** 31));
  };
  const size = drawOf("size");
  const own = natureOf(species);
  const grew = size();
  const H = high * own.tall * (0.74 + 0.5 * grew);
  const W = wide * own.wide * (1.06 - 0.12 * grew) * (0.92 + 0.16 * size());
  // Supporting twigs stay anchored until their carried foliage leaves; never cull them independently ahead of their sprays.
  const stem = 0;
  const ask: Ask = {
    planter: new Planter(new Paint(parts)),
    parts,
    crown: "canopy",
    stem,
    isBare: false,
    draw: drawOf,
    weight,
    H,
    W,
    sink: 0.5 + 0.35 * weight,
    leaves: budget * 0.815,
    marks: budget * 0.12,
  };
  return { ...asked, species, ask, budget, draw: drawOf("foot") };
}

/** Structural twigs ("strand" and "twig ...") are never randomly thinned out from under their leaves. */
const isThinned = ({ id, bag }: Placed): boolean =>
  (bag === "canopy" || bag === "leaves") &&
  !id.startsWith("strand|") &&
  !id.startsWith("twig ");

/** Thins the crown, and what climbs, evenly toward the budget of the tree. Parts that were not full to begin with are counted as fewer marks than they show, so a tree may end up half as large again as its budget, and a small one more. */
function thinned({ ask, budget }: Tree): Paint {
  const { paint } = ask.planter;
  const { canopy, leaves } = paint.bags;
  const draw = ask.draw("fit");
  // Marks inside shared parts count as well. A part is thinned by how full it is, so every use still draws the same marks.
  const held = totalOf(
    paint.placed.filter(isThinned).map(({ marks, full = 1 }) => marks * full),
  );
  const loose = paint.marks - totalOf(paint.placed.map(({ marks }) => marks));
  const over = loose + held - budget;
  if (over <= 0) return paint;
  const keep = 1 - over / (canopy.count + leaves.count + held);
  paint.placeAgain(
    paint.placed.map((use) => {
      if (!isThinned(use)) return use;
      const full = (use.full ?? 1) * keep;
      return { ...use, full, marks: shownOf(wholeOf(ask, use), full) };
    }),
  );
  for (const bag of [canopy, leaves]) {
    const { count } = bag;
    const left = Math.floor(count * keep);
    let kept = 0;
    bag.thin((i) => {
      const stays = (count - i) * draw() < left - kept;
      if (stays) kept++;
      return stays;
    });
  }
  return paint;
}

/** How many marks a part has when all of it is there. */
const wholeOf = ({ parts }: Ask, { id }: Placed): number =>
  (parts.all.get(id)?.length ?? 0) / PER_MARK;

/** The posts that keep a person from walking through its trunks. */
const postsOf = (trunks: readonly Trunk[], least = 0): readonly Post[] =>
  trunks.map(({ line, girth }) => ({
    at: atHeight(line[0] as Vec3, 0),
    radius: Math.max(least, girth * 1.3),
    height: 2.5,
  }));

type Built = Pick<Form, "radius" | "height" | "drape" | "solids" | "lamps">;

/** Only the foot of a standing tree leans with its slope. */
const drapeOf = ({ weight }: Ask): number => 1.1 + 0.25 * weight;

/** What was planned before it died. Of the slender trees it is a poplar. */
function ruinPlanOf({ ask, species, stance }: Tree): Plan {
  const { draw, weight, H, W } = ask;
  if (species === "birch" || species === "fir" || species === "poplar") {
    const small = weight > 2 ? 2 : weight;
    const size = { weight: small, H, W: H * 0.16 } as const;
    return NATURES.poplar.plan(draw("plan"), size);
  }
  const plan = NATURES[species].plan(draw("plan"), { weight, H, W });
  return grownAs(stance, plan, draw("stance"), H);
}

/** The share of dead trees of a sort that lie where they fell. */
function fellShare(species: Species, isFailing: boolean): number {
  if (isFailing) return 0.15;
  return species === "birch" || species === "poplar" ? 0.7 : 0.45;
}

/** How a tree stands that died on its feet. */
function snagOf({ species, foot, age }: Tree, plan: Plan, leaf: Leafing): Snag {
  const isFailing = age === 3;
  const isGreen = foot === "ivy" || foot === "moss" || species === "elder";
  return {
    plan,
    leaf,
    bark: isFailing ? natureOf(species).bark : deadBark(species),
    isClimbed: isFailing || isGreen,
    sprouts: species === "willow",
    isTower: isFailing,
  };
}

/** What is left of a tree that has died, or that is dying and lies sprouting or stands in nothing but its ivy. */
function ruin(planted: Tree, end: number): Built {
  const { species, foot, age, budget, draw } = planted;
  const { weight, H, leaves } = planted.ask;
  const isFailing = age === 3;
  const plan = ruinPlanOf(planted);
  const own = natureOf(species);
  const leaf = species === "blossom" ? { ...BROADLEAF, tone: 0.04 } : own.leaf;
  const ask = { ...planted.ask, leaves: leaves * 0.93, stem: 0, isBare: true };
  if (weight > 0 && end < fellShare(species, isFailing)) {
    const { girth } = plan;
    const { bark } = own;
    const how = { species, girth, bark, leaf, isAlive: isFailing };
    const log = fallen(ask, how);
    const wide = 0.9 + 0.1 * weight;
    if (foot !== "clear") posy(ask, draw, 0.6 + girth, wide, 2 + weight);
    return { ...log, solids: [log.solid] };
  }
  const left =
    species === "fir"
      ? { ...mast(ask), height: H * 0.86 }
      : snag(ask, snagOf(planted, plan, leaf));
  const { trunks } = left;
  const ring = (trunks[0] as Trunk).girth * (1.3 + plan.roots * 0.5);
  if (weight > 0) {
    for (const [i, trunk] of trunks.entries()) {
      mossed(ask, trunk, i, budget * 0.1, 0.8);
    }
  }
  tufts(ask, draw, ring, 40 + 30 * weight, 1 + 0.2 * weight);
  ferns(ask, draw, ring, 2 + 2 * weight, 0.26 + 0.06 * weight);
  if (foot === "flowers") {
    posy(ask, draw, ring, 0.8 + 0.12 * weight, 2 + weight);
  }
  return { ...left, drape: drapeOf(ask), solids: postsOf(trunks) };
}

/** The bark a dead tree still wears: warm weathered timber and furrowed bark rather than pale gray bone. */
function deadBark(species: Species): Bark {
  if (species === "birch") return "birch";
  return species === "elder" ? "furrowed" : "plated";
}

/** Moss up the shaded side of trunk `i`, in about `n` marks. */
function mossed(
  ask: Ask,
  { limb, girth, inside }: Trunk,
  i: number,
  n: number,
  deep: number,
): void {
  mossy(ask, limb, {
    n,
    seed: 5 + i,
    size: ask.H / 9,
    girth,
    within: (p) => !inside(p),
    deep,
  });
}

/** Where a limb is level enough to carry both ropes of a swing and as thick as an arm, with room to swing between the trunks. */
function swingAt(
  { trunks }: Stood,
  { boughs, thickness }: NonNullable<Stood["limbs"]>,
  ring: number,
): { readonly line: Line; readonly t: number } | undefined {
  const holds = (bough: Bough, t: number): boolean => {
    const p = pointOn(bough.line, t);
    const isHigh = p[1] > 2.8 && p[1] < 7.5 && reachOf(p) > ring + 1;
    const isLevel = Math.abs(wayOn(bough.line, t)[1]) < 0.45;
    if (!isHigh || !isLevel || thickness(bough)(t) <= 0.04) return false;
    return trunks.every(({ line, girth }) =>
      line.every(
        (q) => q[1] > 3 || Math.hypot(q[0] - p[0], q[2] - p[2]) > girth + 1,
      ),
    );
  };
  const stoutest = boughs
    .filter(({ parent }) => !isBough(parent))
    .toSorted((a, b) => b.mass.r[0] ** 2 - a.mass.r[0] ** 2);
  for (const bough of stoutest) {
    const t = [0.42, 0.36, 0.48, 0.3, 0.54, 0.6].find((at) => holds(bough, at));
    if (t !== undefined) return { line: bough.line, t };
  }
  return undefined;
}

/** Hangs up to eight lanterns from the lowest limbs, one fewer where there is a swing, and none beside another or over the swing. */
function lanterns(
  { ask, draw }: Tree,
  boughs: readonly Bough[],
  ring: number,
  hung: Vec3[],
): readonly Lamp[] {
  const places = boughs
    .flatMap(({ line }) => [0.45, 0.72, 0.95].map((t) => pointOn(line, t)))
    .filter((p) => p[1] > 3 && p[1] < 8 && reachOf(p) > ring + 0.8)
    .toSorted((a, b) => a[1] - b[1]);
  const lamps: Lamp[] = [];
  for (const p of places) {
    if (hung.length > 7) break;
    const isBeside = hung.some(
      (q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 1.8,
    );
    if (isBeside) continue;
    hung.push(p);
    lamps.push({ at: lantern(ask, draw, p) });
  }
  return lamps;
}

/** Trees that people gather under, and those with limbs for a swing. */
const SHADY: ReadonlySet<Species> = new Set([
  "oak",
  "lime",
  "beech",
  "blossom",
]);
const SPREADING: ReadonlySet<Species> = new Set([
  "oak",
  "lime",
  "beech",
  "maple",
  "elder",
]);

/** A stake for a sapling that someone planted, or a seat round the greatest. */
function attended(
  { ask, species, draw }: Tree,
  { trunks, height }: Stood,
): void {
  const { weight } = ask;
  const { line, limb } = trunks[0] as Trunk;
  if (weight === 0 && ask.draw("stake")() < 0.6) {
    stake(ask, draw, line, height);
  }
  const isAlone = weight === 4 && trunks.length === 1;
  if (isAlone && SHADY.has(species) && ask.draw("bench")() < 0.6) {
    seat(ask, draw, limb.surface);
  }
}

/** What people have brought to a tree that is well. Gives back the lights they hung in it. */
function visited(planted: Tree, stood: Stood, ring: number): readonly Lamp[] {
  const { ask, species, age } = planted;
  const { weight } = ask;
  const { limbs } = stood;
  attended(planted, stood);
  if (weight < 3 || !SPREADING.has(species) || limbs === undefined) return [];
  const swung = swingAt(stood, limbs, ring);
  if (swung !== undefined) swing(ask, swung.line, swung.t);
  if (weight < 4 || age > 0) return [];
  const hung = swung === undefined ? [] : [pointOn(swung.line, swung.t)];
  return lanterns(planted, limbs.boughs, ring, hung);
}

/** Moss and ivy on the trunks of a living tree. */
function grownOver(
  { ask, foot, age, budget }: Tree,
  trunks: readonly Trunk[],
): void {
  const { weight, H } = ask;
  const isFailing = age === 3;
  const isClimbed = weight > 0 && (foot === "ivy" || isFailing);
  const each = trunks.length;
  for (const [i, trunk] of trunks.entries()) {
    if (weight > 1) {
      const deep = foot === "moss" ? 0.85 : 0.35;
      mossed(ask, trunk, i, (budget * 0.05) / each, deep);
    }
    if (!isClimbed) continue;
    ivy(ask, trunk.limb, {
      n: (budget * 0.15) / each,
      seed: 77 + i,
      high: H * (isFailing ? 0.55 : 0.4),
    });
  }
}

/** How many flowers have seeded at its foot. */
function plantsAt({ ask, foot, age }: Tree): number {
  const { weight } = ask;
  if (foot === "flowers") return 2 + Math.round(1.6 * weight);
  return age === 0 && ask.draw("posy")() < 0.5 ? 1 + weight : 0;
}

/** What grows at the foot of a living tree. */
function rooted(planted: Tree, { trunks }: Stood, ring: number): void {
  const { ask, foot, species, age, budget, draw } = planted;
  const { weight } = ask;
  const isFailing = age === 3;
  grownOver(planted, trunks);
  const toes = trunks.flatMap((trunk) => trunk.toes);
  tuftsAt(ask, ask.draw("toes"), toes, 1 + 0.25 * weight);
  const long = (age > 1 ? 1.3 : 0.8) + 0.15 * weight;
  tufts(ask, draw, ring, 30 + 25 * weight, long);
  const plants = plantsAt(planted);
  if (plants > 0) posy(ask, draw, ring, 1 + 0.14 * weight, plants);
  if (weight > 0 && (foot === "moss" || isFailing)) {
    ferns(ask, draw, ring, 1 + 2 * weight, 0.26 + 0.05 * weight);
  }
  if (species === "blossom" && age < 2) {
    petals(ask, draw, ring + 0.7 + 0.25 * weight, budget * 0.02);
  }
}

function alive(planted: Tree, age: Exclude<Age, 4>): Built {
  const { ask, species, stance } = planted;
  const stood = standing(ask, { species, stance, age });
  // The children of a fir keep to themselves.
  const isFir = species === "fir";
  const family = isFir ? stood.trunks.slice(0, 1) : stood.trunks;
  const own = { ...stood, trunks: family };
  const apart = Math.max(...family.map(({ line }) => reachOf(line[0] as Vec3)));
  const { girth } = family[0] as Trunk;
  const ring = (isFir ? 0 : apart) + girth * (1.25 + stood.roots * 0.55);
  rooted(planted, own, ring);
  const lamps = age < 2 ? visited(planted, own, ring) : [];
  return {
    radius: stood.radius,
    height: stood.height,
    drape: drapeOf(ask),
    solids: postsOf(stood.trunks, 0.1),
    lamps,
  };
}

export function tree(asked: TreeAsked, parts: Parts): Form {
  const planted = treeOf(asked, parts);
  const { ask, species, age } = planted;
  const end = ask.draw("end")();
  // Most failing trees still stand in some leaf. A few lie sprouting where they fell, and of a few only the ivy is well.
  const isDying = age === 3 && ask.weight > 0 && end < 0.34;
  const isGone = isDying && !(species === "fir" && end >= 0.15);
  const {
    radius,
    height,
    drape,
    solids,
    lamps = [],
  } = age === 4 || isGone ? ruin(planted, end) : alive(planted, age);
  return {
    paints: [thinned(planted)],
    radius,
    height,
    sink: ask.sink,
    ...(drape === undefined ? {} : { drape }),
    solids,
    lamps,
  };
}
