// Finds what can be seen in a picture. It asks only where things are, and never what is
// loaded, so the same look always finds the same.

import type { Camera } from "../view/camera.ts";
import type { Seen } from "../view/seen.ts";
import { PER_STAND } from "../view/stand.ts";
import { Cells } from "./cells.ts";
import type { Groups } from "./groups.ts";
import { Horizon } from "./horizon.ts";
import type { Scene } from "./scene.ts";
import { StillPieces } from "./still.ts";
import { Things } from "./things.ts";

/** What a camera sees, before its stands are on the chip. */
export interface Sight extends Omit<Seen, "buffer"> {
  /** How many stands there are. Their list may be longer. */
  readonly count: number;
}

/** One eye that looks at a scene. What it finds lies in lists that it uses again when it looks the next time. */
export class Lookout {
  readonly #scene: Scene;
  readonly #horizon: Horizon;
  readonly #cells: Cells;
  readonly #pieces: StillPieces;
  readonly #things: Things;
  #stands = new Float32Array(1024 * PER_STAND);

  constructor(scene: Scene) {
    this.#scene = scene;
    this.#horizon = new Horizon(scene);
    this.#cells = new Cells(scene);
    this.#pieces = new StillPieces(scene);
    this.#things = new Things(scene);
  }

  see(camera: Camera): Sight {
    this.#horizon.look(camera);
    const view = { camera, horizon: this.#horizon };
    this.#cells.find(view);
    this.#pieces.find(view);
    this.#things.find(view, this.#cells.isWhole);
    const { near, far, limbs } = this.#things;
    let count = 0;
    for (const groups of [near, far, limbs]) count = this.#lay(groups, count);
    return {
      stands: this.#stands,
      count,
      near: near.list,
      far: far.list,
      limbs: limbs.list,
      pieces: this.#pieces.list,
      cells: this.#cells.list,
    };
  }

  /** Lays the stands of all groups one after another, from number `first` on, and returns the next free number. */
  #lay({ list }: Groups, first: number): number {
    const from = this.#scene.stands;
    let next = first;
    for (const group of list) {
      group.first = next;
      this.#makeRoom(next + group.count);
      const into = this.#stands;
      for (let i = 0; i < group.count; i++, next++) {
        const thing = group.things[i] as number;
        for (let k = 0; k < PER_STAND; k++) {
          into[next * PER_STAND + k] = from[thing * PER_STAND + k] as number;
        }
      }
    }
    return next;
  }

  #makeRoom(count: number): void {
    const had = this.#stands;
    const needed = count * PER_STAND;
    if (needed <= had.length) return;
    this.#stands = new Float32Array(Math.max(had.length * 2, needed));
    this.#stands.set(had);
  }
}
