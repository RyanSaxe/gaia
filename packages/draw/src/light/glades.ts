// The sun finds every home that a person comes near: of all the glades in which homes
// stand, those nearest to the eye are always lit.

import { smooth } from "@gaia/numbers";
import { GLADES } from "./text/index.ts";

/** Its middle, and how wide it is along x and z. */
export type Glade = readonly [x: number, z: number, wide: number, deep: number];

/** Farther than this from the eye no home is lit for its own sake. */
const REACH = 75;

export interface NearGlades {
  /** `GLADES` glades, all 0 where there are fewer. */
  readonly glades: Float32Array;
  /** How much each is lit. A glade that gives its place to a nearer one has gone dark by then. */
  readonly lit: Float32Array;
}

export function gladesNear(
  all: readonly Glade[],
  x: number,
  z: number,
): NearGlades {
  const nearest: { readonly glade: Glade; readonly far: number }[] = [];
  for (const glade of all) {
    const far =
      (glade[0] - x) * (glade[0] - x) + (glade[1] - z) * (glade[1] - z);
    if (far >= (nearest[GLADES - 1]?.far ?? Infinity)) continue;
    const at = nearest.findIndex((other) => far < other.far);
    nearest.splice(at < 0 ? nearest.length : at, 0, { glade, far });
    if (nearest.length > GLADES) nearest.pop();
  }
  const glades = new Float32Array(GLADES * 4);
  for (const [i, { glade }] of nearest.entries()) glades.set(glade, i * 4);
  const away = nearest.map((_, i) =>
    Math.hypot(
      (glades[i * 4] as number) - x,
      (glades[i * 4 + 1] as number) - z,
    ),
  );
  const last =
    nearest.length < GLADES ? REACH : Math.min(REACH, Math.max(...away));
  const lit = new Float32Array(GLADES);
  for (const [i, far] of away.entries()) {
    lit[i] = 1 - smooth(0.55, 1, far / last);
  }
  return { glades, lit };
}
