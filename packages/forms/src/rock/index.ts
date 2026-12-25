// Stones, from a doorstep stone to an outcrop. There are seven ways a stone can
// have come here, each built again for every importance.

import {
  type Stream,
  type Vec3,
  clamp,
  distance,
  noise,
  scale,
  totalOf,
} from "@gaia/numbers";
import type { Form, Post } from "../form.ts";
import { R } from "../paint/light.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { boulders, mossy } from "./boulders.ts";
import { brushed } from "./brush.ts";
import { cairn } from "./cairn.ts";
import { cracks } from "./cracks.ts";
import { type Foot, contact, footOf, turf } from "./foot.ts";
import type { Age, Group, Maker, Weight } from "./group.ts";
import { type Bloom, fern, herbs, posy, seedling, trail } from "./growth.ts";
import { lichen } from "./lichen.ts";
import type { Mantle } from "./moss.ts";
import { heaps } from "./mound.ts";
import { pelt } from "./pelt.ts";
import { type Skin, onSkin, skinOf } from "./skin.ts";
import { slabs } from "./slabs.ts";
import { standing } from "./standing.ts";
import { steps } from "./steps.ts";
import { type Stone, facets, grown, highest, through } from "./stone.ts";
import { type Canvas, Unlike } from "../paint/touches.ts";
import { wall } from "./wall.ts";
import { type Known, known } from "./worn.ts";

const MAKERS = {
  boulders,
  slabs,
  mossy,
  wall,
  standing,
  cairn,
  steps,
} as const satisfies Readonly<Record<string, Maker>>;

/** The ramps of a kind of stone. */
interface Hue {
  /** Of its tops and of its sides. */
  readonly rows: readonly [number, number];
  /** Of the touches laid over them. */
  readonly glaze: readonly number[];
  readonly lichen: number;
  /** How far it is shifted in value, so that only tops in the sun are pale. */
  readonly tone: number;
}
const MOTTLED = [R.stone, R.lichen, R.stone, R.lichen] as const;
// Bone is far paler than the stone, so on cool stone only lichen takes it.
const HUES = {
  gray: {
    rows: [R.stone, R.lichen],
    glaze: MOTTLED,
    lichen: R.lichen,
    tone: 0.03,
  },
  warm: {
    rows: [R.earth, R.lichen],
    glaze: MOTTLED,
    lichen: R.lichen,
    tone: 0.02,
  },
  cool: {
    rows: [R.stone, R.lichen],
    glaze: [R.stone, R.stone, R.lichen],
    lichen: R.bone,
    tone: 0.03,
  },
} as const satisfies Readonly<Record<string, Hue>>;

export interface RockAsked {
  readonly form: keyof typeof MAKERS;
  readonly stone: keyof typeof HUES;
  /** From trivial to vital, and from thriving to ruined. */
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** What each weight gives: how far a group reaches, the marks it may have, how fine its skin is, how wide the tongues of its moss are, and how far it sinks into a slope. */
const SIZES = [
  { reach: 0.68, budget: 1000, step: 0.09, moss: 0.4, sink: 0.1 },
  { reach: 1.15, budget: 2000, step: 0.105, moss: 0.55, sink: 0.12 },
  { reach: 1.85, budget: 5000, step: 0.135, moss: 0.8, sink: 0.16 },
  { reach: 2.95, budget: 9000, step: 0.175, moss: 1.1, sink: 0.2 },
  { reach: 4.5, budget: 16000, step: 0.22, moss: 1.4, sink: 0.25 },
] as const;

/** How far moss has come at each age, how much of that is up to the damp, how high its skirt climbs, the share of blades gone to seed, and how many flowers there are. */
const AGES = [
  { reach: -0.47, damp: 0.6, foot: 0.1, wild: 0, posies: 3.6 },
  { reach: -0.38, damp: 0.55, foot: 0.1, wild: 0, posies: 1.6 },
  { reach: -0.2, damp: 0.45, foot: 0.12, wild: 0.35, posies: 0.8 },
  { reach: -0.02, damp: 0.3, foot: 0.14, wild: 0.45, posies: 0.7 },
  { reach: 0.08, damp: 0.18, foot: 0.17, wild: 0.3, posies: 0.9 },
] as const;

const BLOOMS: readonly Bloom[] = [
  { row: R.daisy, eye: R.sun },
  { row: R.sun },
  { row: R.rose, eye: R.sun },
  { row: R.violet },
  { row: R.sky, eye: R.sun },
  { row: R.coral },
];

/** Dry strokes a build may have on its stones, as a share of its budget. */
const STROKES = 1.15;

/** The widest a group lies from its middle above the ground. */
const reachOf = (stones: readonly Stone[]): number =>
  Math.max(
    0.1,
    ...stones.flatMap((s) =>
      facets(s).flatMap((f) =>
        f.points.flatMap((p) => (p[1] > -0.1 ? [Math.hypot(p[0], p[2])] : [])),
      ),
    ),
  );

/** A group of stones about to be painted. */
class Rock {
  readonly #asked: RockAsked;
  readonly #canvas: Canvas;
  readonly #group: Group;
  readonly #hue: Hue;
  /** How much smaller the group is built, to keep to its ground. */
  readonly #fit: number;
  readonly #all: readonly Known[];
  readonly #o: number;
  /** Whether it is a work of many small stones, which are painted as one. */
  readonly #isWork: boolean;
  readonly #skins: readonly Skin[];
  /** The stones' numbers, the largest first, which a person looks at first. */
  readonly #order: readonly number[];
  /** Marks spent on dry strokes. They are parts and cost little, so they have an allowance of their own and take nothing from what grows here. */
  #stroked = 0;

