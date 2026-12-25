import type { Vec3 } from "@gaia/numbers";

/** The least box that holds all it has been shown. */
export class Box {
  readonly low: [x: number, y: number, z: number] = [1e9, 1e9, 1e9];
  readonly high: [x: number, y: number, z: number] = [-1e9, -1e9, -1e9];

  /** Holds a place and what lies within `reach` of it. */
  hold(x: number, y: number, z: number, reach = 0): void {
    const { low, high } = this;
    if (x - reach < low[0]) low[0] = x - reach;
    if (x + reach > high[0]) high[0] = x + reach;
    if (y - reach < low[1]) low[1] = y - reach;
    if (y + reach > high[1]) high[1] = y + reach;
    if (z - reach < low[2]) low[2] = z - reach;
    if (z + reach > high[2]) high[2] = z + reach;
  }

  /** Holds places given as three numbers each. */
  holdAll(places: ArrayLike<number>): void {
    for (let i = 0; i < places.length; i += 3) {
      const [x, y, z] = [places[i], places[i + 1], places[i + 2]];
      this.hold(x as number, y as number, z as number);
    }
  }

  /** How long its sides are, none shorter than `least`. */
  size(least: number): Vec3 {
    const { low, high } = this;
    return [
      Math.max(least, high[0] - low[0]),
      Math.max(least, high[1] - low[1]),
      Math.max(least, high[2] - low[2]),
    ];
  }
}
