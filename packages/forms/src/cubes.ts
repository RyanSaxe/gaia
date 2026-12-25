const HALF = 2 ** 16;
/** The number of a cube in space, by whole steps along each axis, up to 65,536 of them either way. */
export const cubeOf = (x: number, y: number, z: number): number =>
  ((x + HALF) * 2 * HALF + y + HALF) * 2 * HALF + z + HALF;

/** What a map holds for the cube of a place and the twenty-six round it. */
export function about<T>(
  map: ReadonlyMap<number, T>,
  x: number,
  y: number,
  z: number,
): T[] {
  const out: T[] = [];
  for (let i = x - 1; i < x + 2; i++) {
    for (let j = y - 1; j < y + 2; j++) {
      for (let k = z - 1; k < z + 2; k++) {
        const had = map.get(cubeOf(i, j, k));
        if (had !== undefined) out.push(had);
      }
    }
  }
  return out;
}
