// Which cells of the land are drawn as a whole, and which of them are seen.

import type { Vec3 } from "@gaia/numbers";
import type { Cell } from "../view/seen.ts";
import type { Bounds } from "./facts.ts";
import type { Scene } from "./scene.ts";
import { EASE, WHOLE, earlyFrom } from "./takeover.ts";
import { type Ball, type View, ballRound, isBallSeen } from "./view.ts";

interface Kept extends Cell {
  edge: number;
  isEarly: boolean;
}

interface Still {
  readonly own: Kept;
  /** The box of all places in it, and a ball round that. */
  readonly bounds: Bounds;
  readonly ball: Ball;
  /** Its square of the land. */
  readonly low: readonly [x: number, z: number];
  readonly high: readonly [x: number, z: number];
}

/** Meters over the ground to the nearest place of a square. */
function nearestOf({ low, high }: Still, [ex, , ez]: Vec3): number {
  const x = Math.max(low[0] - ex, ex - high[0], 0);
  const z = Math.max(low[1] - ez, ez - high[1], 0);
  return Math.sqrt(x * x + z * z);
}

/** Meters that marks may reach past the box of their places. */
const PAST = 2;

/** Meters from the eye to the farthest mark that may lie in it. Marks change over by their true distance, so from high up those right below are far off too. */
const farthestOf = ({ bounds: { low, high } }: Still, eye: Vec3): number =>
  PAST +
  Math.hypot(
    Math.max(eye[0] - low[0], high[0] - eye[0]),
    Math.max(eye[1] - low[1], high[1] - eye[1]),
    Math.max(eye[2] - low[2], high[2] - eye[2]),
  );

export class Cells {
  readonly #all: readonly Still[];
  readonly #early: Kept[] = [];
  /** For each cell 1 while it is drawn as a whole, seen or not. */
  readonly isWhole: Uint8Array;
  /** Those that are drawn as a whole, the nearest first, and then those that are still near. */
  readonly list: Kept[] = [];

  constructor({ cells, side }: Scene) {
    this.isWhole = new Uint8Array(cells.length);
    this.#all = cells.map(({ i, j, bounds }) => ({
      own: { i, j, edge: 0, isEarly: false },
      bounds,
      ball: ballRound(bounds),
      low: [i * side, j * side],
      high: [(i + 1) * side, (j + 1) * side],
    }));
  }

  find(view: View): void {
    const { at } = view.camera.eye;
    const early = earlyFrom(view.camera) * EASE.from;
    this.list.length = 0;
    this.#early.length = 0;
    for (const [number, cell] of this.#all.entries()) {
      const { own, ball } = cell;
      own.edge = nearestOf(cell, at);
      own.isEarly = own.edge <= WHOLE;
      this.isWhole[number] = own.isEarly ? 0 : 1;
      if (own.isEarly && farthestOf(cell, at) < early) continue;
      if (!isBallSeen(view, ball)) continue;
      (own.isEarly ? this.#early : this.list).push(own);
    }
    this.list.sort((a, b) => a.edge - b.edge);
    for (const own of this.#early) this.list.push(own);
  }
}
