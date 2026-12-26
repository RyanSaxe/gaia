// What a walker asks of the world, and what a place there is like for a body.

import { lerp, smooth } from "@gaia/numbers";

/** Each of these is asked several times a picture, so none may work out anything large. */
export interface Ground {
  /** Height of the drawn ground. */
  floor(x: number, z: number): number;
  /** The level of the water that stands over a floor of that height, or undefined where it is dry. */
  water(x: number, z: number, floor: number): number | undefined;
  /** How far adrift a swimmer is, in meters. The current begins at 42 and carries them down this slope, back to where they came from. */
  adrift(x: number, z: number): number;
  /** Meters past the end of the land, over which nobody gets on foot. Below zero on this side of it. */
  beyond(x: number, z: number): number;
  /** The nearest free place for a body that reaches from its feet to its eye, which is far above them in a fall, and how high the low things under it stand. */
  clear(x: number, z: number, feet: number, eye: number): Free;
  /** The same for built things and boulders alone, and only for those too high to be climbed over. */
  wall(x: number, z: number, feet: number): Flat;
  /** Whether any of them is within `reach` meters in the direction (dx, dz) or beside it. One question instead of many, for open land. */
  isWalled(
    at: Flat & { readonly feet: number },
    way: Way,
    reach: number,
  ): boolean;
}

export interface Flat {
  readonly x: number;
  readonly z: number;
}
export interface Free extends Flat {
  readonly lift: number;
}
/** A direction along the ground, one meter long. */
export interface Way {
  readonly dx: number;
  readonly dz: number;
}

/** From the feet to the eye. */
export const EYE = 1.7;
/** Half a body's width, and the highest thing it steps over, in meters. */
export const BODY = 0.35;
export const STEP = 0.55;
/** What ends below the chest is climbed over. */
export const LOW = 1.4;
/** How far the eye of a swimmer who rests is over the water. */
export const AFLOAT = 0.2;

/** Ground this steep, as meters up for each along, begins to give way and holds nobody. Turf that people walk on lies at 0.72 at most, so only a rock face and the hillside at the land's end do. */
export const STEEP = [0.8, 1] as const;

/** Where the eye rests over a place: at a person's height, or just over the water for somebody who has let go of the ground, and wherever they could not stand. */
export function eyeOver(
  floor: number,
  water: number | undefined,
  floats = 0,
): number {
  const standing = floor + EYE;
  if (water === undefined) return standing;
  const swimming = Math.min(standing, water + AFLOAT);
  return Math.max(lerp(standing, swimming, floats), water + AFLOAT);
}

/** Ground that gives way: how far, 0 to 1, and which way is down. */
export interface Slope extends Way {
  readonly hold: number;
}
export const LEVEL_GROUND: Slope = { hold: 0, dx: 0, dz: 0 };

/** How steep the ground is. A bank no taller than a person is climbed whatever its slope, so both a short and a long stretch must be steep, and a bed under water counts for nothing. */
export function slopeAt(ground: Ground, x: number, z: number): Slope {
  const across = (
    e: number,
    height: (px: number, pz: number) => number,
  ): readonly [number, number] => [
    (height(x + e, z) - height(x - e, z)) / (2 * e),
    (height(x, z + e) - height(x, z - e)) / (2 * e),
  ];
  const near = Math.hypot(...across(0.75, (px, pz) => ground.floor(px, pz)));
  if (near < STEEP[0]) return LEVEL_GROUND;
  const [a, b] = across(1.6, (px, pz) => {
    const floor = ground.floor(px, pz);
    return ground.water(px, pz, floor) ?? floor;
  });
  const far = Math.hypot(a, b) || 1;
  const hold = smooth(STEEP[0], STEEP[1], Math.min(near, far));
  return { hold, dx: -a / far, dz: -b / far };
}

/** Whether the ground at a place holds nobody. */
export const isSteep = (ground: Ground, x: number, z: number): boolean =>
  slopeAt(ground, x, z).hold > 0;

/** Whether a body has room at a place, with its feet `reach` over the ground there, and stands on nothing higher than that. */
export function hasRoom(
  ground: Ground,
  x: number,
  z: number,
  reach = 0,
): boolean {
  const feet = ground.floor(x, z) + reach;
  const at = ground.clear(x, z, feet, feet + EYE);
  return Math.hypot(at.x - x, at.z - z) < 0.04 && at.lift <= reach + STEP;
}
