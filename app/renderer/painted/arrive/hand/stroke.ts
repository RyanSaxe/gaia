// What the painter's hand gives: one stroke after the other, and in between how far
// the picture has come.

import type { SpotKind } from "../seen.ts";
import type { Way } from "./lines.ts";

/** Red, green and blue from 0 to 1. */
export type Color = readonly [red: number, green: number, blue: number];

/** Paint on a brush, as shares of a full one. */
export interface Paint {
  readonly load: number;
  /** How much of it is gone at the end of the stroke. */
  readonly dry: number;
  /** How much of what lies there already it takes along. */
  readonly pick: number;
  /** How thick it lies. */
  readonly body: number;
  /** How softly its edges run out. */
  readonly wet: number;
}

/** One way of a brush or a pencil, in the canvas's own pixels. */
export interface Stroke extends Paint {
  readonly tool: "brush" | "pencil";
  readonly way: Way;
  readonly width: number;
  /** Its color where it begins and where it ends. */
  readonly from: Color;
  readonly to: Color;
  /** A flat brush begins and ends straight, a round one in a point. */
  readonly isFlat: boolean;
  /** Its way goes round a plane that it fills at once, with hairs along the first side. It reaches half its width beyond the way. */
  readonly isPlane?: true;
  readonly seed: number;
  /** Which time the brush was dipped. */
  readonly dip: number;
  /** What it paints. */
  readonly on: SpotKind;
}

/** `sketched`: the pencil lies down. `washed`: nothing of an old picture shows any more. `covered`: everything has its color. `closed`: a second coat lies on sky and land. `painted`: the picture has all it needs. `refined`: it has what is small, too. After `ended` there is nothing left to do. */
export const STAGES = [
  "sketched",
  "washed",
  "covered",
  "closed",
  "painted",
  "refined",
  "ended",
] as const;
export type Stage = (typeof STAGES)[number];

export type Step =
  | { readonly is: "stroke"; readonly stroke: Stroke }
  | { readonly is: "reached"; readonly stage: Stage };
