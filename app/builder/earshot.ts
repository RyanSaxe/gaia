// What the ear needs to know of a painted world: what lies under foot, how closed the
// crowns are overhead, how well the land is kept, how far it opens, and where all that
// can be heard stands. The builder works it out once, and the page only looks it up.

/** The file it lies in, which holds nothing else. */
export const EARSHOT = "earshot";

/** Numbers from 0 to 255 over the whole land, row by row along x, `step` meters apart. The first lies at the north-west corner. */
export interface Sheet {
  readonly step: number;
  /** How many there are along each side. */
  readonly side: number;
  /** A few more than `side` times `side`, since records are kept by fours. */
  readonly data: Uint8Array;
}

export interface EarshotRecord {
  readonly type: "earshot";
  /** Half the width of the land in meters. */
  readonly half: number;
  /** What a foot comes down on, as its place in `UNDERFOOT`. */
  readonly under: Sheet;
  /** 0 open sky to 255 closed crowns, 0 ruined land to 255 thriving, and how much depends on what stands there. */
  readonly crowns: Sheet;
  readonly health: Sheet;
  readonly weight: Sheet;
  /** How far the land opens, and where to: 256 steps clockwise from north. */
  readonly open: Sheet;
  readonly toward: Sheet;
  /** All that stands or runs in the world, each as a few numbers in turn (`WIDE`). */
  readonly lists: EarshotLists;
}

export interface EarshotLists {
  /** x, z and how much depends on it, from 0 to 1, of houses and landmarks. */
  readonly houses: Float32Array;
  /** x, z, the reach of the crown in meters, and how whole the tree is, from 0 to 1. */
  readonly trees: Float32Array;
  /** x and z of points along running water, along still water and along the sea. */
  readonly brooks: Float32Array;
  readonly shores: Float32Array;
  readonly coast: Float32Array;
  /** x and z of garden gates. */
  readonly gates: Float32Array;
}
/** How many numbers tell of one. */
export const WIDE = {
  houses: 3,
  trees: 4,
  brooks: 2,
  shores: 2,
  coast: 2,
  gates: 2,
} as const satisfies Record<keyof EarshotLists, number>;
