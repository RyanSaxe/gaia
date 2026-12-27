// The first wait from its beginning: before anything is known of the land he primes
// his canvas, so that there is always a brush at work, and then he paints the map.

import { drawsFrom } from "@gaia/numbers";
import { groundOf } from "../brush/ground.ts";
import type { Grid } from "../hand/raster.ts";
import type { Color, Stroke } from "../hand/stroke.ts";
import type { Gesture } from "./calm.ts";
import { USUAL, WaitPlan, type WaitStep } from "./plan.ts";
import type { Posed } from "./portrait.ts";
import type { ReadyMap } from "./ready.ts";

const SEED = 11;
/** Every other coat of ground is a little warmer and deeper, or nobody would see it on the last one. */
const DEEPER: Color = [0.9, 0.82, 0.74];
const lightGround = (stroke: Stroke): Stroke => ({
  ...stroke,
  load: 0.9,
  dry: 0.42,
});

export class WaitCourse {
  readonly #canvas: Grid;
  readonly #prime: Iterator<Stroke, never>;
  #plan: WaitPlan | undefined;
  #share = 0;

  constructor(canvas: Grid, tint: Color) {
    this.#canvas = canvas;
    this.#prime = this.#coats(tint);
  }

  /** The land is known. `awaited` are the large things of which pictures will come. */
  bring(map: ReadyMap, awaited: readonly string[]): void {
    const plan = new WaitPlan(map, awaited);
    plan.share = this.#share;
    this.#plan = plan;
  }
  /** The picture of a large thing, or nothing if there will be none. */
  portray(id: string, portrait: Posed | undefined): void {
    this.#plan?.bring(id, portrait);
  }
  /** How much of the world is built, 0 to 1. */
  set share(share: number) {
    this.#share = share;
    if (this.#plan !== undefined) this.#plan.share = share;
  }

  /** The next stroke that shows something new, if there is any. */
  next(): WaitStep | undefined {
    return this.#plan?.next();
  }
  /** One more of those strokes lies on the canvas. */
  lay(): void {
    if (this.#plan !== undefined) this.#plan.laid++;
  }
  /** Something to do meanwhile. Before the land is known he primes. */
  calm(): Gesture {
    return (
      this.#plan?.calm() ?? {
        strokes: [this.#prime.next().value],
        pace: "prime",
      }
    );
  }

  /** Coat after coat of light dry-brush ground until the land arrives. */
  *#coats(tint: Color): Generator<Stroke, never> {
    const { width, height } = this.#canvas;
    const unit = Math.sqrt((width * height) / USUAL);
    const draw = drawsFrom(SEED);
    const deeper: Color = [
      tint[0] * DEEPER[0],
      tint[1] * DEEPER[1],
      tint[2] * DEEPER[2],
    ];
    for (;;) {
      for (const stroke of groundOf(this.#canvas, { unit, tint, draw })) {
        yield lightGround(stroke);
      }
      for (const stroke of groundOf(this.#canvas, {
        unit,
        tint: deeper,
        draw,
      })) {
        yield lightGround(stroke);
      }
    }
  }
}
