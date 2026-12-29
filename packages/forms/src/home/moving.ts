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
  readonly movingParts: number;
}
export const heldBy = (paint: Paint): Held => ({
  bags: Object.fromEntries(
    BAGS.map((name) => [name, paint.bags[name].numbers.length]),
  ) as Record<Bag, number>,
  built: paint.built.positions.length,
  wood: paint.wood.positions.length,
  washes: paint.washes.length,
  movingParts: paint.movingParts.length,
});

export function moveNumbers(
  of: number[] | Float32Array,
  step: number,
  from: number,
  move: Moves,
): void {
  for (let i = from; i < of.length; i += step) move(of, i);
}

function moveWashList(
  washes: Paint["washes"],
  from: number,
  move: Moves,
): void {
  for (let i = from; i < washes.length; i++) {
    const wash = washes[i];
    if (wash === undefined) continue;
    const positions = Float32Array.from(wash.mesh.positions);
    moveNumbers(positions, 3, 0, move);
    const normals = Float32Array.from(wash.mesh.normals);
    const tone =
      "tone" in wash.mesh && wash.mesh.tone !== undefined
        ? Float32Array.from(wash.mesh.tone as Float32Array)
        : undefined;
    const mesh = new Surface(
      positions,
      normals,
      wash.mesh.index,
      tone,
      wash.mesh.flex && Float32Array.from(wash.mesh.flex),
    );
    washes[i] = { ...wash, mesh };
  }
}

export function moveWashes(paint: Paint, from: number, move: Moves): void {
  moveWashList(paint.washes, from, move);
}

function moveMovingParts(paint: Paint, from: number, move: Moves): void {
  for (let i = from; i < paint.movingParts.length; i++) {
    const part = paint.movingParts[i];
    if (part === undefined) continue;
    moveNumbers(part.built.positions, 3, 0, move);
    moveNumbers(part.wood.positions, 3, 0, move);
    moveWashList(part.washes, 0, move);
    const pivot: [number, number, number] = [...part.motion.pivot];
    move(pivot, 0);
    const target = part.motion.pivot as [number, number, number];
    target[0] = pivot[0];
    target[1] = pivot[1];
    target[2] = pivot[2];
  }
}

const ZERO_HELD: Held = {
  bags: Object.fromEntries(BAGS.map((name) => [name, 0])) as Record<
    Bag,
    number
  >,
  built: 0,
  wood: 0,
  washes: 0,
  movingParts: 0,
};

/** Moves the marks, the solids and the washes of a paint, or those it has gained since `had`. Its placed parts stay. */
export function moveAll(paint: Paint, move: Moves, had = ZERO_HELD): void {
  for (const name of BAGS) {
    moveNumbers(paint.bags[name].numbers, PER_MARK, had.bags[name], move);
  }
  moveNumbers(paint.built.positions, 3, had.built, move);
  moveNumbers(paint.wood.positions, 3, had.wood, move);
  moveWashes(paint, had.washes, move);
  moveMovingParts(paint, had.movingParts, move);
}
