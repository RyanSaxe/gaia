// The finished shape of the land. The composer asks for it before anything stands
// on it, so that a home is set where its front really looks out and never into a
// bank. Whoever paints a world asks again, and lays floors and ways on top.
//
// Order: the broad heights of the plan, each region's landform, folds and
// terraces, the passage into the wild, brooks and still water.

import { type Notes, NO_NOTES } from "./notes.ts";
import { streamOf } from "@gaia/numbers";
import { pastTheEdge } from "../ground/index.ts";
import type { Landform, RegionChosen } from "../character.ts";
import type { Divided } from "../divide.ts";
import type { Field } from "../facing.ts";
import type { OutskirtsChosen } from "../outskirts.ts";
import type { Relief } from "../waters.ts";
import type { Crossing, Stream, Water } from "../world.ts";
import { type Waters, watersOn } from "./banks.ts";
import { type Reach, brooksOf } from "./brooks.ts";
import { type Calm, type LandRasters, dryOf, rastersOf } from "./dry.ts";
import type { Cells } from "./sheet.ts";
import { type Wild, type WildLines, isOwn, isWild, wildOf } from "./wild.ts";

export type { Reach } from "./brooks.ts";
export {
  type Box,
  type Files,
  boxAbout,
  drawerIn,
  drawerOf,
  filed,
} from "./drawers.ts";
export {
  type Notes,
  type Read,
  NO_NOTES,
  Notebook,
  PATCH,
  READ,
  Remembered,
  cellNumber,
  cellPlace,
} from "./notes.ts";
export type { LandRasters } from "./dry.ts";
export { brimOf, isBrink, lastKept, leeway } from "./running.ts";
export { type Cells, Sheet, softly, wonBy } from "./sheet.ts";
export { shoresOf } from "./still.ts";
export { stretchOf } from "./hillside.ts";
export { ENDS, SKIRT, SPURS, type Wild, type WildLines } from "./wild.ts";

/** The heights of the plan are drawn for a map. Walked at eye height they are twice too steep, so every height keeps this share of itself, water and earth alike, and nothing that ran downhill stops doing so. */
const EASE = 0.52;

const loweredStream = (s: Stream): Stream => ({
  ...s,
  surface: s.surface.map((h) => h * EASE),
});
const loweredWater = (w: Water): Water => ({ ...w, level: w.level * EASE });

/** What the plan says of the bare land. */
export interface Planned extends Cells {
  readonly seed: number;
  readonly size: number;
  readonly outskirts?: OutskirtsChosen;
  /** The lake first. */
  readonly waters: readonly Water[];
  readonly streams: readonly Stream[];
  readonly crossings: readonly Crossing[];
}

/** The land before anything stands on it. */
export interface BareLand {
  readonly brooks: readonly (readonly Reach[])[];
  /** Still water at the height one walks by it, the lake first. */
  readonly stills: readonly Water[];
  readonly waters: Waters;
  readonly wild: Wild;
  /** Shifts every noise, so that no two worlds are alike. */
  readonly o: number;
  /** Meters past the land's edge, below zero inside. */
  readonly edge: Field;
  /** The height without any water in it. */
  readonly dry: Field;
}

const brooksIn = ({ streams, crossings, seed }: Planned): Reach[][] =>
  brooksOf(streams.map(loweredStream), crossings, seed);

/** `landforms` holds that of each region. */
export const rastersFor = (
  planned: Planned,
  { region, base }: Readonly<Record<"region" | "base", ArrayLike<number>>>,
  landforms: readonly Landform[],
): LandRasters =>
  rastersOf({
    ...planned,
    region,
    base: Float64Array.from(base, (h) => h * EASE),
    landforms,
    brooks: brooksIn(planned),
    waters: planned.waters,
  });

/** `calm` says where people are, and `known` is what another thread has found out about the wild already. */
export function bareLandOf(
  planned: Planned,
  rasters: LandRasters,
  notes: Notes,
  calm?: Calm,
  known?: WildLines,
): BareLand {
  const { seed, size } = planned;
  const o = streamOf(`${seed}/land`).range(0, 900);
  const stills = planned.waters.map(loweredWater);
  const brooks = brooksIn(planned);
  const edge: Field = (x, z) => pastTheEdge({ size }, x, z);
  const own = dryOf(planned, rasters, o, notes, calm);
  const wild = wildOf(
    { size, edge },
    own,
    stills[0] as Water,
    seed,
    notes,
    known,
    planned.outskirts,
  );
  return {
    brooks,
    stills,
    waters: watersOn(brooks, stills, o),
    wild,
    o,
    edge,
    dry: (x, z): number => {
      const past = edge(x, z);
      const h = isOwn(past) ? own(x, z) : 0;
      return isWild(past) ? wild.join(x, z, past, h) : h;
    },
  };
}

/** Meters above the lake at any point of the land, or NaN past its edge. */
export function landOf(
  d: Divided,
  chosen: readonly RegionChosen[],
  relief: Relief,
  seed: number,
  outskirts?: OutskirtsChosen,
): Field {
  const { n, step, min, size, drawn } = d;
  const { waters, streams } = relief;
  const planned = {
    n,
    step,
    min,
    size,
    drawn,
    seed,
    ...(outskirts === undefined ? {} : { outskirts }),
    waters,
    streams,
    crossings: [],
  };
  const rasters = rastersFor(
    planned,
    { region: d.region, base: relief.base },
    chosen.map((c) => c.landform),
  );
  const land = bareLandOf(planned, rasters, NO_NOTES);

  // Each point is read at the middle of its cell, when it is first asked for.
  const known = new Float64Array(n * n).fill(NaN);
  return (x, z) => {
    const i = Math.floor((x - min) / step);
    const j = Math.floor((z - min) / step);
    const q = j * n + i;
    if (i < 0 || j < 0 || i >= n || j >= n || (d.region[q] as number) < 0) {
      return NaN;
    }
    if (Number.isNaN(known[q])) {
      const px = min + (i + 0.5) * step;
      const pz = min + (j + 0.5) * step;
      const h = land.waters.wetted(px, pz, land.dry(px, pz));
      known[q] = land.waters.carved(px, pz, h, 0);
    }
    return known[q] as number;
  };
}
