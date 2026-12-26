// Finds what can be seen in a picture. It asks only where things are, and never what is
// loaded, so the same look always finds the same.

import type { Camera } from "../view/camera.ts";
import type { Seen } from "../view/seen.ts";
import { Cells } from "./cells.ts";
import { Horizon } from "./horizon.ts";
import type { Scene } from "./scene.ts";
import { Stands } from "./stands.ts";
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
  readonly #stands = new Stands();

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
    this.#stands.lay([near, far, limbs], this.#scene.stands);
    return {
      stands: this.#stands.numbers,
      count: this.#stands.count,
      near: near.list,
      far: far.list,
      limbs: limbs.list,
      pieces: this.#pieces.list,
      cells: this.#cells.list,
    };
  }
}
