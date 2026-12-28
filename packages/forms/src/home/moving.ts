// Moving what is already painted. A house settles, and what stands beside it is let
// down to the ground there.

import { BAGS, type Bag, type Paint } from "../paint/paint.ts";
import { PER_MARK } from "../paint/marks.ts";
import { Surface } from "../surface.ts";

/** Moves the point that begins at number `i`. */
export type Moves = (of: number[] | Float32Array, i: number) => void;

/** How much a paint held at some time. */
interface Held {
  readonly bags: Readonly<Record<Bag, number>>;
  readonly built: number;
  readonly wood: number;
  readonly washes: number;
}
export const heldBy = (paint: Paint): Held => ({
  bags: Object.fromEntries(
    BAGS.map((name) => [name, paint.bags[name].numbers.length]),
  ) as Record<Bag, number>,
  built: paint.built.positions.length,
  wood: paint.wood.positions.length,
  washes: paint.washes.length,
});

export function moveNumbers(
  of: number[] | Float32Array,
  step: number,
  from: number,
  move: Moves,
): void {
  for (let i = from; i < of.length; i += step) move(of, i);
}

export function moveWashes(paint: Paint, from: number, move: Moves): void {
  for (let i = from; i < paint.washes.length; i++) {
    const wash = paint.washes[i];
    if (wash === undefined) continue;
    const positions = Float32Array.from(wash.mesh.positions);
    moveNumbers(positions, 3, 0, move);
    const normals = Float32Array.from(wash.mesh.normals);
    const mesh = new Surface(
      positions,
      normals,
      wash.mesh.index,
      undefined,
      wash.mesh.flex && Float32Array.from(wash.mesh.flex),
    );
    paint.washes[i] = { ...wash, mesh };
  }
}

/** Moves the marks, the solids and the washes of a paint, or those it has gained since `had`. Its placed parts stay. */
export function moveAll(paint: Paint, move: Moves, had?: Held): void {
  for (const name of BAGS) {
    const { numbers } = paint.bags[name];
    moveNumbers(numbers, PER_MARK, had?.bags[name] ?? 0, move);
  }
  moveNumbers(paint.built.positions, 3, had?.built ?? 0, move);
  moveNumbers(paint.wood.positions, 3, had?.wood ?? 0, move);
  moveWashes(paint, had?.washes ?? 0, move);
}
