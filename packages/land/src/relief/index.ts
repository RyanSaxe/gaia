// The land painted piece by piece in world space. Any piece may be asked for in any
// order, and always comes out the same.

import { Paint, type Parts, Unlike } from "@gaia/forms";
import type { Point, Reach } from "@gaia/plan";
import { drawerOf } from "@gaia/plan";
import type { MeasuredLand } from "../held.ts";
import { type Skin, earthOf, squaresOf } from "./earth.ts";
import { hillsOn } from "./hills.ts";
import { CHUNK } from "./laid.ts";
import type { Land } from "./land.ts";
import type { Water } from "./sheets.ts";
import { beachOn, thingOn } from "./shore.ts";
import { steepOn } from "./steep.ts";
import type { Fine, Near, Site } from "./stones.ts";
import { brookWater, seaWater, stillWater } from "./water.ts";
import { thingsIn } from "./waterside.ts";
import { wearOn } from "./wear.ts";

/** A lake, a pond, a brook or the sea, with its middle and about how far it reaches. A brook's banks may lie a little farther out. */
export interface Waters {
  readonly at: Point;
  readonly radius: number;
  /** Its sheets, and the foam on them. */
  readonly paint: () => {
    readonly water: readonly Water[];
    readonly paint: Paint;
  };
}

export interface Relief {
  /** Every square that is to be laid. A few beside them would hold a little earth too, and there the underlay of `hills` shows. It is `CHUNK` meters wide, and (i, j) starts at (i, j) times that. */
  readonly squares: readonly (readonly [i: number, j: number])[];
  /** One square: earth, cliffs, reeds, lily pads and stones. */
  readonly square: (i: number, j: number, fine: Fine) => Paint;
  readonly waters: readonly Waters[];
  /** The hills past the edge, and a coarse underlay for the whole land that shows wherever no square is laid. */
  readonly hills: () => Paint;
}

function reachOf(brook: readonly Reach[]): Pick<Waters, "at" | "radius"> {
  const xs = brook.map((p) => p.x);
  const zs = brook.map((p) => p.z);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [z0, z1] = [Math.min(...zs), Math.max(...zs)];
  return {
    at: [(x0 + x1) / 2, (z0 + z1) / 2],
    radius: Math.hypot(x1 - x0, z1 - z0) / 2,
  };
}

/** How far the sea reaches, in meters. */
const HORIZON = 2e4;

function watersOf(land: Land, parts: Parts): Waters[] {
  const sea = seaWater(land);
  return [
    ...land.stills.map((still): Waters => ({
      at: still.at,
      radius: still.radius,
      paint: () => ({
        water: [stillWater(land, still)],
        paint: new Paint(parts),
      }),
    })),
    ...land.brooks.map((brook, id): Waters => ({
      ...reachOf(brook),
      paint: (): ReturnType<Waters["paint"]> => {
        const paint = new Paint(parts);
        return { water: brookWater(land, id, paint), paint };
      },
    })),
    ...(sea === undefined
      ? []
      : [
          {
            at: [0, 0] as const,
            radius: HORIZON,
            paint: () => ({ water: [sea], paint: new Paint(parts) }),
          },
        ]),
  ];
}

/** `skin` colors the earth. */
export function reliefOn(land: MeasuredLand, skin: Skin, parts: Parts): Relief {
  const { waterside } = land.held;
  const drawerAt = drawerOf(waterside.files, land.notes);
  return {
    squares: squaresOf(land),
    square: (i, j, fine): Paint => {
      const paint = new Paint(parts);
      const site: Site = {
        canvas: { paint, unlike: new Unlike() },
        land,
        fine,
      };
      steepOn(site, i, j);
      const detail = Math.min(2, fine) as Near;
      paint.washes.push(...skin(earthOf(land, i, j, fine), detail));
      beachOn(site, i, j);
      if (fine === 3) return paint;
      const near = { ...site, fine };
      const drawer = drawerAt((i + 0.5) * CHUNK, (j + 0.5) * CHUNK);
      for (const thing of thingsIn(waterside, drawer)) thingOn(near, thing);
      wearOn(near, i, j);
      return paint;
    },
    waters: watersOf(land, parts),
    hills: (): Paint => {
      const paint = new Paint(parts);
      hillsOn(paint, land);
      return paint;
    },
  };
}
