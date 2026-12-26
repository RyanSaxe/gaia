// The view that somebody had last of a world. It is kept with the project, so that the
// painter can paint it the next time while the world still loads. Nobody knows at what
// hour that will be. So it is kept in each settled light of a day, and what lies between
// two of them is mixed.

import { lerp } from "@gaia/numbers";
import { TIMES } from "@gaia/palettes";
import type { Seen } from "../seen.ts";

/** What of the land one sees through: the upright angle, and the width by the height. */
export interface Frame {
  readonly upright: number;
  readonly form: number;
}
/** Where somebody stands and looks. */
export interface Standpoint {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
}
export interface LastView {
  readonly from: Standpoint;
  readonly frame: Frame;
  /** What was seen at each of the `HOURS`, all from the same place. */
  readonly looks: readonly Seen[];
}

/** The night has one light from its first stop to its last. */
const STOPS = TIMES.slice(1, -1).map(([clock]) => clock);
/** The hours at which a view is kept. */
export const HOURS: readonly number[] = STOPS.slice(0, -1);

/** The two looks that an hour lies between. */
function mixAt(clock: number): { from: number; to: number; share: number } {
  const next = STOPS.findIndex((stop) => stop > clock);
  if (next <= 0) return { from: 0, to: 0, share: 0 };
  const [began, ends] = STOPS.slice(next - 1, next + 1) as [number, number];
  const share = (clock - began) / (ends - began);
  return { from: next - 1, to: next % HOURS.length, share };
}

/** A picture may show so much more than was kept, each way. What is past its edge looks like the edge. */
const MORE = 1.2;

/** The spot of a side that a spot of another picture lies on, which shows `share` of it. */
function spotOn(
  side: number,
  { i, long, share }: { i: number; long: number; share: number },
): number {
  const at = 0.5 + ((i + 0.5) / long - 0.5) * share;
  return Math.min(side - 1, Math.max(0, Math.floor(at * side)));
}

/** The view in the light of an hour, for a frame that may have become another. Nothing if too little of that was kept. */
export function seenAt(
  { looks, frame: kept }: LastView,
  clock: number,
  frame: Frame,
): Seen | undefined {
  const { from, to, share } = mixAt(clock);
  const [one, other] = [looks[from] as Seen, looks[to] as Seen];
  const high = Math.tan(frame.upright / 2) / Math.tan(kept.upright / 2);
  const wide = (high * frame.form) / kept.form;
  if (Math.max(high, wide) > MORE) return undefined;
  const width = Math.round(Math.sqrt(one.width * one.height * frame.form));
  const height = Math.round(width / frame.form);
  const spots = Array.from({ length: width * height }, (_, i) => {
    const x = spotOn(one.width, { i: i % width, long: width, share: wide });
    const y = spotOn(one.height, {
      i: Math.floor(i / width),
      long: height,
      share: high,
    });
    return y * one.width + x;
  });
  const colors = new Float32Array(spots.length * 3);
  spots.forEach((spot, i) => {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [one, other].map((look) => look.colors[spot * 3 + k]);
      colors[i * 3 + k] = lerp(a as number, b as number, share);
    }
  });
  const { kinds, distances, materials } = one;
  return {
    width,
    height,
    colors,
    kinds: Uint8Array.from(spots, (spot) => kinds[spot] as number),
    distances: Float32Array.from(spots, (spot) => distances[spot] as number),
    ...(materials && {
      materials: Uint8Array.from(spots, (spot) => materials[spot] as number),
    }),
  };
}
