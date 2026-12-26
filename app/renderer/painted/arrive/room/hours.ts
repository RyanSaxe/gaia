// The light of the hour in the painter's room. It is known before anything of the
// world is there, or a page that opens at night would begin with a flash.

import { lerp } from "@gaia/numbers";

export type Light = readonly [red: number, green: number, blue: number];

const NIGHT: Light = [0.53, 0.66, 0.87];
const DUSK: Light = [0.59, 0.69, 0.89];
const DAY: Light = [1, 1, 1];
/** What the light does to the colors of noon at every full hour, from midnight on: as on the land outside, but softer, since a room is never as dark. */
const HOURS: readonly Light[] = [
  NIGHT,
  NIGHT,
  NIGHT,
  NIGHT,
  NIGHT,
  DUSK,
  [0.8, 0.8, 0.93],
  [0.97, 0.92, 0.93],
  [1, 1, 0.99],
  [1, 1, 0.99],
  DAY,
  DAY,
  DAY,
  DAY,
  DAY,
  DAY,
  [1.01, 1, 0.98],
  [1.04, 0.98, 0.9],
  [1.04, 0.97, 0.85],
  [0.99, 0.88, 0.83],
  [0.77, 0.77, 0.91],
  DUSK,
  NIGHT,
  NIGHT,
];

/** `hour` goes from 0 to 24, with its parts. */
export function lightAt(hour: number): Light {
  const full = Math.floor(hour);
  const from = HOURS[full % 24] as Light;
  const to = HOURS[(full + 1) % 24] as Light;
  const at = (k: 0 | 1 | 2): number => lerp(from[k], to[k], hour - full);
  return [at(0), at(1), at(2)];
}
