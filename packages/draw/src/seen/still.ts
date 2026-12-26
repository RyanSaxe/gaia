// Which of the pieces are seen that lie in the world's own meters.

import type { Piece } from "../view/seen.ts";
import type { Scene } from "./scene.ts";
import { type Ball, type View, ballRound, isBallSeen } from "./view.ts";

interface Kept extends Piece {
  middle: number;
  edge: number;
}

interface Still {
  readonly own: Kept;
  readonly ball: Ball;
  /** Meters by which it counts as nearer than it is. */
  readonly nearer: number;
}

/** What lies on the ground is drawn before the ground that it hides. */
const LYING = 4;
const isLying = (kind: Piece["kind"]): boolean =>
  kind === "tile" || kind === "cover" || kind === "yard";

export class StillPieces {
  readonly #all: readonly Still[];
  readonly #seen: Still[] = [];
  /** The nearest comes first. */
  readonly list: Piece[] = [];

  constructor({ pieces, cells, pieceCells }: Scene) {
    this.#all = pieces.map(({ name, kind, bounds }, i) => {
      const isShared = cells[pieceCells[i] as number]?.hasRest ?? false;
      return {
        own: { name, kind, middle: 0, edge: 0, isShared },
        ball: ballRound(bounds),
        nearer: isLying(kind) ? LYING : 0,
      };
    });
  }

  find(view: View): void {
    const { at } = view.camera.eye;
    this.#seen.length = 0;
    for (const still of this.#all) {
      const { own, ball } = still;
      if (!isBallSeen(view, ball)) continue;
      const dx = ball.x - at[0];
      const dz = ball.z - at[2];
      own.middle = Math.sqrt(dx * dx + dz * dz);
      own.edge = own.middle - ball.radius;
      this.#seen.push(still);
    }
    this.#seen.sort(
      (a, b) => a.own.middle - a.nearer - (b.own.middle - b.nearer),
    );
    this.list.length = 0;
    for (const { own } of this.#seen) this.list.push(own);
  }
}
