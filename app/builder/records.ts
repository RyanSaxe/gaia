// What the files of a painted world hold: one record for each piece, plain data
// with typed arrays in it. The builder writes them and the page reads them.

import type { Bag, Block, Lamp, Post } from "@gaia/forms";
import type {
  LandMaps,
  LandPlan,
  LandTables,
  Start,
  Deck,
  YardShape,
} from "@gaia/land";
import type { Vec3 } from "@gaia/numbers";
import type {
  CellClumps,
  CellColors,
  ClumpSet,
  Look,
  PackedBag,
  PackedMarks,
  Shapes,
  Stand,
  TileSurface,
  UsedClumps,
  WaterSheet,
} from "@gaia/pieces";
import type { EarshotRecord } from "./earshot.ts";

/** Where everything stands. */
export interface LandRecord extends LandMaps {
  readonly type: "land";
  /** What the land was laid out by, and what was measured of it. `landWith` takes both. */
  readonly plan: LandPlan;
  readonly tables: LandTables;
  readonly things: readonly {
    /** The entity it stands for. */
    readonly id: string;
    readonly build: string;
    readonly stand: Stand;
  }[];
  readonly index: RecordIndex;
  readonly yards: readonly YardShape[];
  /** What ways pass over water on: boards, and rows of stones. */
  readonly decks: readonly Deck[];
  /** Where a person first stands. */
  readonly start: Start;
}

/** Where the records lie that hold something to draw. Each of them is zipped by itself, one after another: in `land.*` those that the page reads before it opens, and in `close.*` those that it only reads when a person comes near. So it can read any of them alone. */
export interface RecordIndex {
  readonly files: readonly string[];
  /** The name of each record (`nameOfRecord`). */
  readonly names: readonly string[];
  /** Six numbers for each name: its file, its first byte there, how many bytes it has there, how many its arrays have, and two that make its print. */
  readonly places: Uint32Array;
}
/** How many numbers tell of one record. */
export const PLACE = 6;

/**
 * Tells whether a record is the same in two worlds. It is taken over all that is in it, with the shared parts by their
 * names, since their numbers move with every new part. That of a cell covers its finer clumps too.
 */
export type Print = readonly [number, number];

/** One build of the plan. It is drawn wherever a thing with its name stands. */
export interface ThingRecord {
  readonly type: "thing";
  readonly build: string;
  readonly kind: string;
  readonly radius: number;
  readonly height: number;
  /** The height up to which it leans with its slope, if it does not do so as a whole. */
  readonly drape?: number;
  /** Which way its front looks. */
  readonly front: number;
  readonly look: Look;
  /** Whether its near marks, which are in a file of their own, have soft ones among them. Those are seen from farther off. */
  readonly isSoftNear: boolean;
  readonly solids: readonly (Post | Block)[];
  readonly lamps: readonly Lamp[];
  /** Local-space chimney or flue mouths that emit smoke when inhabited. */
  readonly chimneys?: readonly Vec3[];
}

/** The marks of a tree as they were painted. They are only wanted close to it. */
export interface NearRecord {
  readonly type: "near";
  readonly build: string;
  readonly bags: Look["bags"];
}

/** The two lists of a cell: the fine one is drawn from 112 m on, the coarse one from 225 m on. */
export const RANGES = { fine: 112, coarse: 225 } as const;
export type Range = keyof typeof RANGES;

/** Clumps of a tree or a bed. Those for a range are drawn by the cells it stands in, which only name them. */
export interface ClumpsRecord extends ClumpSet {
  readonly type: "clumps";
  readonly build: string;
  readonly range: Range | "own";
  /** Where a tree's own clumps lie in it. It is drawn by them when it is seen from some way off. */
  readonly uses?: UsedClumps;
}

/** One square of the ground, in the world's own meters. */
export interface SquareRecord {
  readonly type: "square";
  readonly i: number;
  readonly j: number;
  readonly look: Look;
  /** Heights to walk on, `HEIGHTS` points along each side, z after z. */
  readonly heights: Float32Array;
}
export const HEIGHTS = 65;

export interface WaterRecord {
  readonly type: "water";
  readonly number: number;
  readonly sheet: WaterSheet;
  /** What is painted on it and in it. */
  readonly look: Look;
}

/** The hills past the edge, and a coarse underlay for the whole land. */
export interface HillsRecord {
  readonly type: "hills";
  readonly look: Look;
}

/** One yard: its edges, beds and signs, in the world's own meters. */
export interface YardRecord {
  readonly type: "yard";
  /** The entity it belongs to. */
  readonly id: string;
  /** Its middle, and how far it reaches from there. */
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly look: Look;
  readonly solids: readonly Post[];
}

/** What grows on 32 meters of ground, and the ways through it. */
export interface CoverRecord {
  readonly type: "cover";
  readonly i: number;
  readonly j: number;
  /** Its middle. */
  readonly x: number;
  readonly z: number;
  readonly colors: CellColors;
  /** Most of its surfaces lie in its tile. */
  readonly look: Look;
}

/** Meters along the side of a cell of ground cover. Four of them make a tile. */
export const COVER = 32;

/** The surfaces of some cells of ground cover in one. */
export interface TileRecord {
  readonly type: "tile";
  /** The cell of the land it lies in. */
  readonly i: number;
  readonly j: number;
  readonly cells: readonly (readonly [i: number, j: number])[];
  /** The box of all cells that have a surface in it. */
  readonly low: Vec3;
  readonly high: Vec3;
  readonly surfaces: readonly TileSurface[];
}

/** The woods and meadows past the edge of the land. They lie in no region, so nothing tells their palette. */
export interface WoodsRecord {
  readonly type: "woods";
  readonly look: Look;
  /** The marks of its canopy, in slices round the middle of the land. */
  readonly canopy: readonly PackedBag[];
}

/** All that stands in one cell of the land, for afar. */
export interface CellRecord {
  readonly type: "cell";
  /** The box of all places in it: corners of wood, middles of marks and of parts. Those reach up to two meters past it. */
  readonly low: Vec3;
  readonly high: Vec3;
  /** It starts at (i, j) times `CELL` meters. */
  readonly i: number;
  readonly j: number;
  readonly colors: CellColors;
  /** Marks that belong to no part. */
  readonly bags: Partial<Record<Bag, PackedMarks>>;
  /** The wood of its trees. */
  readonly wood: Shapes;
  /** Its coarse list. */
  readonly clumps?: CellClumps;
}
export const CELL = 64;

/** The fine list of a cell. */
export interface FineRecord {
  readonly type: "fine";
  readonly i: number;
  readonly j: number;
  readonly clumps: CellClumps;
}

/** The shared parts that all placements name by number. */
export interface PartsRecord {
  readonly type: "parts";
  /** Their names, in the order of their numbers. */
  readonly ids: readonly string[];
  readonly marks: Uint32Array;
  readonly heads: Float32Array;
}

export type WorldRecord =
  | CellRecord
  | ClumpsRecord
  | CoverRecord
  | EarshotRecord
  | FineRecord
  | NearRecord
  | ThingRecord
  | TileRecord
  | WoodsRecord
  | SquareRecord
  | WaterRecord
  | HillsRecord
  | LandRecord
  | PartsRecord
  | YardRecord;
