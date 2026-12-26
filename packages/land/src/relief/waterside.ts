// Where things stand and float at the water's edge: reeds in the quiet shallows,
// rafts of lily pads, and stones half under. Each gathers in a few places and leaves
// long stretches of shore open, because open water is the thing to look at. They are
// found once, and kept as numbers for all threads.

import { R } from "@gaia/forms";
import { drawsFrom, fbm, lerp, oneOf, smooth } from "@gaia/numbers";
import {
  type Box,
  type Files,
  type Point,
  type Reach,
  filed,
} from "@gaia/plan";
import { wholeness } from "../care.ts";
import { brinksOn } from "./falls.ts";
import { CHUNK } from "./laid.ts";
import type { Land } from "./land.ts";
import type { Draw } from "./stones.ts";

/** What a thing is, by its place in this list. */
const THINGS = [
  "reeds",
  "pads",
  "duckweed",
  /** One stone, and one of two that lie together. */
  "stone",
  "stones",
  /** The rock of a fall, and a pace of a brook's edge. */
  "step",
  "bank",
  /** A rock of the coast. */
  "rock",
] as const;
export type Kind = (typeof THINGS)[number];

/** Numbers a thing is kept in: its place, its kind, its seed and three of its own. */
const THING = 7;

/** One thing at the water's edge. */
export interface Thing {
  readonly x: number;
  readonly z: number;
  readonly kind: Kind;
  readonly seed: number;
  /** For what stands in still water its level, its width and the ramp of its flowers. For a stone the height of its foot and its size. For a brook's edge the brook, the point on it and the side. */
  readonly own: readonly [number, number, number];
}

export interface Waterside {
  readonly numbers: Float64Array;
  readonly files: Files;
}

/** Gathers things one after another. */
class Gathering {
  readonly numbers: number[] = [];

  add(kind: Kind, [x, z]: Point, seed: number, own: Thing["own"]): void {
    this.numbers.push(x, z, THINGS.indexOf(kind), seed, ...own);
  }
}

/** A seed for a thing of its own, so it is the same in whatever order things are painted. */
const seedBy = (draw: Draw): number => Math.trunc(draw() * 1e9);

type Region = Land["plan"]["regions"][number];

/** From where in their field reeds stand. Marshes are thick with them. */
function reedsFrom(
  { chosen }: Region,
  isLake: boolean,
  wildness: number,
  foul: number,
): number {
  const isMarsh = chosen.water === "marsh" || chosen.ground === "sedge";
  const usual = isLake ? 0.53 : 0.49;
  return (isMarsh ? 0.36 : usual) - 0.13 * wildness * (1 - foul) + 0.08 * foul;
}

/** Everything at the edge of a lake or pond. Lakes have long bare shores. */
function aroundStill(land: Land, index: number, into: Gathering): void {
  const water = land.stills[index] as Land["stills"][number];
  const { seed, regions } = land.plan;
  const region = regions[water.region] as Region;

  const isLake = index === 0;
  // Nobody clears a neglected pond: reeds close in on it, pads spread and duckweed lies in the still corners.
  const whole = wholeness(region.quality);
  const wildness = isLake ? 0 : smooth(0.7, 0.2, whole);
  // Where the land has failed the water goes foul: few reeds are left, and nothing flowers on it.
  const foul = smooth(0.17, 0, whole);
  const share = reedsFrom(region, isLake, wildness, foul);
  // Mostly white, and in some waters rose.
  const bloom = drawsFrom(seed + index)() < 0.65 ? R.daisy : R.rose;
  const { shore, level } = water;
  for (let i = 0; i < shore.length; i++) {
    const from = shore[i] as Point;
    if (land.worn(...from) > 0.1) continue;
    const draw = drawsFrom(Math.trunc(seed + 7919 * index + 104729 * i));
    alongShore(
      {
        from,
        to: shore[(i + 1) % shore.length] as Point,
        middle: water.at,
        level,
        bloom,
        share,
        wildness,
        foul,
        fieldAt: (x, z) => fbm(x / 13 + index * 7.7, z / 13, 2),
        brookAt: land.brook,
      },
      draw,
      into,
    );
  }
}

/** One straight piece of a shore, and how things gather on it. */
interface Shoreline {
  readonly from: Point;
  readonly to: Point;
  readonly middle: Point;
  readonly level: number;
  readonly bloom: number;
  /** From where in the field reeds stand. */
  readonly share: number;
  readonly wildness: number;
  readonly foul: number;
  readonly fieldAt: (x: number, z: number) => number;
  /** Meters to the nearest brook. */
  readonly brookAt: (x: number, z: number) => number;
}

/** Meters between what stands or floats in still water and the mouth of a brook, so that the way out stays open. */
const CLEAR = 1;

