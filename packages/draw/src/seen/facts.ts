// What has to be known of a world to tell what of it can be seen. It is little, so it
// is known of the whole world at once, whatever else of it is loaded.

import type { Block } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import type { Stand } from "@gaia/pieces";
import type { Cell, Piece } from "../view/seen.ts";

/** The least box that holds something, in the world's own meters. */
export interface Bounds {
  readonly low: Vec3;
  readonly high: Vec3;
}

/** One build. Its meters are those of a thing of scale 1. */
export interface BuildFacts {
  readonly name: string;
  readonly kind: string;
  /** How far it reaches from the upright line through its foot, and how high. */
  readonly radius: number;
  readonly height: number;
  /** Which way its front looks. */
  readonly front: number;
  /** Whether it has surfaces that no cell draws for it. */
  readonly hasSurfaces: boolean;
  /** Whether it has soft marks, such as smoke and stains. No cell draws those. */
  readonly hasSoft: boolean;
  /** How far its limbs reach and how high, if it has any. */
  readonly limbs?: { readonly radius: number; readonly height: number };
  /** Its walls. What lies behind them is hidden. */
  readonly walls: readonly Block[];
}

/** A piece that lies in the world's own meters. */
export interface PieceFacts extends Pick<Piece, "name" | "kind"> {
  readonly bounds: Bounds;
  /** The cell that draws some of it from afar, if one does. */
  readonly cell?: Pick<Cell, "i" | "j">;
}

/** A cell of the land that can be drawn as a whole. */
export interface CellFacts extends Pick<Cell, "i" | "j"> {
  readonly bounds: Bounds;
  /** Whether it draws parts of yards, of the ground and of things that are neither trees nor beds. */
  readonly hasRest: boolean;
}

export interface SceneFacts {
  /** Meters along each side of the land, whose middle is at (0, 0). */
  readonly size: number;
  /** Meters along each side of a cell. */
  readonly cell: number;
  /** How high the ground lies, and NaN where nobody knows. It is asked thousands of times for a picture. */
  readonly height: (x: number, z: number) => number;
  readonly things: readonly {
    readonly build: string;
    readonly stand: Stand;
  }[];
  readonly builds: readonly BuildFacts[];
  readonly pieces: readonly PieceFacts[];
  readonly cells: readonly CellFacts[];
}

/** Kinds that a cell draws all at once, since they have the same clumps before. Of all else some of the marks come from the cell while it is still near. */
export const isWithCell = (kind: string): boolean =>
  kind === "tree" || kind === "flowers";

export const isHouse = (kind: string): boolean =>
  kind === "home" || kind === "landmark";
