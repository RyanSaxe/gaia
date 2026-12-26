// The whole land as it looks from high above, before any piece of it is made. The
// page paints the first view of a world from it while the builder works.

import { type LandPlan, type MeasuredLand, careFrom } from "@gaia/land";
import { NO_NOTES } from "@gaia/plan";
import { paletteNumber } from "./palettes.ts";

/** Where the values of a raster lie: the first at (`min`, `min`), `n` in a row along x, and row after row along z. */
interface Spots {
  readonly min: number;
  readonly step: number;
  readonly n: number;
}

interface Heights extends Spots {
  readonly height: Float32Array;
  /** How high the water over a spot stands, and NaN where there is none. */
  readonly water: Float32Array;
  /** The palette that has the larger share. */
  readonly palette: Uint8Array;
}

/** What is seen of the land itself. */
export interface View {
  readonly plan: LandPlan;
  readonly near: Heights;
  /** What is seen past the land's edge, more coarsely. On the land itself it knows no lakes and brooks, which are in `near`. */
  readonly far: Heights;
  /** How dry the land is, 0 fresh to 255 failed. */
  readonly care: Spots & { readonly dryness: Uint8Array };
}

export interface Overview extends View {
  /** For the middle of each cell of the land, the share of the work after which it is done, from 0 to 255. The builder goes over the land row by row. */
  readonly built: Spots & { readonly share: Uint8Array };
}

const NEAR = 2;
const FAR = 16;
/** How far one sees from above, in widths of the land from its middle. */
const SIGHT = 3.5;
/** The tufts of dry grass are seven meters wide, so they have a raster of their own, which reaches a little past the edge. */
const TUFTS = 512;
const PAST = 40;

/** Spots so far apart, up to a distance from the middle of the land. */
function spotsTo(far: number, step: number): Spots {
  const n = Math.ceil((2 * far) / step) + 1;
  return { min: (-(n - 1) * step) / 2, step, n };
}

function valuesAt<Values extends Float32Array | Uint8Array>(
  { min, step, n }: Spots,
  into: Values,
  valueAt: (x: number, z: number) => number,
): Values {
  for (let k = 0; k < n * n; k++) {
    into[k] = valueAt(min + (k % n) * step, min + Math.floor(k / n) * step);
  }
  return into;
}

type Asked = Record<"height" | "water", (x: number, z: number) => number>;

function heightsAt(
  land: MeasuredLand,
  spots: Spots,
  { height, water }: Asked,
): Heights {
  const count = spots.n ** 2;
  return {
    ...spots,
    height: valuesAt(spots, new Float32Array(count), height),
    water: valuesAt(spots, new Float32Array(count), water),
    palette: valuesAt(spots, new Uint8Array(count), (x, z) => {
      const { a, b, weight } = land.paletteMixAt(x, z);
      return paletteNumber(weight < 0.5 ? a : b);
    }),
  };
}

/** Past the edge there is only the sea, at height 0. The exact height of a single spot there would work out a whole square of ground. */
const pastEdge = ({ rough, past, wild }: MeasuredLand): Asked => ({
  height: rough,
  water: (x, z) =>
    past(x, z) > 0 && wild.toSea(x, z) < 0 && rough(x, z) < 0 ? 0 : NaN,
});

export function viewOf(land: MeasuredLand): View {
  const { plan, held } = land;
  const { size } = plan;
  const step = (size + 2 * PAST) / TUFTS;
  const tufts = { min: -size / 2 - PAST + step / 2, step, n: TUFTS };
  const { dryness } = careFrom(plan, held.care, NO_NOTES);
  return {
    plan,
    near: heightsAt(land, spotsTo(size / 2, NEAR), {
      height: land.height,
      water: (x, z) => land.water(x, z)?.level ?? NaN,
    }),
    far: heightsAt(land, spotsTo(size * SIGHT, FAR), pastEdge(land)),
    care: {
      ...tufts,
      dryness: valuesAt(tufts, new Uint8Array(TUFTS ** 2), (x, z) =>
        Math.round(255 * dryness(x, z)),
      ),
    },
  };
}
