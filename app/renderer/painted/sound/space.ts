// Where a sound comes from, as two ears hear it: nearer is louder and brighter, and
// what stands to one side is heard on that side.

import { clamp, smooth } from "@gaia/numbers";

/** The gain that so many decibels are. */
export const loud = (dB: number): number => 10 ** (dB / 20);
/** Decibels of a power. */
export const decibels = (power: number): number => 10 * Math.log10(power);

export interface Listener {
  readonly x: number;
  readonly z: number;
  /** Clockwise from north, in radians. */
  readonly heading: number;
}

/** How a kind of sound carries. */
export interface Carries {
  /** The distance in meters at which it is as loud as its recording. */
  readonly home: number;
  /** How fast it fades beyond. 1 is a point in still air. */
  readonly falls: number;
  /** Between these two distances air and leaves take its brightness. */
  readonly dulls: readonly [from: number, to: number];
  /** How much of the land's answer comes back with it. */
  readonly answer: number;
  /** 0 where it comes from one point and 1 where it is all round, by distance. */
  readonly round?: (far: number) => number;
}

/** What is done to a recording. */
export interface Heard {
  /** How loud it is, straight and as an answer from the land. */
  readonly level: number;
  readonly answer: number;
  /** From -1 at the left ear to 1 at the right. */
  readonly side: number;
  /** The highest pitch that comes through, in hertz. */
  readonly top: number;
}

const CLEAR = 16000;
const DULL = 1300;
/** What is behind somebody is so much duller. */
const BEHIND = 0.28;

export function hear(
  { x, z, heading }: Listener,
  px: number,
  pz: number,
  { home, falls, dulls, answer, round }: Carries,
): Heard {
  const far = Math.hypot(px - x, pz - z);
  const way = Math.atan2(px - x, z - pz) - heading;
  const fade = home / Math.max(far, home);
  const point = 1 - (round?.(far) ?? 0);
  const back = BEHIND * Math.max(0, -Math.cos(way)) * point;
  const dull = clamp(smooth(...dulls, far) + back);
  return {
    level: fade ** falls,
    answer: answer * fade ** (0.55 * falls),
    side: Math.sin(way) * point * Math.min(1, far / 1.5),
    top: CLEAR * (DULL / CLEAR) ** dull,
  };
}

/** The same sound, louder or softer. */
export const times = (heard: Heard, by: number): Heard => ({
  ...heard,
  level: heard.level * by,
  answer: heard.answer * by,
});
