// Pictures of the world that are no part of a walk, such as that of the map.

import type { Eye, Lens, Lighting, Opening, Strip } from "@gaia/draw";

/** A picture that somebody wants to have. */
export interface PictureOrder {
  readonly eye: Eye;
  readonly lens: Pick<Lens, "near" | "upright">;
  /** The size of what one gets, and how many pixels are drawn each way for one of it. */
  readonly width: number;
  readonly height: number;
  readonly fine: number;
  readonly hour: number;
  /** How thick the air is. Without it, it is that of the place and the hour. */
  readonly air?: number;
  /** For whose place it is lit: its colors, its homes and the shadows round it. */
  readonly about: { readonly x: number; readonly z: number };
  /** Asks for a second picture of the same that is bare (`Frame.isBare`). It comes after the other. */
  readonly isBareToo?: boolean;
}
/** A strip of the picture, or of the bare one. */
export interface PictureStrip extends Strip {
  readonly isBare: boolean;
}

/** Meters up to which a picture reaches. */
export const FAR = 20_000;
/** The moment at which leaves are held in a picture, in seconds. */
export const STILL = 2;
/** The most pixels to a side of a part. */
const PART = 1200;

const cuts = (long: number): number[] =>
  Array.from({ length: Math.ceil(long / PART) }, (_, i) => i * PART);

/** Cuts a picture into parts. Each begins at an even pixel from the left and from below, as the chip chooses for two by two of them how fine it reads a brush. */
export const partsOf = ({
  width,
  height,
}: Pick<Lens, "height" | "width">): Opening[] =>
  cuts(height).flatMap((below) =>
    cuts(width).map((x) => {
      const high = Math.min(PART, height - below);
      const wide = Math.min(PART, width - x);
      return { x, y: height - below - high, width: wide, height: high };
    }),
  );

/** The same light in air of another thickness. */
export const withAir = (lit: Lighting, air: number): Lighting => ({
  ...lit,
  values: { ...lit.values, uAirK: air },
});
