// The order in which a picture is drawn on a film.

import type { Film } from "../gl/film.ts";
import type { Vec3 } from "@gaia/numbers";
import type { Pyramid } from "../seen/pyramid.ts";
import type { Drawn, Frame } from "./frame.ts";

export interface Exposure {
  readonly film: Film;
  readonly drawers: readonly Drawn[];
  /** Finds what is hidden, where so much stands that it pays. It has the size of the camera's film, and `frame` knows its `info`. */
  readonly pyramid?: Pyramid;
  /** Draws what lies behind everything. Without it the film stays empty there. */
  readonly sky?: () => void;
  /** The color of an empty film, or black. */
  readonly empty?: Vec3;
}

/** Draws one picture. How it is lit is in `frame`, so its shadows are made by then. */
export function expose(
  frame: Frame,
  { film, drawers, pyramid, sky, empty }: Exposure,
): void {
  const { width, height } = frame.camera.film;
  film.open();
  pyramid?.make(() => {
    for (const drawer of drawers) drawer.hide?.(frame);
  });
  film.begin(width, height, empty);
  for (const drawer of drawers) drawer.draw(frame);
  if (sky) film.atHorizon(sky);
  for (const drawer of drawers) drawer.blend?.(frame);
  film.close();
}
