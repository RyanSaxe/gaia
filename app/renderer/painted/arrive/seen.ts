// What the painter looks at: a small picture of a place, with what every spot of it
// is and how far off.

/** What a spot belongs to. The painter lays the sky before the land, and the land before what stands on it. */
export const KINDS = [
  "air",
  "afar",
  "house",
  "tree",
  "ground",
  "way",
  "beds",
] as const;
export type SpotKind = (typeof KINDS)[number];

/** What something built is made of. Red is a roof, or a shutter. White is plaster, or a frame. */
export const MATERIALS = [
  "other",
  "wall",
  "red",
  "wood",
  "glass",
  "white",
  "stone",
  "bright",
] as const;
export type Material = (typeof MATERIALS)[number];

/** Every list has its spots row after row from the upper left. */
export interface Seen {
  readonly width: number;
  readonly height: number;
  /** Red, green and blue from 0 to 1. */
  readonly colors: Float32Array;
  /** By their number in `KINDS`. */
  readonly kinds: Uint8Array;
  /** In meters. The sky may be infinitely far. */
  readonly distances: Float32Array;
  /** By their number in `MATERIALS`. With them the painter knows beams, windows and doors, without them he paints a house by its colors alone. */
  readonly materials?: Uint8Array;
}