function alongShore(
  {
    from: [x, z],
    to: [nx, nz],
    middle: [cx, cz],
    level,
    bloom,
    share,
    wildness,
    foul,
    fieldAt,
    brookAt,
  }: Shoreline,
  draw: Draw,
  into: Gathering,
): void {
  const long = Math.hypot(nx - x, nz - z);
  const l = Math.hypot(cx - x, cz - z) || 1;
  /** Puts a thing `d` meters into the water, a share `t` of the way along the shore. */
  const put = (kind: Kind, wide: number, d: number, t: number): void => {
    const at: Point = [
      x + ((cx - x) / l) * d + (nx - x) * t,
      z + ((cz - z) / l) * d + (nz - z) * t,
    ];
    const seed = seedBy(draw);
    if (brookAt(...at) < wide + CLEAR) return;
    into.add(kind, at, seed, [level, wide, bloom]);
  };
  const k = fieldAt(x, z);
  const thick = smooth(share, share + 0.1, k);
  for (let s = 0; s < long; s += 0.8) {
    if (draw() >= thick * 0.8) continue;
    const wide = 0.45 + 0.6 * thick * draw();
    put("reeds", wide, 0.35 + 1.1 * draw(), s / long);
  }
  const floating = smooth(share - 0.02, share + 0.08, fieldAt(x + 40, z));
  if (draw() < floating * 0.42 * (1 - foul)) {
    const wide = 0.8 + 1.5 * draw();
    put("pads", wide, 2.2 + 3.5 * draw() * draw(), 0);
  }
  if (draw() < 0.5 * wildness * smooth(0.4, 0.55, fieldAt(x + 80, z))) {
    const wide = 0.9 + 1.4 * draw();
    put("duckweed", wide, 1.2 + 2.5 * draw(), 0);
  }
  if (k < share - 0.06 && draw() < 0.16) {
    const size = 0.16 + 0.3 * draw() * draw();
    put("stones", size, 0.6 * draw(), 0);
  }
}

/** Stones in and beside a brook, more of them where it runs quick, and its edges. */
class AlongBrook {
  readonly #land: Land;
  readonly #id: number;
  readonly #draw: Draw;
  readonly #into: Gathering;

  constructor(land: Land, id: number, into: Gathering) {
    this.#land = land;
    this.#id = id;
    this.#into = into;
    this.#draw = drawsFrom(land.plan.seed + id * 131 + 9);
  }

  #stone(at: Point, size: number, floor: number): void {
    this.#into.add("stone", at, seedBy(this.#draw), [floor, size, 0]);
  }

  /** Great stones hold each fall between them, and lesser ones have rolled to its foot. */
  falls(): void {
    const draw = this.#draw;
    const brook = this.#land.brooks[this.#id] as readonly Reach[];
    for (const f of brinksOn(brook)) {
      if (this.#land.shore(f.x, f.z) < 0) continue;
      this.#into.add("step", [f.x, f.z], seedBy(draw), [this.#id, f.i, 0]);
      const [sin, cos] = [Math.sin(f.turn), Math.cos(f.turn)];
      const foot = f.top - f.drop;
      /** Sets one `u` meters across the brook and `v` meters below the fall. */
      const set = (u: number, v: number, size: number, up: number): void =>
        this.#stone(
          [f.x + cos * u + sin * v, f.z - sin * u + cos * v],
          size,
          foot - up,
        );
      // Below it stones lie along both banks and half in the pool, a great one now and then with lesser ones about it.
      for (const e of [-1, 1]) {
        const big = Math.min(0.8, 0.26 + 0.3 * f.drop) * (0.8 + 0.5 * draw());
        set(
          e * (f.half + big * (0.75 + 0.3 * draw())),
          1.25 + 0.5 * draw(),
          big,
          0.12,
        );
        set(
          e * (f.half + big * (0.2 + 0.4 * draw())),
          1.7 + big + 0.4 * draw(),
          big * (0.4 + 0.3 * draw()),
          0.1,
        );
        if (draw() >= 0.6) continue;
        set(
          e * (f.half + big + 0.5 + 0.5 * draw()),
          2.1 + 0.9 * draw(),
          big * (0.35 + 0.3 * draw()),
          0.05,
        );
      }
      // Lesser stones have rolled into the pool.
      for (let k = 0; k < 3; k++) {
        const side = draw() < 0.5 ? -1 : 1;
        const u = side * f.half * lerp(0.5, 1.15, draw());
        const v = 1.1 + 1.6 * draw();
        set(u, v, 0.12 + 0.16 * draw(), 0.1);
      }
    }
  }

  edges(): void {
    const brook = this.#land.brooks[this.#id] as readonly Reach[];
    for (let i = 3; i < brook.length - 3; i++) {
      for (const e of [-1, 1] as const) {
        const seed = seedBy(this.#draw);
        const { p, out } = paceAt(brook, i, e);
        if (p.rush > 0.6 || this.#land.shore(p.x, p.z) < 0.5) continue;
        const at: Point = [p.x + out[0] * p.half, p.z + out[1] * p.half];
        this.#into.add("bank", at, seed, [this.#id, i, e]);
      }
    }
  }

  stones(): void {
    const draw = this.#draw;
    const brook = this.#land.brooks[this.#id] as readonly Reach[];
    for (let i = 5; i < brook.length - 5; i++) {
      const { p, out } = paceAt(brook, i, 1);
      if (draw() > 0.05 + 0.4 * smooth(0.1, 0.7, p.rush)) continue;
      const across =
        draw() < 0.75
          ? oneOf([-1, 1], draw) * lerp(0.75, 1.25, draw())
          : lerp(-0.6, 0.6, draw());
      const u = across * p.half;
      const size = (0.12 + 0.2 * draw()) * (draw() < 0.2 ? 1.8 : 1);
      this.#stone(
        [p.x + out[0] * u, p.z + out[1] * u],
        size,
        p.level - size * 0.2,
      );
    }
  }
}

