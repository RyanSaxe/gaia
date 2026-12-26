// The painted pictures that the start room is put together from. Each shows a part of
// the wall in full light. The light of the hour is laid over them.

import canvasPicture from "./assets/canvas.webp";
import canvasShade from "./assets/canvas-shade.webp";
import framePicture from "./assets/frame.webp";
import frameShade from "./assets/frame-shade.webp";
import brushesPicture from "../arrive/room/assets/brushes.webp";
import brushesShade from "../arrive/room/assets/brushes-shade.webp";
import slimLight from "./assets/light-slim.webp";
import wideLight from "./assets/light-wide.webp";
import nearPicture from "./assets/near.webp";
import tubesPicture from "../arrive/room/assets/tubes.webp";
import tubesShade from "../arrive/room/assets/tubes-shade.webp";
import primedPicture from "./assets/primed.webp";
import slatePicture from "./assets/slate.webp";
import slateShade from "./assets/slate-shade.webp";
import wallPicture from "./assets/wall.webp";
import {
  type Lantern,
  bringLantern,
  pictureAt,
  shineAt,
} from "../arrive/room/lantern.ts";
import type { Shine } from "../arrive/room/light.ts";
import type { Daylight } from "./walls.ts";

const URLS = {
  wall: wallPicture,
  near: nearPicture,
  /** A canvas that somebody left before anything was painted on it. */
  primed: primedPicture,
  frame: framePicture,
  frameShade,
  canvas: canvasPicture,
  canvasShade,
  slate: slatePicture,
  slateShade,
  brushes: brushesPicture,
  brushesShade,
  tubes: tubesPicture,
  tubesShade,
} as const;
export type PictureName = keyof typeof URLS;
export type Pictures = Readonly<Record<PictureName, HTMLImageElement>>;

export async function bringPictures(): Promise<Pictures> {
  const all = await Promise.all(
    Object.entries(URLS).map(
      async ([name, url]) => [name, await pictureAt(url)] as const,
    ),
  );
  return Object.fromEntries(all) as Pictures;
}

const LIGHTS: Readonly<Record<Daylight, string>> = {
  wide: wideLight,
  slim: slimLight,
};
/** What the start room is lit by. */
export interface Lamps {
  readonly windows: Readonly<Record<Daylight, Shine>>;
  readonly lantern: Lantern;
}
export async function bringLamps(): Promise<Lamps> {
  const [wide, slim, lantern] = await Promise.all([
    shineAt(LIGHTS.wide),
    shineAt(LIGHTS.slim),
    bringLantern(),
  ]);
  return { windows: { wide, slim }, lantern };
}
