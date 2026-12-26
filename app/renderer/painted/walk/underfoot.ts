// The ground of an opened world as a walker meets it: the painted floor, water, rock,
// and all that was built or grew there.

import type { Land } from "@gaia/land";
import { ENDS } from "@gaia/plan";
import type { Stand } from "@gaia/pieces";
import type {
  LandRecord,
  ThingRecord,
  WorldRecord,
} from "../../../builder/records.ts";
import { Decks } from "./decks.ts";
import {
  AFLOAT,
  BODY,
  EYE,
  type Flat,
  type Free,
  type Ground,
  LOW,
  STEP,
  type Way,
} from "./ground.ts";
import { Rocks } from "./rocks.ts";
import { Solids } from "./solids.ts";
import { stonesIn } from "./stones.ts";

/** Meters beside the way ahead in which something counts as being on it. */
const BESIDE = 1.3;

/** So high and so deep that nothing passes over it or under it. */
const ALL_HEIGHTS = { feet: 1e4, step: -2e4 } as const;

/** Yards are told in the world's own meters. */
const AS_IT_IS: Stand = { at: [0, 0, 0], yaw: 0, scale: 1, lean: [0, 0] };

/** Gathers what stops a walker, and the bridges that carry them, while a world is loaded. */
export class Obstacles {
  readonly solids = new Solids();
  readonly rocks = new Rocks();
  #decks = new Decks([]);
  readonly #builds = new Map<string, ThingRecord["solids"]>();

  take(record: WorldRecord): void {
    if (record.type === "thing") this.#builds.set(record.build, record.solids);
    if (record.type === "yard") this.solids.add(record.solids, AS_IT_IS);
    if (record.type === "square") {
      this.rocks.lay(record.i, record.j, stonesIn(record.look));
    }
  }

  /** The same for a record that another world has as well. Its stones are taken from what stopped a walker there. */
  carry(record: WorldRecord, { rocks }: Obstacles): void {
    if (record.type === "square") this.rocks.carry(record.i, record.j, rocks);
    else this.take(record);
  }

  get decks(): Decks {
    return this.#decks;
  }

  /** Sets everything up where it stands, once all of it is known. */
  place({ things, decks }: Pick<LandRecord, "decks" | "things">): void {
    this.#decks = new Decks(decks);
    for (const { build, stand } of things) {
      this.solids.add(this.#builds.get(build) ?? [], stand);
    }
    this.#builds.clear();
  }
}

export class Underfoot implements Ground {
  readonly floor: (x: number, z: number) => number;
  #land: Land;
  #obstacles: Obstacles;

  constructor(
    land: Land,
    height: (x: number, z: number) => number,
    obstacles: Obstacles,
  ) {
    this.#land = land;
    this.#obstacles = obstacles;
    this.floor = (x, z): number => this.#deckAt(x, z) ?? height(x, z);
  }

  /** The land has become another. `floor` tells of that by itself. */
  turnTo(land: Land, obstacles: Obstacles): void {
    this.#land = land;
    this.#obstacles = obstacles;
  }

  /** What stops a walker here now. */
  get obstacles(): Obstacles {
    return this.#obstacles;
  }

  #deckAt(x: number, z: number): number | undefined {
    return this.#obstacles.decks.topAt(x, z);
  }

  water(x: number, z: number, floor: number): number | undefined {
    // Over the upper edge of a deck a falling brook would stand a little higher than its boards.
    if (this.#deckAt(x, z) !== undefined) return undefined;
    return this.#land.water(x, z, floor)?.level;
  }

  adrift(x: number, z: number): number {
    return this.#land.wild.adrift(x, z);
  }

  beyond(x: number, z: number): number {
    const { wild, past } = this.#land;
    return wild.behind(x, z, past(x, z)) - ENDS;
  }

  #built(x: number, z: number, feet: number): Flat & { readonly top: number } {
    return this.#obstacles.solids.clear(x, z, {
      feet,
      reach: BODY,
      step: STEP,
    });
  }

  clear(x: number, z: number, feet: number, eye: number): Free {
    const solid = this.#built(x, z, feet);
    // Rock is met at the height where a body is, which for a swimmer is not the bottom.
    const level = this.water(x, z, this.floor(x, z)) ?? -Infinity;
    const rock = this.#obstacles.rocks.clear(solid.x, solid.z, {
      feet: Math.max(feet, level + AFLOAT - EYE),
      eye,
    });
    const top = Math.max(solid.top, rock.top);
    const lift = Math.max(0, top - this.floor(rock.x, rock.z));
    return { x: rock.x, z: rock.z, lift };
  }

  wall(x: number, z: number, feet: number): Flat {
    // Only what nobody climbs over, and only where it also stands in a body's way, unlike the beam of a gate.
    const high = this.#built(x, z, feet + LOW - STEP);
    if (high.x === x && high.z === z) return high;
    const low = this.#built(x, z, feet);
    const [byLow, byHigh] = [low, high].map((at) =>
      Math.hypot(at.x - x, at.z - z),
    ) as [number, number];
    return byLow < byHigh ? low : high;
  }

  isWalled(
    { x, z, feet }: Flat & { readonly feet: number },
    { dx, dz }: Way,
    reach: number,
  ): boolean {
    const stance = { feet: feet + LOW - STEP, reach, step: STEP };
    const { bumps } = this.#obstacles.solids.met(x, z, stance);
    return bumps.some(({ x: px, z: pz, deep }) => {
      if (deep >= reach) return true;
      // The push away from a thing points from its nearest place to the body, and is as long as that place lies within reach.
      const far = (reach - deep) / (deep || 1);
      const ahead = -(px * dx + pz * dz) * far;
      return ahead > 0 && Math.abs(pz * dx - px * dz) * far < BESIDE;
    });
  }

  /** Whether nothing stands within `reach` meters of a place. Undefined while the rock there isn't worked out. Each question goes on with that for a moment. */
  isEmpty(x: number, z: number, reach: number): boolean | undefined {
    const { rocks, solids } = this.#obstacles;
    const isBare = rocks.isBare(x, z, reach);
    if (isBare !== true) return isBare;
    return solids.met(x, z, { ...ALL_HEIGHTS, reach }).bumps.length === 0;
  }

  /** Goes on for a moment with working out the rock round a walker, always ahead of them. */
  prepare(x: number, z: number): void {
    this.#obstacles.rocks.prepare(x, z);
  }

  /** Works out all rock round a place at once, for somebody who is set down there. */
  ready(x: number, z: number): void {
    this.#obstacles.rocks.ready(x, z);
  }
}