  constructor(asked: RockAsked, parts: Parts) {
    const { form, stone, weight, age, rand } = asked;
    this.#asked = asked;
    this.#canvas = { paint: new Paint(parts), unlike: new Unlike() };
    this.#hue = HUES[stone];
    const group = MAKERS[form](weight, age, rand.fork("form"));
    this.#group = group;
    const isWhole = group.mound !== undefined || group.core !== undefined;
    const wide = reachOf(group.stones);
    this.#fit = isWhole ? 1 : Math.min(1, this.#size.reach / wide);
    this.#all = group.stones.map((s) => known(grown(s, this.#fit)));
    this.#o = rand.fork("moss").range(0, 90);
    this.#isWork = this.#all.length > 24;
    this.#skins = this.#skinned();
    const areaOf = (i: number): number => (this.#all[i] as Known).r ** 2;
    this.#order = [...this.#all.keys()].toSorted(
      (a, b) => areaOf(b) - areaOf(a),
    );
  }

  get #size(): (typeof SIZES)[number] {
    return SIZES[this.#asked.weight];
  }

  get #top(): number {
    return Math.max(0.1, ...this.#all.map((k) => highest(k.s)));
  }

  /** Moss is one mantle over the whole work: over a wall it hangs from the wall's top, over a boulder from that boulder's own. */
  #mantle(): Mantle {
    const { weight, age } = this.#asked;
    const damp = this.#group.moss ?? 1;
    const { reach, damp: more, foot } = AGES[age];
    const tops = new Map(this.#all.map((k) => [k, highest(k.s)]));
    const near = new Map<string, number>();
    const over = (p: Vec3): number => {
      const key = `${Math.round(p[0] * 8)},${Math.round(p[2] * 8)}`;
      const had = near.get(key);
      if (had !== undefined) return had;
      const about = [...tops].flatMap(([{ at, r }, top]) =>
        Math.hypot(at[0] - p[0], at[2] - p[2]) < r * 0.7 + 0.2 ? [top] : [],
      );
      const top = Math.max(0.1, ...about);
      near.set(key, top);
      return top;
    };
    const crest: Mantle["crest"] = (p, k) => {
      const top = this.#isWork ? over(p) : (tops.get(k) as number);
      return [top, Math.max(this.#isWork ? 0.4 : 0.15, top)];
    };
    return {
      reach: reach + (damp - 1) * more,
      foot: foot * damp,
      crest,
      size: this.#size.moss,
      seed: this.#o,
      plump: 0.014 + 0.008 * weight,
    };
  }

  #skinned(): Skin[] {
    const { weight } = this.#asked;
    const mantle = this.#mantle();
    const isWork = this.#isWork;
    const own = this.#hue.tone + (this.#group.pale ?? 0);
    return this.#all.map((k, i) => {
      const fine = Math.max(k.r * 0.42, 0.03 + k.r * (isWork ? 0.6 : 0.12));
      const chance = noise(k.s.key * 13.7, i) - 0.5;
      return skinOf(k, this.#all, {
        step: Math.min(this.#size.step, fine),
        tone: own + chance * (isWork ? 0.14 : 0.08),
        mantle,
        deep: 0.35 + 0.13 * weight,
      });
    });
  }

