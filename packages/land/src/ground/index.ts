// The ground of a land, square by square: what covers it, and the ways through it.

import { Paint, type Parts, Planter } from "@gaia/forms";
import type { MeasuredLand } from "../held.ts";
import type { Skin } from "../relief/earth.ts";
import type { Near } from "../relief/stones.ts";
import { withYards } from "../yards/lawn.ts";
import { yardsOf } from "../yards/packed.ts";
import { skinOf } from "./coat.ts";
import type { Square } from "./dice.ts";
import { Field, type Ground } from "./field.ts";
import { growOn } from "./grow/index.ts";
import { lieOn } from "./lie.ts";
import { waysOn } from "./ways/index.ts";
import { Walk } from "./ways/walk.ts";
import { Ways } from "./ways/ways.ts";

interface Cover {
  /** What grows on a square, and the ways through it, in world space. */
  readonly cell: (q: Square) => Paint;
  /** The washes of the earth for any mesh that lies on it, with the painted normals of the ground. */
  readonly skin: Skin;
}

/** The ground of a land. Any square may be asked for in any order, and always comes out the same. */
export function coverOn(land: MeasuredLand, parts: Parts): Cover {
  const { tracks, speakers, care, yards, yardFiles } = land.held;
  const ground: Ground = {
    seed: land.plan.seed,
    height: land.height,
    rough: land.rough,
    lie: withYards(lieOn(land, speakers, care), yardsOf(yards), yardFiles),
  };
  const walks = Array.from(
    tracks.half,
    (_, id) => new Walk(tracks, id, land.height),
  );
  const waysEach = (step: number): Ways =>
    new Ways(new Field(ground, step), tracks, walks);
  const near = waysEach(0.75);
  let far: Ways | undefined;
  /** What lies far from the eye is asked at fewer points. */
  const at = (detail: Near): Ways => {
    if (detail < 2) return near;
    far ??= waysEach(1.5);
    return far;
  };
  return {
    cell: (q): Paint => {
      const paint = new Paint(parts);
      const planter = new Planter(paint);
      // Plants are read from the one fine field at every detail, or far grass would stand elsewhere than near grass.
      growOn(paint, planter, near, q);
      waysOn(paint, planter, at(q.detail), q);
      return paint;
    },
    skin: (mesh, detail) => skinOf(at(detail).field, mesh),
  };
}
