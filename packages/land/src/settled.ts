// Keeps the ground of a land as it was when the land is measured again.
//
// What is measured in one place reaches far: a hill is smoothed over a hundred meters.
// So a new piece of land at the rim moved every height inside by less than a hair, and
// then every house stood on other ground and had to be painted again. A value that is
// as good as the one before stays that one, to the last digit.

import type { LandRasters, Plan } from "@gaia/plan";
import type { CareMap } from "./care.ts";
import type { CalmMaps } from "./relief/calm.ts";
import type { Floor } from "./relief/floors.ts";
import { type Treads, piecesOf } from "./relief/treads.ts";
import type { PaletteRasters } from "./relief/regions.ts";

/** How far a value may be off and still stay: a millimeter, and a thousandth of a share. It can't be more. Where hills are cut into terraces the ground moves by up to ten times as much, and beside a value that is new one would see a crease. */
const HAIR = 0.001;
/** The same for the level of a floor, in meters. Its banks take that up over many meters, and from floor to floor small shifts travel far. */
const LEVEL = 0.02;
/** By how much of itself the voice of the land may be off. */
const VOICE = 0.25;

type Table = Float64Array | Float32Array;

/** The tables of a measured land by their names, each a square raster round the middle of the land. */
export interface Settled {
  /** The width that the land had at first, on which every raster rests. */
  readonly drawn: number;
  readonly tables: Readonly<Record<string, Table>>;
  readonly floors: readonly Floor[];
  readonly treads: Treads;
  /** How loudly the land itself speaks among what stands on it (`CareMap`). */
  readonly voice: number;
}

type Tables = readonly (readonly [
  name: string,
  table: Table,
  within: number,
])[];

const ofRasters = ({ base, toWater, landforms }: LandRasters): Tables => [
  ["base", base, HAIR],
  ["water", toWater, HAIR],
  ...landforms.map(({ name, share }) => [`form ${name}`, share, HAIR] as const),
];
const ofCalm = ({ near, feet }: CalmMaps): Tables => [
  ["near", near, HAIR],
  ["feet", feet, HAIR],
];
const ofPalettes = ({ shares, toHouses }: PaletteRasters): Tables => [
  ["houses", toHouses, HAIR],
  ...shares.flatMap(({ name, wide, broad }) => [
    [`wide ${name}`, wide, HAIR] as const,
    [`broad ${name}`, broad, HAIR] as const,
  ]),
];
const ofCare = ({ quality }: CareMap): Tables => [["quality", quality, HAIR]];

type Widths = Pick<Plan, "size" | "drawn">;

/** All that has to be remembered of a measured land. */
export const settledOf = (
  { size, drawn = size }: Widths,
  held: {
    readonly rasters: LandRasters;
    readonly calm: CalmMaps;
    readonly floors: readonly Floor[];
    readonly treads: Treads;
    readonly palettes: PaletteRasters;
    readonly care: CareMap;
  },
): Settled => ({
  drawn,
  tables: Object.fromEntries([
    ...ofRasters(held.rasters),
    ...ofCalm(held.calm),
    ...ofPalettes(held.palettes),
    ...ofCare(held.care),
  ]),
  floors: held.floors,
  treads: held.treads,
  voice: held.care.voice,
});

/** The older value if the newer one is as good. */
const settledTo = (
  now: number,
  had: number | undefined,
  within = HAIR,
): number => (had !== undefined && Math.abs(now - had) <= within ? had : now);

const spotOf = ({ x, z, radius, sin, cos }: Floor): string =>
  [x, z, radius, sin, cos].join();

/** The floors as they lay before, wherever they lie in the same spots and as high. */
function settledFloors(
  made: readonly Floor[],
  before: readonly Floor[],
): readonly Floor[] {
  const lain = new Map(before.map((floor) => [spotOf(floor), floor]));
  return made.map((floor) => {
    const old = lain.get(spotOf(floor));
    return {
      ...floor,
      height: settledTo(floor.height, old?.height, LEVEL),
      ...(floor.round && {
        round: floor.round.map((h, k) => settledTo(h, old?.round?.[k], LEVEL)),
      }),
    };
  });
}

/** The same for each piece of a way, by where it lies. */
function settledTreads(made: Treads, before: Treads): Treads {
  const seen = new Map<string, number>();
  const keyOf = (spot: string): string => {
    const n = seen.get(spot) ?? 0;
    seen.set(spot, n + 1);
    return n === 0 ? spot : `${spot}#${n}`;
  };
  const lain = new Map(
    piecesOf(before).map((piece) => [keyOf(piece.spot), piece.heights]),
  );
  seen.clear();
  for (const { spot, heights } of piecesOf(made)) {
    const old = lain.get(keyOf(spot));
    heights.forEach((h, k) => {
      heights[k] = settledTo(h, old?.[k]);
    });
  }
  return made;
}

/** Puts the values of an older raster into a newer one wherever they are as good. The newer one may be wider, by as many cells on each side. */
function settle(now: Table, before: Table, within: number): void {
  const [n, m] = [Math.sqrt(now.length), Math.sqrt(before.length)];
  const won = (n - m) / 2;
  if (won < 0 || !Number.isInteger(won)) return;
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < m; i++) {
      const at = (j + won) * n + i + won;
      now[at] = settledTo(now[at] as number, before[j * m + i], within);
    }
  }
}

/** Settles each part of a land as soon as it is measured, since the next rests on it. */
export interface Settling {
  readonly rasters: (made: LandRasters) => LandRasters;
  readonly calm: (made: CalmMaps) => CalmMaps;
  readonly floors: (made: readonly Floor[]) => readonly Floor[];
  readonly treads: (made: Treads) => Treads;
  readonly palettes: (made: PaletteRasters) => PaletteRasters;
  readonly voice: (made: number) => number;
  readonly care: (made: CareMap) => CareMap;
}

/** Nothing is settled without a land from before, or if its rasters rest on another width. */
export function settledIn(
  { size, drawn = size }: Widths,
  before: Settled | undefined,
): Settling {
  const same = before?.drawn === drawn ? before : undefined;
  const by =
    <Made>(of: (made: Made) => Tables) =>
    (made: Made): Made => {
      for (const [name, table, within] of of(made)) {
        const old = same?.tables[name];
        if (old !== undefined) settle(table, old, within);
      }
      return made;
    };
  return {
    rasters: by(ofRasters),
    calm: by(ofCalm),
    floors: (made) => (same ? settledFloors(made, same.floors) : made),
    treads: (made) => (same ? settledTreads(made, same.treads) : made),
    palettes: by(ofPalettes),
    voice: (made) => settledTo(made, same?.voice, VOICE * made),
    care: by(ofCare),
  };
}