  /** The skins carry their own mottling in their tone, so that every dab laid on them can take exactly the value under it. */
  #layGround(): void {
    const { form, age, rand } = this.#asked;
    heaps(this.#canvas, this.#group, {
      isOpen: form === "cairn" && age > 2,
      age,
      o: this.#o,
      rand,
      most: this.#size.budget * 0.1,
    });
    const { rows } = this.#hue;
    for (const { mesh, tone, ao, share } of this.#skins) {
      this.#canvas.paint.washes.push({
        mesh,
        tone,
        ao,
        share,
        rows: [...rows, R.moss, R.lawn],
        row: rows[0],
        patch: 0.8,
        rough: 0.03,
      });
    }
  }

  /** The share of the stones that one of them is. */
  #shareOf(i: number): number {
    const area = this.#all.map((k) => k.r ** 2);
    return (area[i] as number) / totalOf(area);
  }

  #paintStones(): void {
    const { weight: w, age, rand } = this.#asked;
    const { budget } = this.#size;
    const canvas = this.#canvas;
    const hue = this.#hue;
    const bloom = rand.fork("tender").pick([R.daisy, R.rose, R.sun]);
    const mossed = totalOf(this.#skins.map((s) => s.mossy));
    const fine = 0.022 + 0.0085 * w;
    const wild = age >= 2 && w > 0 ? 0.16 : 0;
    const most = Math.min(
      budget * (0.44 - wild * 0.6),
      mossed / (fine * fine * 0.75),
    );
    // Much moss takes larger touches, because a thin scatter reads as spots.
    const size = clamp(
      Math.sqrt(mossed / (0.75 * Math.max(1, most))),
      fine,
      1.5 * fine,
    );
    for (const i of this.#order) {
      const s = this.#skins[i] as Skin;
      const f = rand.fork(`stone ${i}`);
      const share = this.#shareOf(i);
      const before = canvas.paint.marks;
      brushed(canvas, s, {
        rand: f.fork("brush"),
        most: budget * STROKES * share,
        rows: hue.glaze,
      });
      this.#stroked += canvas.paint.marks - before;
      pelt(canvas, s, {
        rand: f.fork("moss"),
        most: (most * s.mossy) / Math.max(0.01, mossed),
        size,
        blades: w < 2 ? 0.02 : 0.05 + 0.02 * age,
        ...(age !== 2 && w > 0 ? { bloom } : {}),
      });
      if (s.of.r <= 0.2) continue;
      lichen(canvas, s, {
        rand: f.fork("lichen"),
        most: budget * 0.02 * share + 4,
        row: hue.lichen,
      });
    }
    this.#crack();
  }

  #crack(): void {
    const { weight: w, age, rand } = this.#asked;
    const isWork = this.#isWork;
    const few = isWork ? 2 + w : 1 + Math.floor(w / 2);
    for (const i of this.#order.slice(0, few)) {
      const s = this.#skins[i] as Skin;
      if (s.of.r <= (isWork ? 0.25 : 0.4)) continue;
      cracks(this.#canvas, s, {
        rand: rand.fork(`cracks ${i}`),
        count: isWork ? 1 : 2 + (w > 1 ? 1 : 0),
        row: R.lichen,
        wide: 1 + age * 0.08,
      });
    }
  }

  /** Whether so many marks more may be spent on what grows. */
  #hasRoom(cost: number): boolean {
    const spent = this.#canvas.paint.marks - this.#stroked;
    return spent + cost < this.#size.budget * 0.94;
  }

  /** Where seeds have lodged: first in the clefts, then on any ledge deep enough to hold a little earth. */
  #lodged(f: Stream): { readonly p: Vec3; readonly s: Skin }[] {
    const { weight: w } = this.#asked;
    const top = this.#top;
    const lodged = (this.#group.clefts ?? []).map((cleft) => {
      const q = scale(cleft, this.#fit);
      const tops = this.#all.map((k) => through(k.s, q[0], q[2])?.[1] ?? 0);
      const p: Vec3 = [q[0], Math.min(Math.max(0, ...tops), q[1] * 2), q[2]];
      const s = this.#skins.reduce((a, b) => (off(a, q) < off(b, q) ? a : b));
      return { p, s };
    });
    const ledges: { p: Vec3; s: Skin; good: number }[] = [];
    for (const i of this.#order.slice(0, 30)) {
      const s = this.#skins[i] as Skin;
      onSkin(
        s,
        30 / (1 + w),
        () => f.next(),
        ({ p, n, open }) => {
          const isLedge = n[1] > 0.62 && p[1] > 0.25 * top;
          if (!isLedge || open <= 0.45 || open >= 0.95) return;
          const good = 1 - Math.abs(open - 0.72) + 0.4 * f.next();
          ledges.push({ p, s, good });
        },
      );
    }
    for (const { p, s } of ledges.toSorted((a, b) => b.good - a.good)) {
      if (lodged.length >= 2 + w) break;
      const isClear = lodged.every((q) => distance(q.p, p) > 0.35 + 0.2 * w);
      if (isClear) lodged.push({ p, s });
    }
    return lodged;
  }

  /** What nobody tends, seeds take. */
  #seed(): void {
    const { form, weight: w, age, rand } = this.#asked;
    if (age < 2 || w === 0) return;
    const f = rand.fork("lodged");
    const few = Math.round(age - 1 + w * 0.5);
    for (const [i, { p, s }] of this.#lodged(f).slice(0, few).entries()) {
      const e = f.fork(`plant ${i}`);
      const isGrand = i === 0 && age >= 3 && w >= 2 && form !== "standing";
      this.#plant(p, isGrand, e);
      this.#hang(p, s, e);
    }
  }

  /** A seedling or a fern. */
  #plant(p: Vec3, isGrand: boolean, e: Stream): void {
    const { weight: w, age } = this.#asked;
    const top = this.#top;
    const high = clamp(top - p[1] + top * e.range(0.15, 0.4), 0.3, 1.9);
    const isTree = isGrand && e.next() < (age > 3 ? 0.6 : 0.35);
    if (isTree && this.#hasRoom(260 + 90 * w)) {
      seedling(this.#canvas, p, { rand: e, high, count: 200 + 80 * w });
    } else if (this.#hasRoom(300)) {
      fern(this.#canvas, [p[0], p[1] - 0.01, p[2]], {
        rand: e,
        size: (0.13 + 0.055 * w) * (isGrand ? 1.7 : 1),
        fronds: 7 + w,
      });
    }
  }

  /** Ivy, on what has long been left alone. */
  #hang(p: Vec3, s: Skin, e: Stream): void {
    const { weight: w, age } = this.#asked;
    if (age < 3 || e.next() >= 0.35 + (this.#group.ivy ?? 0)) return;
    for (let j = 0; j < 2 + w; j++) {
      if (!this.#hasRoom(140)) continue;
      trail(this.#canvas, s, p, {
        rand: e.fork(`trail ${j}`),
        long: clamp(this.#top * e.range(0.5, 1), 0.2, 1.8),
        count: 26 + 9 * w,
        size: 0.022 + 0.007 * w,
      });
    }
  }

  #plantFoot(): void {
    const { weight: w, age, rand } = this.#asked;
    const { budget } = this.#size;
    const canvas = this.#canvas;
    const feet = footOf(this.#all, rand.fork("feet"));
    const f = rand.fork("plants");
    contact(
      canvas,
      feet,
      f.fork("contact"),
      Math.floor(Math.min(budget * 0.04, 12 + 30 * w)),
      0.12 + 0.06 * w,
    );
    const left = budget - canvas.paint.marks + this.#stroked;
    turf(canvas, feet, {
      rand: f.fork("turf"),
      most: Math.floor(
        Math.min(budget * ((w > 0 ? 0.17 : 0.3) + 0.012 * age), left * 0.7),
      ),
      tall: 0.17 + 0.045 * w + 0.018 * age,
      wild: AGES[age].wild,
    });
    const beds = new Beds(feet, f);
    this.#posies(beds, f);
    this.#greens(beds, f);
  }

  #posies(beds: Beds, f: Stream): void {
    const { weight: w, age } = this.#asked;
    const bloom = f.fork("bloom").pick(BLOOMS);
    const second = f.fork("second").pick(BLOOMS);
    const count = 9 + 3 * w + (age > 0 ? 0 : 4 + 2 * w);
    const posies = Math.max(1, Math.round((1 + w) * AGES[age].posies));
    for (let i = 0; i < posies; i++) {
      const e = f.fork(`posy ${i}`);
      const p = beds.spot(`posy ${i}`, 0.2, 0.2 + 0.05 * w);
      const own = e.next() < 0.7 ? bloom : second;
      if (!this.#hasRoom(count * 3.5) || !beds.take(p, 0.12)) continue;
      posy(this.#canvas, p, {
        rand: e,
        count,
        tall: 0.14 + 0.03 * w,
        bloom: own,
        wide: 0.12 + 0.045 * w,
        size: 0.018 + 0.0022 * w,
      });
    }
  }

  /** Ferns and herbs by turns, the ferns first. */
  #greens(beds: Beds, f: Stream): void {
    const { weight: w, age } = this.#asked;
    const lush = this.#group.ferns ?? 1;
    const old = age > 2 ? 1 + w * 0.4 : 0;
    const ferns = Math.round(
      (0.6 + w) * Math.min(1.8, 0.55 + lush * 0.4) + old,
    );
    const clumps = 2 + 2 * w;
    for (let i = 0; i < Math.max(ferns, clumps); i++) {
      if (i < ferns) this.#fern(beds, f.fork(`fern ${i}`), i);
      if (i < clumps) this.#herb(beds, f.fork(`herb ${i}`), i);
    }
  }

  #fern(beds: Beds, e: Stream, i: number): void {
    const { weight: w } = this.#asked;
    const size = e.range(0.2, 0.3) * (1 + 0.32 * w) * (i > 0 ? 0.85 : 1.1);
    const p = beds.spot(`fern ${i}`, 0.5, 0.1 + 0.03 * w);
    const fronds = w > 0 ? 9 : 6;
    if (!this.#hasRoom(fronds * 30) || !beds.take(p, size * 0.8)) return;
    fern(this.#canvas, p, { rand: e, size, fronds });
  }

  #herb(beds: Beds, e: Stream, i: number): void {
    const { weight: w } = this.#asked;
    const size = e.range(0.12, 0.2) * (1 + 0.32 * w);
    const p = beds.spot(`herb ${i}`, 0.45, 0.08);
    const count = 60 + 34 * w;
    if (!this.#hasRoom(count) || !beds.take(p, size)) return;
    herbs(this.#canvas, p, { rand: e, size, count, row: R.leaf });
  }

  paint(): Form {
    this.#layGround();
    this.#paintStones();
    this.#seed();
    this.#plantFoot();
    const { front, mound } = this.#group;
    const wide = reachOf(this.#group.stones) * this.#fit;
    return {
      paints: [this.#canvas.paint],
      radius: Math.min(wide, this.#size.reach * 1.15) + 0.2,
      height: Math.max(this.#top, mound === undefined ? 0 : 2.4),
      sink: this.#size.sink,
      solids: this.#all.flatMap(postOf),
      ...(front === undefined ? {} : { front }),
    };
  }
}

/** How far a place lies from a stone. */
const off = ({ of }: Skin, p: Vec3): number => distance(of.at, p) - of.r;

/** Places along the foot of the stones, and which of them are taken. */
class Beds {
  readonly #feet: readonly Foot[];
  readonly #f: Stream;
  readonly #taken: Vec3[] = [];

  constructor(feet: readonly Foot[], f: Stream) {
    this.#feet = feet;
    this.#f = f;
  }

  /** Some place up to about `away` meters out, where the foot is at least so lush if any of it is. */
  spot(name: string, lush: number, away: number): Vec3 | undefined {
    if (this.#feet.length === 0) return undefined;
    const q = this.#f.fork(name);
    const good = this.#feet.filter((e) => e.lush >= lush);
    const { p, out } = q.pick(good.length > 0 ? good : this.#feet);
    const d = q.range(0.4, 1.3) * away;
    return [p[0] + out[0] * d, 0, p[2] + out[2] * d];
  }

  /** Takes a place unless something stands within `gap` meters of it. */
  take(p: Vec3 | undefined, gap: number): p is Vec3 {
    if (p === undefined) return false;
    if (this.#taken.some((q) => distance(p, q) < gap)) return false;
    this.#taken.push(p);
    return true;
  }
}

/** What a person walks into, for every stone that is no mere step. */
function postOf({ s, at }: Known): Post[] {
  const top = highest(s);
  if (top <= 0.35) return [];
  const points = facets(s).flatMap((f) => f.points);
  const span = (axis: 0 | 2): number =>
    Math.max(...points.map((p) => p[axis])) -
    Math.min(...points.map((p) => p[axis]));
  const low = Math.max(-0.3, Math.min(...points.map((p) => p[1])));
  return [
    {
      at: [at[0], low, at[2]],
      radius: Math.min(span(0), span(2)) * 0.45,
      height: top - low,
    },
  ];
}

/** Builds one group of stones. The parts it uses are kept in `parts`. */
export const rock = (asked: RockAsked, parts: Parts): Form =>
  new Rock(asked, parts).paint();
