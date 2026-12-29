// What a painter gives back. A picture is made of marks, in bags that decide how
// they take the light, of washes, which are surfaces laid in broken soft patches
// of a few mixed colors, and of shared parts.

import { type Vec3, drawsFrom, totalOf } from "@gaia/numbers";
import type { Mesh } from "../mesh.ts";
import { Marks, PER_MARK } from "./marks.ts";
import { Solids, streaks } from "./solids.ts";
import type { Turn } from "./turns.ts";

/** A mark painted in this ramp takes the ramp of the place its part is put. */
export const TINT = 255;
/** The most marks one part may hold. Something larger is several parts. */
export const MOST = 64;

/** What each bag of marks is for, in the order in which they are packed. */
export const BAGS = [
  // Soft washes over walls, roofs and the ground.
  "stains",
  // Light in the air.
  "beams",
  // Crowns of trees one can walk under.
  "canopy",
  // Blades, which take the value of the ground they stand on.
  "grass",
  // Marks on hard things: tiles, grain, stone.
  "solids",
  // Climbers, shrubs, moss.
  "leaves",
  // Petals.
  "bloom",
  // Woods seen from afar.
  "far",
] as const;
export type Bag = (typeof BAGS)[number];

/** Paints a part in a space of its own, about one meter wide round the origin. It knows only its key and variant, and draws from its own numbers. */
export type PaintsPart = (marks: Marks, draw: () => number) => void;

/** One use of a part. Everything that differs from one use to the next is here. */
export interface Place {
  readonly bag: Bag;
  readonly p: Vec3;
  /** A turn in space, or a yaw in radians. */
  readonly turn: Turn | number;
  /** Scales the places of its marks. */
  readonly size: number;
  /** Scales the marks themselves. Left out, the same as `size`. */
  readonly mark?: number;
  /** Added to every mark. */
  readonly tone?: number;
  /** The share of its marks that are there, 0 to 1. The same ones always go first. */
  readonly full?: number;
  /** The ramp of every mark painted in `TINT`. */
  readonly row?: number;
  /** A second ramp, and the share of marks that have turned to it. */
  readonly into?: number;
  readonly share?: number;
  /** A direction the whole part takes the sun by, and how far its marks keep their own, 0 to 1. */
  readonly light?: Vec3;
  readonly own?: number;
  /** How far it hangs, in meters at a meter from its middle. */
  readonly sag?: number;
  /** How thick the twig is that the part is, or sits on, in meters. */
  readonly stem?: number;
}

export interface Placed extends Place {
  readonly id: string;
  /** How many marks it shows. */
  readonly marks: number;
}

/** Rigid-body GPU motion applied to a moving sub-part in local space before stand placement. */
export type Motion =
  | {
      readonly kind: "spin";
      /** Local-space pivot point in meters. */
      readonly pivot: Vec3;
      /** Local-space unit rotation axis. */
      readonly axis: Vec3;
      /** Radians per second. */
      readonly speed: number;
      readonly phase?: number;
    }
  | {
      readonly kind: "bob";
      /** Local-space buoyancy pivot (typically waterline center). */
      readonly pivot: Vec3;
      /** Vertical heave amplitude in meters. */
      readonly amp: number;
      /** Gentle roll/pitch amplitude in radians (default 0.045). */
      readonly roll?: number;
      /** Radians per second (default 1.35). */
      readonly speed?: number;
      readonly phase?: number;
    }
  | {
      readonly kind: "sway";
      /** Local-space suspension pivot (top beam/hook). */
      readonly pivot: Vec3;
      /** Local-space unit hinge axis. */
      readonly axis: Vec3;
      /** Max swing angle in radians. */
      readonly amp: number;
      /** Radians per second (default 1.2). */
      readonly speed?: number;
      readonly phase?: number;
    };

/** Surfaces painted into a rigidly moving sub-part (waterwheel, windmill sails, boat hull, hanging lantern). */
export interface MovingPart {
  readonly motion: Motion;
  readonly wood: Solids;
  readonly built: Solids;
  readonly washes: Wash[];
}

