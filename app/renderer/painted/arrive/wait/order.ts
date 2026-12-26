// The order in which he paints a map: one village after the other, evenly over the time
// that the world takes. Somebody waits for their project and not for meadows. The plan
// knows all of it from the start, and only the houses that he paints as they really
// look have to be built first.

import { clamp, fbm } from "@gaia/numbers";
import type { MapThing } from "../../easel/first/map.ts";

/** After such a share of the time the first village is there, the last one a little before the end. The first moments are for the land. */
const FIRST = 0.025;
const LAST = 0.96;
/** Within a village he goes on in patches of so many shares of the picture: the land of each first, and then what stands there. */
const PATCH = 0.12;
const LAND = { from: 0.05, to: 0.4 } as const;
const THINGS = { from: 0.25, to: 0.95 } as const;
/** From above a stretch that leads away from the eye looks about so many times shorter. */
const FLAT = 2;

/** A village by the ID of its folder, its place, and when the builder is through with it. */
export interface Village {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly when: number;
}
/** The share of the work after which he paints something at a place. */
export interface Order {
  readonly land: (x: number, y: number) => number;
  readonly thing: (x: number, y: number) => number;
}

const pathOf = (id: string): string => id.slice(id.indexOf(":") + 1);
/** The village that some code belongs to: that of the innermost folder. */
function homeOf(id: string, villages: readonly Village[]): Village | undefined {
  const path = pathOf(id);
  return villages
    .filter((village) => `${path}/`.startsWith(`${pathOf(village.id)}/`))
    .toSorted((a, b) => b.id.length - a.id.length)[0];
}
/** A village begins the picture if it has so many houses. A single one would say little. */
const SEVERAL = 3;
/** Where the villages lie, in the order in which he paints them: that of the builder, but the first one has some houses. */
function placesOf(
  villages: readonly Village[],
  things: readonly MapThing[],
): (readonly [x: number, y: number])[] {
  const houses = things
    .filter(({ is }) => is !== "tree")
    .map((house) => ({ house, home: homeOf(house.id, villages) }));
  const inTurn = villages
    .toSorted((a, b) => a.when - b.when)
    .map((village) => ({
      village,
      own: houses.filter(({ home }) => home === village),
    }));
  const first = inTurn.find(({ own }) => own.length >= SEVERAL);
  const rest = inTurn.filter((one) => one !== first);
  return [...(first ? [first] : []), ...rest].map(({ village, own }) => {
    if (own.length === 0) return [village.x, village.y];
    const mean = (of: "x" | "y"): number =>
      own.reduce((sum, { house }) => sum + house[of], 0) / own.length;
    return [mean("x"), mean("y")];
  });
}

/** `form` is the width of the picture by its height. */
export function orderOf(
  villages: readonly Village[],
  things: readonly MapThing[],
  form: number,
): Order {
  const places = placesOf(villages, things);
  /** The share of the time after which so many villages are there. */
  const endOf = (count: number): number => {
    if (count <= 0) return 0;
    if (places.length < 2) return LAST;
    return FIRST + ((LAST - FIRST) * (count - 1)) / (places.length - 1);
  };
  const nearest = (x: number, y: number): number => {
    let own = 0;
    let least = Infinity;
    places.forEach(([u, v], i) => {
      const off = Math.hypot(x - u, ((y - v) * FLAT) / form);
      if (off >= least) return;
      least = off;
      own = i;
    });
    return own;
  };
  const at = (
    x: number,
    y: number,
    { from, to }: typeof LAND | typeof THINGS,
  ): number => {
    const own = nearest(x, y);
    const [begins, ends] = [endOf(own), endOf(own + 1)];
    // The values of this noise gather between 0.25 and 0.75.
    const late = clamp(2 * fbm(x / PATCH, y / form / PATCH, 2) - 0.5);
    return begins + (ends - begins) * (from + (to - from) * late);
  };
  return {
    land: (x, y) => at(x, y, LAND),
    thing: (x, y) => at(x, y, THINGS),
  };
}
