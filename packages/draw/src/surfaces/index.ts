// Draws the surfaces of the painted world: ground, water, walls, roofs and wood.

import type { Look } from "@gaia/pieces";
import type { Program } from "../gl/program.ts";
import type { Drawn, Frame, Slice } from "../view/frame.ts";
import { Limbs } from "./limbs/index.ts";
import { type IsCrowded, type Still, Stills } from "./stills.ts";
import { AS_A_WHOLE, Things, type Thing as Walls } from "./things.ts";

export { RINGS } from "./text/index.ts";
export type { IsCrowded, Still };

/** What is drawn of a build at each of its stands. */
export interface Thing extends Walls {
  readonly look: Pick<Look, "pools" | "shapes" | "sweeps">;
}

/** What it holds is drawn wherever `Seen` names it. What it doesn't hold is left out. */
export class Surfaces implements Drawn {
  readonly #gl: WebGL2RenderingContext;
  readonly #things: Things;
  readonly #stills: Stills;
  readonly #limbs: Limbs;

  constructor(gl: WebGL2RenderingContext, isCrowded: IsCrowded) {
    this.#gl = gl;
    this.#things = new Things(gl);
    this.#stills = new Stills(gl, isCrowded);
    this.#limbs = new Limbs(gl);
  }

  get programs(): readonly Program[] {
    return [
      ...this.#stills.programs,
      ...this.#things.programs,
      ...this.#limbs.programs,
    ];
  }

  /** What it draws parts with, for whoever asks for them (`Frame.isOfParts`). */
  get parting(): readonly Program[] {
    const own = [this.#stills, this.#things, this.#limbs];
    return own.flatMap(({ parting }) => parting);
  }

  /** Puts a build on the chip in the place of what had its name, and says how many bytes it takes there. */
  holdThing(build: string, thing: Thing): number {
    this.release(build);
    const { look, drape = AS_A_WHOLE } = thing;
    const limbs = this.#limbs.hold(build, look.sweeps, drape);
    return this.#things.hold(build, thing) + limbs;
  }

  /** The same for a piece, by its name in `Seen`, and for the wood of a cell, which is called `cell 3,-1`. */
  holdStill(name: string, still: Still): number {
    this.release(name);
    return this.#stills.hold(name, still);
  }

  /** Gives back what a build or a piece takes. */
  release(name: string): void {
    this.#things.release(name);
    this.#limbs.release(name);
    this.#stills.release(name);
  }

  /** Values of `frame` may tell of rings on the water: `uRing` holds where each is, x and z, since when, and how strong, and `uRings` how many there are. */
  draw(frame: Frame): void {
    this.#things.draw(frame);
    this.#stills.draw(frame);
    this.#limbs.draw(frame);
    this.#gl.bindVertexArray(null);
  }

  /** Limbs are too thin to hide anything. */
  hide(frame: Frame): void {
    this.#things.hide(frame);
    this.#stills.hide(frame);
    this.#gl.bindVertexArray(null);
  }

  cast(slice: Slice): void {
    this.#things.cast(slice);
    this.#limbs.cast(slice);
    this.#stills.cast(slice);
    this.#gl.bindVertexArray(null);
  }

  drop(): void {
    this.#things.drop();
    this.#stills.drop();
    this.#limbs.drop();
  }
}