export interface Wash {
  readonly mesh: Mesh;
  /** Its ramp, or that of each vertex. One of up to four ramps needs none. */
  readonly row?: number | readonly number[];
  /** Up to four ramps, laid by the shares of each vertex. */
  readonly rows?: readonly number[];
  readonly share?: ArrayLike<number>;
  /** A second ramp, and how much of it there is at each vertex. */
  readonly second?: { readonly row: number; readonly mix: ArrayLike<number> };
  /** How wide its patches are, in meters, and how rough. */
  readonly patch: number;
  readonly rough: number;
  /** A shift in value of the whole. */
  readonly shift?: number;
  /** Each vertex's own shift in value, and openness. */
  readonly tone?: ArrayLike<number>;
  readonly ao?: ArrayLike<number>;
  /** Whether it throws a shadow, which it does unless told otherwise. */
  readonly cast?: boolean;
  /** Its place among the washes that lie on each other. */
  readonly order?: number;
  /** Whether it is kept from being joined with others like it. */
  readonly apart?: boolean;
}

export function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The parts of a world: each small thing is painted once, in many variants, and then placed. */
export class Parts {
  readonly #marks = new Map<string, readonly number[]>();
  readonly #used = new Set<string>();

  /** Every part used so far, by its name, in the order of first use. */
  get all(): ReadonlyMap<string, readonly number[]> {
    return this.#marks;
  }

  /** The parts used since this was last asked, by name, in the order of first use. */
  justUsed(): (readonly [id: string, numbers: readonly number[]])[] {
    const used = [...this.#used];
    this.#used.clear();
    return used.map((id) => [id, this.#marks.get(id) ?? []]);
  }

  /** The number of marks in a part, which is painted if nobody has used it yet. */
  countOf(id: string, paintIt: PaintsPart): number {
    this.#used.add(id);
    const had = this.#marks.get(id);
    if (had !== undefined) return had.length / PER_MARK;
    const marks = new Marks();
    paintIt(marks, drawsFrom(hashOf(id) % 2147483));
    if (marks.count === 0 || marks.count > MOST) {
      throw new Error(
        `The part ${id} has ${marks.count} marks, and a part holds 1 to ${MOST}.`,
      );
    }
    this.#marks.set(id, marks.numbers);
    return marks.count;
  }
}

/** A mark's rank decides whether it is there in a use that is less than full. It does not depend on the use. */
export const rankOf = (i: number): number => (i * 0.6180339887 + 0.5) % 1;

export class Paint {
  readonly bags = Object.fromEntries(
    BAGS.map((name) => [name, new Marks()]),
  ) as Readonly<Record<Bag, Marks>>;
  /** What grew: trunks, limbs and stems. */
  readonly wood = new Solids();
  /** What was made: posts, planks and walls. */
  readonly built = new Solids();
  readonly washes: Wash[] = [];
  /** Sub-parts whose surfaces move rigidly on the GPU in local space. */
  readonly movingParts: MovingPart[] = [];
  #placed: Placed[] = [];
  readonly #parts: Parts;
  #placedMarks = 0;

  constructor(parts: Parts) {
    this.#parts = parts;
    this.built.grained(streaks(this.bags.solids, this.built.draw));
  }

  /** Creates a moving sub-part bucket whose wood, built solids and washes share `motion`. */
  moving(motion: Motion): MovingPart {
    // Moving timber is not grained into static billboard marks, which would stay fixed while the solid moves.
    const part: MovingPart = {
      motion,
      wood: new Solids(),
      built: new Solids(),
      washes: [],
    };
    this.movingParts.push(part);
    return part;
  }

  /** Places a part. */
  part(key: string, variant: number, paintIt: PaintsPart, at: Place): void {
    const id = `${key}|${variant}`;
    const count = this.#parts.countOf(id, paintIt);
    const { full = 1 } = at;
    let marks = 0;
    for (let i = 0; i < count; i++) if (rankOf(i) < full) marks++;
    this.#placed.push({ id, ...at, marks });
    this.#placedMarks += marks;
  }

  get placed(): readonly Placed[] {
    return this.#placed;
  }

  /** Puts these uses of parts in the place of all it had. */
  placeAgain(placed: readonly Placed[]): void {
    this.#placed = [...placed];
    this.#placedMarks = totalOf(placed.map(({ marks }) => marks));
  }

  /** Every mark it shows, those of its placed parts included. */
  get marks(): number {
    return BAGS.reduce(
      (sum, name) => sum + this.bags[name].count,
      this.#placedMarks,
    );
  }
}
