// Where everything that stands in a world lies in its map.

import type { Plan } from "@gaia/plan";
import type { Destination } from "../piece.ts";
import { type Eye, type HeightAt, groundUnder, projection } from "./eye.ts";
import { widthOf } from "../letterer.ts";
import type { Glowing } from "./glow.ts";
import type { WrittenName } from "./names.ts";

/** Meters that a building takes upward and to each side for a pointer, a little more than it really does. */
const BUILDINGS: Readonly<
  Record<string, { readonly tall: number; readonly wide: number }>
> = {
  home: { tall: 12, wide: 9 },
  landmark: { tall: 28, wide: 12 },
};
const OTHER = { tall: 3, wide: 2 } as const;
/** How far the light of a building and of anything else reaches, in meters. */
const LIT = { built: 9, other: 4 } as const;

/** A thing in the map, with the room it takes there from 0 to 1. */
export interface MapPlace extends Glowing {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Everything that stands before the eye, the nearest first. */
export function placesIn(
  placed: readonly Pick<
    Plan["placed"][number],
    "kind" | "x" | "z" | "scale" | "region" | "entity"
  >[],
  height: HeightAt,
  eye: Eye,
  form: number,
): MapPlace[] {
  const see = projection(eye, form);
  return placed
    .map(({ kind, x, z, scale, region, entity }) => {
      const isBuilt = kind in BUILDINGS;
      const { tall, wide } = BUILDINGS[kind] ?? OTHER;
      const ground = height(x, z);
      const { u, v, deep, meter } = see(x, ground, z);
      const top = see(x, ground + tall * scale, z).v;
      const aside = (wide * scale * meter) / form;
      const place: MapPlace = {
        id: entity.id,
        region,
        isBuilt,
        x: u,
        y: v - (v - top) * 0.4,
        radius: LIT[isBuilt ? "built" : "other"] * scale * meter,
        left: u - aside,
        right: u + aside,
        top,
        bottom: v + 0.25 * (v - top),
      };
      return { place, deep };
    })
    .filter(({ deep }) => deep > 1)
    .toSorted((a, b) => a.deep - b.deep)
    .map(({ place }) => place);
}

/** Whether a spot lies on a name that is written in the map, or close enough for a pointer. */
function isOn(
  { text, x, y, size, seed }: WrittenName,
  [u, v]: readonly [number, number],
  form: number,
): boolean {
  if (v < y - 1.5 * size || v > y + 0.6 * size) return false;
  const half = widthOf(text, size, seed) / 2 + size * 0.3;
  return Math.abs(u - x) * form <= half;
}

export interface Under {
  /** The building there, or the landmark whose name stands there. */
  readonly place?: MapPlace;
  /** Where a click leads. */
  readonly to: Destination;
}

/** What is under a spot of the map: a building, the name of a village, the open ground, or nothing in the sky. */
export function under(
  places: readonly MapPlace[],
  [u, v]: readonly [number, number],
  {
    height,
    eye,
    form,
    names,
  }: {
    readonly height: HeightAt;
    readonly eye: Eye;
    readonly form: number;
    readonly names: readonly WrittenName[];
  },
): Under | undefined {
  const off = ({ x, y, radius }: MapPlace): number =>
    Math.hypot((u - x) * form, v - y) / radius;
  const [building] = places
    .filter(
      ({ isBuilt, left, right, top, bottom }) =>
        isBuilt && u >= left && u <= right && v >= top && v <= bottom,
    )
    .toSorted((a, b) => off(a) - off(b));
  const name = names.find((one) => isOn(one, [u, v], form));
  const place = building ?? places.find(({ id }) => id === name?.id);
  if (place !== undefined) return { place, to: { id: place.id } };
  const ground = groundUnder(eye, form, [u, v], height);
  return ground && { to: { x: ground.x, z: ground.z } };
}
