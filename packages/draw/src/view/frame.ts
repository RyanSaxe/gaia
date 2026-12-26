// The three things that everybody who draws the world agrees on: the picture that is
// being made, the slice of a shadow map that is, and what each of them can be asked.

import type { Vec3 } from "@gaia/numbers";
import type { Program, Value, Values } from "../gl/program.ts";
import { type Camera, type Planes, planesOf } from "./camera.ts";
import type { Seen } from "./seen.ts";

/** What the text of the light asks for and is the same for a whole picture. Whoever draws sets the rest for each draw: `uShadowOn` (1 in reach of the shadow maps, 0.5 past them, 0 to cast), `uBias` and `uGouache`. */
export type LightValues = Readonly<
  Record<
    | "uSun"
    | "uBeam"
    | "uDull"
    | "uGlow"
    | "uGlowAt"
    | "uAmb"
    | "uFill"
    | "uSteps"
    | "uAir"
    | "uAirK"
    | "uAirTop"
    | "uVeil"
    | "uSkyLow"
    | "uSkyMid"
    | "uSkyHigh"
    | "uRows"
    | "uDrySpan"
    | "uPalMapInfo"
    | "uCloudInfo"
    | "uGlade"
    | "uGladeW"
    | "uLampPlan"
    | "uSoft"
    | "uTurn"
    | "uShadowM"
    | "uShadowMB"
    | "uShadeSpanAt",
    Value
  >
>;

/** What a picture and a shadow map have in common. */
interface View {
  /** Where it is seen from: the eye, or a place far off toward the sun. */
  readonly from: Vec3;
  readonly planes: Planes;
  /** What the shared shader text asks for: `Program.use` takes it. A picture never changes it once it is made. */
  readonly values: Values;
  readonly seen: Seen;
}

/** One picture. */
export interface Frame extends View {
  readonly camera: Camera;
  /** The clock of the wind, in seconds. */
  readonly time: number;
  /** Meters from the eye up to which something may lie in the shadow of the shadow maps. */
  readonly shaded: number;
  /** Without the marks of things and all that is strewn over the land, so that one sees what crowns and bushes hide. What is built of surfaces stays, and so does what a piece of land is painted with. */
  readonly isBare: boolean;
  /** With what comes and goes with whoever walks. Without it a world always looks the same from a place, whatever was loaded. */
  readonly hasNear: boolean;
  /** Shows what part of a building each pixel is and how it faces, in the place of colors (`PARTS`). Only `Surfaces` can. */
  readonly isOfParts: boolean;
}

/** What is left out of a picture. Usually nothing is. */
type LeftOut = Partial<Pick<Frame, "hasNear" | "isBare" | "isOfParts">>;

/** What is cast into a shadow map in one go. A map is made of several, so that no picture has to wait for all of it. */
export interface Slice extends View {
  /** Texels of the map for each meter. */
  readonly pixels: number;
}

/**
 * Somebody who draws a part of the world. Each call finds the usual state and leaves
 * it behind: depth is tested and written, nothing is blended or let through by its
 * alpha, both sides of a face are drawn, and no vertex array is bound. Whoever calls
 * has bound the target, and has turned its colors off for `hide` and `cast`.
 */
export interface Drawn {
  /** All it may draw with, so that they can be prepared before the first picture. */
  readonly programs: readonly Program[];
  /** Draws what is solid. */
  draw(frame: Frame): void;
  /** Blends over all that is solid and over the sky, one after the other in the order of the drawers. */
  blend?(frame: Frame): void;
  /** Draws the depth alone of whatever is large enough to hide other things. */
  hide?(frame: Frame): void;
  /** Draws the depth of what casts shadows, seen from the sun. */
  cast?(slice: Slice): void;
  /** Gives the chip back everything it holds. */
  drop(): void;
}

/** How far a ball of one meter reaches past its middle, to the side and upward, in the measure by which a shader tells what lies beside the picture. The narrower the view, the farther. */
const reachOf = (matrix: Float32Array): Value =>
  [0, 1].map((row) =>
    Math.hypot(1, ...[0, 4, 8].map((column) => matrix[column + row] as number)),
  );

const valuesOf = (
  matrix: Float32Array,
  from: Vec3,
  pixels: number,
  time: number,
): Values => ({
  uViewProj: matrix,
  uReach: reachOf(matrix),
  uEye: from,
  uPx: pixels,
  uTime: time,
});

/** Where a film begins in the whole picture, in pixels from its lower left, as shaders count them. */
const filmAt = ({ film, lens }: Camera): Value => [
  film.x,
  lens.height - film.y - film.height,
];

/** A picture of what a camera sees. `more` is for what only some programs ask for. */
export const frameOf = (
  camera: Camera,
  {
    time,
    shaded,
    seen,
    isBare = false,
    hasNear = true,
    isOfParts = false,
  }: LeftOut & Pick<Frame, "seen" | "shaded" | "time">,
  light: LightValues,
  more: Values = {},
): Frame => ({
  camera,
  from: camera.eye.at,
  planes: camera.planes,
  time,
  shaded,
  seen,
  isBare,
  hasNear,
  isOfParts,
  values: {
    ...light,
    ...more,
    ...valuesOf(camera.matrix, camera.eye.at, camera.pixels, time),
    uFilmAt: filmAt(camera),
  },
});

/** A slice of the shadow map that `matrix` brings the world into, its depth the usual one. */
export const sliceOf = (
  matrix: Float32Array,
  {
    from,
    pixels,
    seen,
    time,
  }: Pick<Slice, "from" | "pixels" | "seen"> & Pick<Frame, "time">,
  light: LightValues,
): Slice => ({
  from,
  planes: planesOf(matrix),
  pixels,
  seen,
  values: { ...light, ...valuesOf(matrix, from, pixels, time) },
});
