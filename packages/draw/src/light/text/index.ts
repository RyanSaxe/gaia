// The light and the color rules of the whole picture, as text for shaders. Every mark
// and every surface asks these functions what color it is, so the same sun, the same
// shade, the same holes in the leaves and the same air touch home, tree and ground.

import { airText } from "./air.ts";
import { GLADES, cloudsText } from "./clouds.ts";
import { type Countries, countryText } from "./country.ts";
import { LIT } from "./lit.ts";
import { SPAN_TILE, shadeText } from "./shade.ts";
import { type StageName, STAGES, headText } from "./stage.ts";
import { valueText } from "./value.ts";
import { WIND } from "./wind.ts";

export { GLADES, SPAN_TILE };

/** The first lines of every shader. */
export const VERSION = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
precision highp usampler2D;
`;

const forStage = (
  name: StageName,
  taps: number,
  countries: Countries,
): string => {
  const stage = STAGES[name];
  return [
    headText(name, taps),
    countryText(countries),
    cloudsText(stage),
    shadeText(name),
    valueText(stage),
    airText(name),
  ].join("");
};

/** The light for a program that colors each mark once, by `lit`. A mark asks the shadow `taps` times. */
export const lightOfMarks = (taps: number): string =>
  forStage("vertex", taps, "two") + LIT + WIND;

/** A surface asks the shadow so often for each pixel. */
const TAPS = 13;

/** The light for a program that colors each pixel, by `value`, `ramp` and `airy`. */
export const lightOfPixels = (countries: "given" | "four"): string =>
  forStage("fragment", TAPS, countries);
