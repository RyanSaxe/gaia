// Makes the pieces of the land: squares of ground, water, and the hills around.

import { type Paint, hashOf } from "@gaia/forms";
import { CHUNK, type Water } from "@gaia/land";
import {
  Box,
  DOORSTEP,
  type Look,
  type Packing,
  type Shaping,
  type Use,
  type WaterSheet,
  colored,
  farther,
  indexOf,
} from "@gaia/pieces";
import {
  HEIGHTS,
  type HillsRecord,
  type SquareRecord,
  type WaterRecord,
} from "../records.ts";
import { farUses } from "./afar.ts";
import { lookOf } from "./looks.ts";
import { regionPalette } from "./palettes.ts";
import type { NewPart, Site } from "./site.ts";

export interface SquareOrder {
  readonly type: "square";
  readonly i: number;
  readonly j: number;
}
export interface SquareMade {
  readonly record: SquareRecord;
  /** The parts that lie on it, for the cell it belongs to. */
  readonly uses: readonly Use[];
  readonly parts: readonly NewPart[];
}

/** So little is told of the parts on the ground that all sizes of mark go together. */
const facts: Packing["factsFor"] = ({ marks }) => ({
  marks: Math.min(64, marks),
  radius: 0.08,
  blade: 0.02,
});

const landLook = (
  site: Site,
  paint: Paint,
  seed: number,
  shaping: Shaping,
): Look =>
  lookOf([paint], {
    packing: {
      body: "thing",
      seed,
      factsFor: facts,
      isNearOnly: true,
      isJoined: true,
    },
    shaping: { isStill: true, ...shaping },
    dress: (skins) => skins.map((skin) => colored(skin, site.blendAt)),
  }).look;

function heightsOf(site: Site, i: number, j: number): Float32Array {
  const step = CHUNK / (HEIGHTS - 1);
  const heights = new Float32Array(HEIGHTS * HEIGHTS);
  for (let b = 0; b < HEIGHTS; b++) {
    for (let a = 0; a < HEIGHTS; a++) {
      const [x, z] = [i * CHUNK + a * step, j * CHUNK + b * step];
      heights[b * HEIGHTS + a] = site.land.height(x, z);
    }
  }
  return heights;
}

/** How wide a land has to be for its squares to be seen from so far that they need a coarser step, and how large that is, both in meters. */
const WIDE = 440;
const STEP = 0.25;

export function makeSquare({ i, j }: SquareOrder, site: Site): SquareMade {
  const seed = ((i * 73856093) ^ (j * 19349663)) >>> 0;
  const paint = site.paints.square(i, j, 0);
  const near = landLook(site, paint, seed, {
    lockRim: true,
    levels: [DOORSTEP],
  });
  const look =
    site.plan.size > WIDE ? { ...near, ...farther(near, STEP) } : near;
  return {
    record: { type: "square", i, j, look, heights: heightsOf(site, i, j) },
    uses: farUses(paint.placed),
    parts: site.newParts(),
  };
}

export interface WaterOrder {
  readonly type: "water";
  readonly number: number;
}

/** Puts all sheets of a water together. They are one paint. */
function sheetOf(site: Site, waters: readonly Water[]): WaterSheet {
  const all = (of: (water: Water) => ArrayLike<number>): Float32Array =>
    Float32Array.from(waters.flatMap((water) => Array.from(of(water))));
  const positions = all(({ mesh }) => mesh.positions);
  let first = 0;
  const index = waters.flatMap(({ mesh }) => {
    const own = mesh.index.map((corner) => corner + first);
    first += mesh.positions.length / 3;
    return own;
  });
  const box = new Box();
  box.holdAll(positions);
  const { low, high } = box;
  const { a } = site.land.regions(
    (low[0] + high[0]) * 0.5,
    (low[2] + high[2]) * 0.5,
  );
  return {
    positions,
    normals: all(({ mesh }) => mesh.normals),
    index: indexOf(index, first),
    depth: all(({ depth }) => depth),
    openness: all(({ ao }) => ao),
    bank: all(({ bank }) => bank),
    falling: all(({ mix }) => mix),
    flow: all(({ flow }) => flow),
    palette: regionPalette(site.plan, a),
    low,
    high,
  };
}

export function makeWater({ number }: WaterOrder, site: Site): WaterRecord {
  const body = site.paints.waters[number];
  if (body === undefined) throw new Error(`There is no water ${number}.`);
  const { water, paint } = body.paint();
  return {
    type: "water",
    number,
    sheet: sheetOf(
      site,
      water.filter(({ mesh }) => mesh.index.length > 0),
    ),
    look: landLook(site, paint, 400 + number, {}),
  };
}

export interface HillsOrder {
  readonly type: "hills";
}

export const makeHills = (_: HillsOrder, site: Site): HillsRecord => ({
  type: "hills",
  look: landLook(site, site.paints.hills(), hashOf("hills"), {}),
});