/** One pace of a brook's edge. */
export interface Pace {
  readonly p: Reach;
  /** The ways from the water to the bank and along it. */
  readonly out: Point;
  readonly along: Point;
}

/** The edge of a brook at its point `i`, on one side of it. */
export function paceAt(brook: readonly Reach[], i: number, side: number): Pace {
  const p = brook[i] as Reach;
  const a = brook[i - 1] as Reach;
  const l = Math.hypot(p.x - a.x, p.z - a.z) || 1;
  return {
    p,
    out: [(-(p.z - a.z) / l) * side, ((p.x - a.x) / l) * side],
    along: [(p.x - a.x) / l, (p.z - a.z) / l],
  };
}

/** Rocks along the coast: they stand in the shallows and lie on the sand in a few families, a great one with lesser ones about it. */
function alongCoast(
  { plan: { size, seed }, wild }: Land,
  into: Gathering,
): void {
  if (wild.seaward === undefined) return;
  const reach = size * 0.75;
  for (let t = -reach; t < reach; t += 7) {
    const draw = drawsFrom(Math.trunc(seed + 31 * Math.round(t)));
    if (draw() > smooth(0.46, 0.62, fbm(t / 34 + 5, 2.5, 2))) continue;
    const at = wild.shoreAt(t + 5 * draw());
    const ahead = wild.shoreAt(t + 8);
    const [dx, dz] = [ahead[0] - at[0], ahead[1] - at[1]];
    const l = Math.hypot(dx, dz) || 1;
    const along: Point = [dx / l, dz / l];
    const away = 9 * draw() ** 1.4 - 2.5;
    const many = 3 + Math.trunc(draw() * 4);
    const e = wild.toSea(at[0] - along[1], at[1] + along[0]) < 0 ? 1 : -1;
    for (let q = 0; q < many; q++) {
      const isFirst = q === 0;
      const big = isFirst ? 0.7 + 1.1 * draw() : 0.22 + 0.5 * draw() * draw();
      const u = isFirst ? 0 : (draw() - 0.5) * 5;
      const v = away + (isFirst ? 0 : (draw() - 0.5) * 4);
      const place: Point = [
        at[0] + along[0] * u - along[1] * v * e,
        at[1] + along[1] * u + along[0] * v * e,
      ];
      into.add("rock", place, seedBy(draw), [0, big, 0]);
    }
  }
}

/** Finds all that stands at the edges of a land's water. */
export function watersideOf(land: Land): Waterside {
  const all = new Gathering();
  for (const i of land.stills.keys()) aroundStill(land, i, all);
  for (const id of land.brooks.keys()) {
    const brook = new AlongBrook(land, id, all);
    brook.falls();
    brook.edges();
    brook.stones();
  }
  alongCoast(land, all);
  const numbers = Float64Array.from(all.numbers);
  const boxes = Array.from({ length: numbers.length / THING }, (_, i): Box => {
    const x = numbers[i * THING] as number;
    const z = numbers[i * THING + 1] as number;
    return [x, z, x, z];
  });
  return { numbers, files: filed(CHUNK, boxes) };
}

/** The things of one drawer, in the order in which they were found. */
export const waterThingAt = ({ numbers }: Waterside, i: number): Float64Array =>
  numbers.subarray(i * THING, (i + 1) * THING);

export function thingsIn(
  { numbers, files }: Waterside,
  drawer: number,
): Thing[] {
  const { starts, things } = files;
  const own = things.subarray(starts[drawer], starts[drawer + 1]);
  return Array.from(own, (i) => {
    const [x, z, kind, seed, ...rest] = waterThingAt(
      { numbers, files },
      i,
    ) as unknown as [number, number, number, number, number, number, number];
    return { x, z, kind: THINGS[kind] as Kind, seed, own: rest };
  });
}
