// What the light text begins with, and how its two stages differ. Marks are colored
// once in the vertex shader. Surfaces are colored for every pixel.

export type StageName = "vertex" | "fragment";

export interface Stage {
  readonly name: StageName;
  /** GLSL for the distance from the eye to `p`. A mark has it already. */
  readonly toEye: string;
}

export const STAGES: Readonly<Record<StageName, Stage>> = {
  vertex: { name: "vertex", toEye: "gEyeD" },
  fragment: { name: "fragment", toEye: "length(p - uEye)" },
};

/** What only marks have: a chance of their own, and their distance and way from the eye. */
const OF_MARKS = /* glsl */ `
float gStrokeSeed = 0.;
float gEyeD = 0.;
vec3 gEyeE = vec3(0.);
`;

export const headText = (stage: StageName, taps: number): string => /* glsl */ `
#define TAPS ${taps}
#define sat(x) clamp(x, 0., 1.)
uniform vec3 uEye, uSun, uBeam;
uniform float uTime, uDull;
uniform vec4 uGlow;
uniform sampler2D uNoise;
${stage === "vertex" ? OF_MARKS : ""}
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx)*.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y)*q.z);
}
`;
