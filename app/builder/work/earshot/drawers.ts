// Finds what stands near a place without asking everything in the world.

interface Spot {
  readonly x: number;
  readonly z: number;
}

/** What may stand within `reach` meters of a place, and a little more. */
export function drawersOf<T extends Spot>(
  all: readonly T[],
  reach: number,
): (x: number, z: number) => readonly T[] {
  const drawers = new Map<string, T[]>();
  const place = (v: number): number => Math.floor(v / reach);
  for (const one of all) {
    const key = `${place(one.x)},${place(one.z)}`;
    const own = drawers.get(key) ?? [];
    drawers.set(key, own);
    own.push(one);
  }
  const AROUND = [-1, 0, 1] as const;
  return (x, z) =>
    AROUND.flatMap((a) =>
      AROUND.flatMap(
        (b) => drawers.get(`${place(x) + a},${place(z) + b}`) ?? [],
      ),
    );
}
