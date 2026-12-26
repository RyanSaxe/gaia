// What can be seen in one picture. Whoever culls makes this list, and everybody who
// draws goes by it, so nobody culls again.

/** Things of one build. */
export interface Group {
  /** The build's name. */
  readonly build: string;
  readonly kind: string;
  /** Where their stands lie in `Seen.stands`, one after another. */
  readonly first: number;
  readonly count: number;
  /** For each its number in the record of the land, by which work can be kept from picture to picture. */
  readonly things: ArrayLike<number>;
  /** For each 1 when the cell it stands in already draws some of it, and else 0. */
  readonly shared: ArrayLike<number>;
  /** Meters from the eye to the middle of the nearest and of the farthest, and the scale of the largest. By these the whole group gets its form, so they also count what is hidden behind a hill or a house. Or the others would change when one of them is hidden. */
  readonly nearest: number;
  readonly farthest: number;
  readonly largest: number;
}

/** A piece that lies in the world's own meters. */
export interface Piece {
  /** Its name in the files, such as `square 3,-1`. */
  readonly name: string;
  readonly kind:
    | "square"
    | "cover"
    | "tile"
    | "yard"
    | "water"
    | "hills"
    | "woods";
  /** Meters over the ground from the eye to the middle of its ball, and to the edge of it. */
  readonly middle: number;
  readonly edge: number;
  /** Whether the cell it lies in already draws some of it. */
  readonly isShared: boolean;
}

/** A cell of the land that is drawn as a whole. */
export interface Cell {
  /** Where it starts, in cells. */
  readonly i: number;
  readonly j: number;
  /** Meters over the ground to its nearest edge. */
  readonly edge: number;
  /** Whether it is so near that its things are still drawn one by one. Then it only adds the marks that come in while those of the things go out. */
  readonly isEarly: boolean;
}

export interface Seen {
  /** `PER_STAND` numbers for each stand, also on the chip. */
  readonly stands: Float32Array;
  readonly buffer: WebGLBuffer;
  /** Things that are drawn one by one. The nearest build comes first. */
  readonly near: readonly Group[];
  /** Things in cells that are drawn as a whole. Only what those cells don't have is drawn of them: surfaces of their own and soft marks. */
  readonly far: readonly Group[];
  /** Trees in such cells whose limbs may be seen. */
  readonly limbs: readonly Group[];
  /** The nearest comes first. */
  readonly pieces: readonly Piece[];
  readonly cells: readonly Cell[];
}
