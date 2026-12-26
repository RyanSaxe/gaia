// One moment of the page, as the ear takes it.

/** What the ear asks of whoever walks. */
export interface Walks {
  readonly x: number;
  readonly z: number;
  /** The pace of their own along x and z, in meters a second. */
  readonly pace: readonly [x: number, z: number];
  /** How fast the body rises, in meters a second. */
  readonly rise: number;
  /** Steps taken and strokes swum. */
  readonly steps: number;
  readonly strokes: number;
  /** From 0 to 1: how far they have let go of the ground, and how much they swim. */
  readonly floats: number;
  readonly swims: number;
  /** How high the feet stand on low things, in meters. */
  readonly on: number;
  /** Seconds, for the waves. */
  readonly time: number;
}

export interface Moment {
  /** Whoever walks, before and after it. */
  readonly was: Walks;
  readonly now: Walks;
  /** Where they look, counterclockwise from north in radians. */
  readonly yaw: number;
  /** The picture's clock in seconds, which moves its wind. */
  readonly time: number;
  /** The hour of its day, from 0 to 24. */
  readonly hour: number;
  /** The seconds by which they were moved. A page that stood still for long moves nobody by all of that at once. */
  readonly dt: number;
  /** How deep the water is at their feet, in meters. */
  readonly deep: () => number;
}

export const paceOf = ({ pace }: Walks): number => Math.hypot(...pace);

/** Whether a count has come to its next whole number. */
export const isNext = (before: number, after: number): boolean =>
  Math.floor(after) > Math.floor(before);

/** Moves toward a value, two thirds of the way in `lag` seconds, so that nothing one hears ever jumps. */
export const eased = (
  was: number,
  now: number,
  dt: number,
  lag: number,
): number => was + (now - was) * (1 - Math.exp(-dt / lag));
