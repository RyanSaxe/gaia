// Where in a picture a thing lies.

import type { Vec3 } from "@gaia/numbers";
import type { Camera, Opening } from "../view/camera.ts";

export interface Box {
  readonly low: Vec3;
  readonly high: Vec3;
}

/** The box round some boxes. */
export const around = (boxes: readonly Box[]): Box => {
  const all = boxes.flatMap(({ low, high }) => [low, high]);
  const end = (by: (...of: number[]) => number): Vec3 => [
    by(...all.map(([x]) => x)),
    by(...all.map(([, y]) => y)),
    by(...all.map(([, , z]) => z)),
  ];
  return { low: end(Math.min), high: end(Math.max) };
};

function cornersOf({ low, high }: Box): Vec3[] {
  return [low[0], high[0]].flatMap((x) =>
    [low[1], high[1]].flatMap((y) =>
      [low[2], high[2]].map((z): Vec3 => [x, y, z]),
    ),
  );
}

/** The spots of a picture in which boxes may be seen, or undefined where they lie beside it. A spot is `fine` pixels wide and high. */
export function openingRound(
  boxes: readonly Box[],
  { matrix, film }: Camera,
  fine: number,
): Opening | undefined {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const row = (k: number, [x, y, z]: Vec3): number =>
    (matrix[k] as number) * x +
    (matrix[k + 4] as number) * y +
    (matrix[k + 8] as number) * z +
    (matrix[k + 12] as number);
  for (const corner of boxes.flatMap(cornersOf)) {
    const deep = row(3, corner);
    if (deep <= 0) throw new Error("It reaches behind the eye.");
    const u = ((1 + row(0, corner) / deep) / 2) * (film.width / fine);
    const v = ((1 - row(1, corner) / deep) / 2) * (film.height / fine);
    [left, right] = [Math.min(left, u), Math.max(right, u)];
    [top, bottom] = [Math.min(top, v), Math.max(bottom, v)];
  }
  const x = Math.max(0, Math.floor(left));
  const y = Math.max(0, Math.floor(top));
  const width = Math.min(film.width / fine, Math.ceil(right)) - x;
  const height = Math.min(film.height / fine, Math.ceil(bottom)) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : undefined;
}
