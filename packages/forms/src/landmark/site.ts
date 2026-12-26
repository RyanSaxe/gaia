// What every landmark is given to stand with: its paints, its stone and its roof,
// and how well it was kept.

import { type Stream, along, lerp } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import type { Age, Block, Lamp, Post, Weight } from "../form.ts";
import type { Land } from "../home/ground.ts";
import { Joiner } from "../home/joiner.ts";
import { frameAt } from "../home/space.ts";
import { R } from "../paint/light.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import type { Planter } from "../shrub/sow.ts";
import { Cover } from "./cover.ts";
import type { Field, Sheet } from "./sheet.ts";

/** A ramp, and how much lighter or darker it is than the wall. */
type Turned = readonly [row: number, tone: number];

/** The wall carries the stone: gold, blue-gray, near white or red-brown. Its trim keeps within a step of it. */
interface Hue {
  readonly main: number;
  readonly alt: number;
  readonly trim: number;
  readonly step: number;
  readonly plaster: number;
  readonly tone: number;
  /** What lichen and iron turn some stones of an old wall to. */
  readonly gray: Turned;
  readonly red: Turned;
}

const HUES = {
  honey: {
    main: R.ochre,
    alt: R.ochre,
    trim: R.ochre,
    step: 0.06,
    plaster: R.cream,
    tone: 0.015,
    gray: [R.bone, -0.1],
    red: [R.rosy, -0.15],
  },
  silver: {
    main: R.lead,
    alt: R.lead,
    trim: R.bone,
    step: -0.06,
    plaster: R.bone,
    tone: 0.08,
    gray: [R.bone, -0.08],
    red: [R.rosy, -0.2],
  },
  chalk: {
    main: R.white,
    alt: R.white,
    trim: R.white,
    step: 0.05,
    plaster: R.white,
    tone: -0.02,
    gray: [R.lead, 0.1],
    red: [R.ochre, 0.02],
  },
  rose: {
    main: R.rosy,
    alt: R.clay,
    trim: R.rosy,
    step: 0.06,
    plaster: R.cream,
    tone: -0.13,
    gray: [R.bone, -0.12],
    red: [R.ochre, 0],
  },
} as const satisfies Readonly<Record<string, Hue>>;

type Stone = keyof typeof HUES;
export type Roof = "slate" | "tile" | "thatch";

export interface SiteAsked {
  readonly stone: Stone;
  readonly roof: Roof;
  /** Whether it reaches up, light on its feet, or sits deep and broad. */
  readonly build: "slender" | "stout";
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
  /** The land it stands on, if that isn't level. */
  readonly land?: Land;
}

/** From a ruin at 0 to a place that thrives at 4. */
type Kept = 0 | 1 | 2 | 3 | 4;

export class Site {
  readonly paint: Paint;
  /** What grows at the foot of the walls, apart from the ivy, so that it is thinned only after the ivy and the crowns. */
  readonly verge: Paint;
  /** That verge, and the beds and whole trees that come with paint of their own. */
  readonly more: Paint[];
  readonly parts: Parts;
  readonly cover: Cover;
  /** What sows the ferns of its verge. */
  readonly ferns: Planter;
  readonly rank: Weight;
  readonly care: Kept;
  readonly decay: number;
  readonly wild: number;
  readonly isSlender: boolean;
  readonly hue: Hue;
  readonly roof: Roof;
  /** The ramp of its roses and pennants. */
  readonly rose: number;
  readonly solids: (Post | Block)[] = [];
  readonly lamps: Lamp[] = [];
  readonly #rand: Stream;
  readonly #land: Land | undefined;
  /** How many windows may still have a lamp in them by day. At dusk every pane of glass lights up by itself. */
  #warm: number;

  constructor(asked: SiteAsked, parts: Parts) {
    const { rand, weight, age, build, stone, roof, land } = asked;
    const care = (4 - age) as Kept;
    this.paint = new Paint(parts);
    this.verge = new Paint(parts);
    this.more = [this.verge];
    this.parts = parts;
    this.#rand = rand;
    this.#land = land;
    this.rank = weight;
    this.care = care;
    this.decay = at5([1, 0.76, 0.48, 0.08, 0], care);
    this.wild = at5([1, 0.85, 0.6, 0.24, 0.3], care);
    this.isSlender = build === "slender";
    this.hue = HUES[stone];
    this.roof = roof;
    const roses = [R.rose, R.coral, R.daisy, R.coral] as const;
    const nth = Math.floor(rand.fork("rose").next() * 4);
    this.rose = roses[nth] as number;
    this.#warm = at5([1, 1, 2, 3, 3], weight);
    this.cover = new Cover(rand.fork("parts").next(), parts);
    this.ferns = this.cover.planter(this.verge);
  }

  /** Whether nobody has lived there for a long time, so that it fails or lies in ruins. */
  get isDerelict(): boolean {
    return this.care < 2;
  }
  get isRuined(): boolean {
    return this.care === 0;
  }
  get isFailing(): boolean {
    return this.care === 1;
  }
  get isTended(): boolean {
    return this.care >= 3;
  }
  get isThriving(): boolean {
    return this.care === 4;
  }

  /** Draws of its own for one detail. */
  draws(name: string): Draw {
    const own = this.#rand.fork(name);
    return () => own.next();
  }

  /** The draws that choose how it is planned. */
  design(): Draw {
    const draw = this.draws("design");
    // The first number of a short seed lies close to its neighbors'.
    draw();
    return draw;
  }

  /** Whether its stone is the cool gray one. */
  get isCool(): boolean {
    return this.hue.main === R.lead;
  }

  /** Takes one of the lamps that burn by day, if there is one left. */
  takeLamp(): boolean {
    const had = this.#warm;
    this.#warm--;
    return had > 0;
  }

  /** How high the ground lies at a place. Beds and fallen stones that are not on something built stand on it. */
  ground(x: number, z: number): number {
    return this.#land?.height(x, z) ?? 0;
  }

  joiner(frame = frameAt(0, 0, 0, 0)): Joiner {
    return new Joiner(this.paint.built, frame);
  }

  /** The same for what is laid as if it had grown, without any grain. */
  carver(frame = frameAt(0, 0, 0, 0)): Joiner {
    return new Joiner(this.paint.wood, frame);
  }

  /** Something round that nobody can walk through. */
  post(x: number, z: number, radius: number, height: number): void {
    this.solids.push({ at: [x, 0, z], radius, height });
  }

  /** A ruin can be walked into: its wall stops you, and its doorway and breaches let you through. Something stands in its `heart`. */
  ring(wall: Sheet, field: Field, height: number, heart: number): void {
    const n = Math.ceil(wall.long(1) / 0.7);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      if (Math.min(field(t, 0.6), field(t, 1.5)) < 0.15) continue;
      const p = along(wall.at(t, 1.2), wall.normal(t, 1.2), -0.3);
      this.post(p[0], p[2], 0.42, height);
    }
    this.post(0, 0, heart, 6);
  }
}

/** A number in a range, by one draw. */
export const range = (draw: Draw, a: number, b: number): number =>
  lerp(a, b, draw());
/** A seed for what is painted next, by one draw. */
export const seedOf = (draw: Draw): number => 1 + Math.floor(draw() * 9000);

/** One value for each weight, or for each state of care from a ruin up. */
export const at5 = (
  of: readonly [number, number, number, number, number],
  i: Kept | Weight,
): number => of[i];
