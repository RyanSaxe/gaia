// What the steps that turn a view from above into a painting have in common.

/** A picture as a canvas gives it: red, green, blue and alpha for each pixel. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** Numbers over a picture, row after row, that are coarser than its pixels. */
export interface Coarse {
  readonly width: number;
  readonly height: number;
  readonly values: Float32Array;
}

/** How light a color is. */
export const lightnessOf = (r: number, g: number, b: number): number =>
  0.3 * r + 0.59 * g + 0.11 * b;

/** How light a pixel of a picture is, 0 to 255. `at` is where its red stands. */
export const lightnessAt = (data: Uint8ClampedArray, at: number): number =>
  lightnessOf(
    data[at] as number,
    data[at + 1] as number,
    data[at + 2] as number,
  );

/** How much of a spot is something else than what a step means to paint, such as a house. */
export type Kept = (x: number, y: number) => number;

/** The value between four points of a raster, `right` and `down` from the first. */
export function between(
  values: Float32Array,
  width: number,
  right: number,
  down: number,
  first: number,
): number {
  const upperLeft = values[first] as number;
  const upperRight = values[first + 1] as number;
  const lowerLeft = values[first + width] as number;
  const lowerRight = values[first + width + 1] as number;
  return (
    (upperLeft * (1 - right) + upperRight * right) * (1 - down) +
    (lowerLeft * (1 - right) + lowerRight * right) * down
  );
}
