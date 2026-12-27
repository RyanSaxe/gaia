// Makes what grows on the ground: the cells of one tile, and the surfaces of all of
// them in one. And the woods past the edge of the land, where nobody walks.

import { type Paint, PER_MARK } from "@gaia/forms";
import {
  Box,
  DOORSTEP,
  FAR,
  type Packing,
  type PackedBag,
  type Shaping,
  cellColors,
  colored,
  packMarks,
  tiled,
  usualRadius,
} from "@gaia/pieces";
import { type LaidRecord, laid } from "../laid.ts";
import { COVER, type CoverRecord } from "../records.ts";
import { lookOf } from "./looks.ts";
import { DAYLIGHT, type NewPart, type Site } from "./site.ts";

export interface CoverCell {
  readonly i: number;
  readonly j: number;
  /** Its middle. */
  readonly x: number;
  readonly z: number;
}

export interface CoverOrder {
  readonly type: "cover";
  /** The cell of the land they lie in. */
  readonly i: number;
  readonly j: number;
  readonly cells: readonly CoverCell[];
}

export interface CoverMade {
  /** Without a tile where nothing has a surface. */
  readonly records: readonly LaidRecord[];
  readonly parts: readonly NewPart[];
}

/** Cells are joined into tiles, so all have the same levels. Paths and beds lie on the ground, so their height counts six times, and the stones of a path may grow together. */
const SHAPING: Shaping = {
  isStill: true,
  lockRim: true,
  keepsAll: true,
  levels: [DOORSTEP, ...FAR],
  ramps: DAYLIGHT,
  flat: 6,
  gaps: true,
};

function coverOf({ i, j, x, z }: CoverCell, site: Site): CoverRecord {
  const paint = site.paints.cell({ x, z, size: COVER, detail: 1 });
  const { look } = lookOf([paint], {
    packing: {
      body: "thing",
      seed: ((i * 83492791) ^ (j * 297121507)) >>> 0,
      factsFor: site.factsFor,
      gathering: "cover",
      isNearOnly: true,
      isJoined: true,
    },
    shaping: SHAPING,
    dress: (skins) => skins.map((skin) => colored(skin, site.blendAt)),
  });
  const colors = cellColors(x, z, COVER, site.blendAt);
  return { type: "cover", i, j, x, z, colors, look };
}

export const makeCover = ({ i, j, cells }: CoverOrder, site: Site): CoverMade =>
  site.ground(["cover", i, j, cells], () => coversOf(i, j, cells, site));

function coversOf(
  i: number,
  j: number,
  cells: readonly CoverCell[],
  site: Site,
): CoverMade {
  const covers = cells.map((cell) => coverOf(cell, site));
  const looks = covers.map(({ look }) => look);
  const { surfaces, rest } = tiled(looks);
  const box = new Box();
  for (const { shapes, low, high } of looks) {
    if (shapes.length === 0) continue;
    box.hold(...low);
    box.hold(...high);
  }
  return {
    records: [
      ...covers.map((cover, k) =>
        laid({ ...cover, look: { ...cover.look, ...rest[k] } }),
      ),
      ...(surfaces.length > 0
        ? [
            laid({
              type: "tile",
              i,
              j,
              cells: cells.map((cell) => [cell.i, cell.j]),
              low: box.low,
              high: box.high,
              surfaces,
            }),
          ]
        : []),
    ],
    parts: site.justUsed(),
  };
}

export interface WoodsOrder {
  readonly type: "woods";
}

/** The side of a tile of its surfaces, in meters. */
const TILE = 128;
/** The canopy is cut into so many slices round the middle, so the page can leave out those behind it. */
const SLICES = 12;

function slicesOf({ bags }: Paint): PackedBag[] {
  const { numbers } = bags.far;
  const slices = Array.from({ length: SLICES }, (): number[] => []);
  for (let o = 0; o < numbers.length; o += PER_MARK) {
    const turn = Math.atan2(numbers[o + 2] as number, numbers[o] as number);
    const slice = Math.floor(((turn + Math.PI) / (Math.PI * 2)) * SLICES);
    const own = slices[Math.min(SLICES - 1, Math.max(0, slice))] as number[];
    for (let k = 0; k < PER_MARK; k++) own.push(numbers[o + k] as number);
  }
  return slices
    .filter((own) => own.length > 0)
    .map((own) => {
      const strokes = {
        count: own.length / PER_MARK,
        numbers: Float32Array.from(own),
      };
      return {
        radius: usualRadius(strokes),
        near: packMarks(strokes, { by: "reach" }),
      };
    });
}

export function makeWoods(_: WoodsOrder, site: Site): LaidRecord {
  const paint = site.paints.farWoods();
  const packing: Packing = {
    body: "thing",
    seed: site.plan.seed,
    factsFor: site.factsFor,
    isNearOnly: true,
    isJoined: true,
    tile: TILE,
  };
  const { look } = lookOf([paint], {
    keep: site.keep,
    packing,
    shaping: { isStill: true },
  });
  const { far: _far, ...bags } = look.bags;
  return laid({
    type: "woods",
    look: { ...look, bags },
    canopy: slicesOf(paint),
  });
}
