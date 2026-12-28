// The painted clouds. Every body they ever have was painted before, so drawing one at
// any hour only sums the pictures of its light and gives them the colors of the sky.

import { type Vec3, clamp, mix, smooth } from "@gaia/numbers";
import {
  BASIS,
  type Sky as PaintedSky,
  type StandingCloud,
  cloudLightAt,
  weigh,
} from "@gaia/sky";
import type { ProgramText, Program, Values } from "../gl/program.ts";
import type { Lighting } from "../light/light.ts";
import { VERSION } from "../light/text/index.ts";
import { type Camera, isInside } from "../view/camera.ts";
import type { CloudPictures } from "./cloud-pictures.ts";
import { HOUR, lownessOf } from "./hour.ts";

/** A cloud is bent round the sky in so many pieces. */
const WIDE = 12;
const TALL = 4;
const CORNERS = WIDE * TALL * 6;

const VERTEX = /* glsl */ `${VERSION}
uniform mat4 uSee;
// The way round and the height of its foot, and its width. Then the frame of its picture in shares of that width, and where that lies on the sheet.
uniform vec3 uPlace;
uniform vec4 uBox, uTile;
out vec2 vUv;
out vec3 vD;
const int WIDE = ${WIDE}, TALL = ${TALL};
void main() {
  int cell = gl_VertexID/6, k = gl_VertexID%6;
  vec2 g = (vec2(cell%WIDE, cell/WIDE)
    + vec2(k == 1 || k == 2 || k == 4 ? 1. : 0., k == 2 || k == 4 || k == 5 ? 1. : 0.))/vec2(WIDE, TALL);
  vec2 p = mix(uBox.xy, uBox.zw, g);
  vUv = uTile.xy + vec2(g.x, 1. - g.y)*uTile.zw;
  float az = uPlace.x + (p.x - .5)*uPlace.z/cos(uPlace.y), el = uPlace.y + p.y*uPlace.z;
  vD = vec3(cos(az)*cos(el), sin(el), sin(az)*cos(el));
  vec4 c = uSee*vec4(vD, 1.);
  gl_Position = vec4(c.xy, c.w*.99999, c.w);
}
`;

/** Rims at evening, by radians from the sun: pale yellow beside it, then gold, orange, and rose on the far side of the sky. */
const RIMS: readonly (readonly [number, Vec3])[] = [
  [0, [1, 0.96, 0.78]],
  [0.3, [1, 0.9, 0.64]],
  [0.62, [0.99, 0.79, 0.55]],
  [1.05, [0.96, 0.7, 0.56]],
  [1.8, [0.92, 0.69, 0.65]],
  [3.2, [0.9, 0.71, 0.7]],
];
const vec3 = (color: Vec3): string =>
  `vec3(${color.map((v) => v.toFixed(4)).join(", ")})`;
const rimText = RIMS.slice(1)
  .map(([at, color], i) => {
    const [from] = RIMS[i] as (typeof RIMS)[number];
    return `  c = mix(c, ${vec3(color)}, sat((a - ${from.toFixed(3)})/${(at - from).toFixed(3)}));`;
  })
  .join("\n");

const FRAGMENT = /* glsl */ `${HOUR}
in vec2 vUv;
in vec3 vD;
out vec4 o;
// Its cover, how much sky it sees, the first picture of its light, how long its paint lasts. Then the other pictures of its light.
uniform sampler2D uFull, uRest, uFifth;
// How much has gone, how strong the light is, how thinly it lies, whether it is a wisp.
uniform vec4 uAge;
// How much it is day, evening and night.
uniform vec3 uNow;
uniform vec3 uRamp[5], cHalf0;
// What the largest values of the pictures of its light stand for, and their weights.
uniform vec2 uScale;
uniform vec3 uFore, uAft;

vec3 rampAt(float v) {
  vec3 c = mix(uRamp[0], uRamp[1], sat(v/.34));
  c = mix(c, uRamp[2], sat((v - .34)/.28));
  c = mix(c, uRamp[3], sat((v - .62)/.18));
  return mix(c, uRamp[4], sat((v - .80)/.20));
}

vec3 rimAt(float a) {
  vec3 c = ${vec3((RIMS[0] as (typeof RIMS)[number])[1])};
${rimText}
  return c;
}

void main() {
  vec4 f = texture(uFull, vUv);
  // Gentle living breath along thin outer cloud wisps so skies feel unhurriedly alive.
  float breath = (texture(uNoise, vUv*2.4 - vec2(uSeconds*.0032, uSeconds*.0014)).g - .5)*.06;
  float a = f.r*smoothstep(uAge.x - .055, uAge.x + .035, f.a + breath)*uAge.z;
  // Its light at this hour is a sum of pictures. Where the light falls is then decided, not shaded.
  vec4 g = (texture(uRest, vUv)*255. - 128.)/127.;
  float fifth = (texture(uFifth, vUv).r*255. - 128.)/127.;
  float took = sat(f.b*uScale.x*uFore.x + uScale.y*(dot(g.rg, uFore.yz) + dot(vec3(g.ba, fifth), uAft)))*uAge.y;
  float sun = smoothstep(.30, .47, took), full = smoothstep(.46, .72, took);
  float v = uAge.w > .5 ? took : sat(.05 + .36*smoothstep(.10, .75, f.g)*(1. - .45*sun) + .40*sun + .31*full);
  float el = asin(clamp(vD.y, -1., 1.)), off = near(vD, uSunAt.xyz);
  vec3 k = rampAt(v);
  // Mie forward silver-lining along sunlit thin rims, harmonizing clouds with the hour's sun & sky.
  float silver = exp(-off*2.8)*smoothstep(.06, .58, f.r)*(1. - .52*f.g);
  k = mix(k, mix(cTop, vec3(1., .98, .92), .45), silver*.34*uNow.x*(1. - .5*uNow.y));
  k = mix(k, cHalf0, .5*max(0., 1. - off)*uNow.y*(1. - v));
  k = mix(k, rimAt(off), uNow.y*mix(.26*smoothstep(.9, 1.8, off), .88, smoothstep(.20, .80, v)) + silver*.42*uNow.y);
  k = mix(k, vec3(.86, .90, .86), .55*uNow.z*max(0., 1. - near(vD, uMoonAt.xyz)/.5)*smoothstep(.45, 1., v));
  k = mix(k, bare(el, el, dot(normalize(vD.xz + 1e-6), normalize(uSunAt.xz))),
    .82*pow(1. - smoothstep(-.02, .22, el), 1.45));
  o = vec4(k*a, a);
}
`;

export const CLOUDS: ProgramText = {
  label: "the clouds",
  vertex: VERTEX,
  fragment: FRAGMENT,
};

export function cloudValues(lighting: Lighting): Values {
  const { shade, half, veil, top } = lighting.sky.sky;
  const [, sun] = lighting.fall.sun;
  const day = smooth(-0.13, 0.02, sun);
  const evening = lownessOf(lighting) * day * smooth(0.22, 0.1, sun);
  return {
    uRamp: [
      ...shade,
      ...mix(shade, veil, 0.4),
      ...mix(shade, veil, 0.74),
      ...mix(veil, shade, 0.16),
      ...top.map((v) => Math.min(1, v * 1.03)),
    ],
    cHalf0: half,
    uNow: [day, evening, 1 - day],
  };
}

/** How each body is stored: where its picture lies, and its number in the tables. */
interface Stored {
  readonly number: number;
  /** As shares of the sheet. */
  readonly tile: readonly number[];
  readonly box: PaintedSky["bodies"][number]["frame"];
  readonly scale: readonly [first: number, rest: number];
}

export class CloudDrawer {
  readonly #gl: WebGL2RenderingContext;
  readonly #program: Program;
  readonly #pictures: CloudPictures;
  readonly #table: Float32Array;
  readonly #stored: ReadonlyMap<string, Stored>;
  readonly #weights = new Float32Array(BASIS);

  constructor(
    gl: WebGL2RenderingContext,
    program: Program,
    pictures: CloudPictures,
    { size: [wide, high], bodies, tables, peak }: PaintedSky,
  ) {
    this.#gl = gl;
    this.#program = program;
    this.#pictures = pictures;
    this.#table = Float32Array.from(tables, (v) => (v / 32767) * peak);
    this.#stored = new Map(
      bodies.map(({ key, x, y, w, h, frame, first, rest }, number) => [
        key,
        {
          number,
          tile: [x / wide, y / high, w / wide, h / high],
          box: frame,
          scale: [first, rest],
        },
      ]),
    );
  }

  /** Draws clouds, the farthest first. Paint is blended with its own cover. */
  draw(
    { planes }: Camera,
    { moment }: Lighting,
    values: Values,
    clouds: readonly StandingCloud[],
  ): void {
    const { hour, strength } = cloudLightAt(moment.clock);
    const program = this.#program;
    program.use(values);
    for (const [name, picture] of Object.entries(this.#pictures)) {
      program.bind(name, this.#gl.TEXTURE_2D, picture as WebGLTexture);
    }
    // At the horizon a plane is only a way in: where the eye stands doesn't matter.
    const sides = Float32Array.from(planes.subarray(0, 16), (v, i) =>
      i % 4 === 3 ? 0 : v,
    );
    for (const cloud of clouds) {
      const { body, life, gone, azimuth, elevation, wide } = cloud;
      const stored = this.#stored.get(body.key);
      if (stored === undefined) {
        throw new Error(`The sky has no painting of the cloud ${body.key}.`);
      }
      const { number, tile, box, scale } = stored;
      if (!isInside(sides, ...ballOf(cloud, box))) continue;
      weigh(this.#weights, this.#table, number, { hour, life });
      const isWisp = body.kind === "wisp";
      program.set("uPlace", [azimuth, elevation, wide]);
      program.set("uBox", box);
      program.set("uTile", tile);
      program.set("uScale", scale);
      program.set("uFore", this.#weights.subarray(0, 3));
      program.set("uAft", this.#weights.subarray(3, 6));
      program.set("uAge", [gone, strength, isWisp ? 0.75 : 1, isWisp ? 1 : 0]);
      this.#gl.drawArrays(this.#gl.TRIANGLES, 0, CORNERS);
    }
  }
}

/** A ball round a cloud on the sphere of all ways to look. */
function ballOf(
  { azimuth, elevation, wide }: StandingCloud,
  [left, low, right, high]: Stored["box"],
): readonly [x: number, y: number, z: number, radius: number] {
  const across = wide / Math.cos(elevation);
  const az = azimuth + ((left + right) / 2 - 0.5) * across;
  const el = elevation + ((low + high) / 2) * wide;
  const flat = Math.cos(el);
  return [
    Math.cos(az) * flat,
    Math.sin(el),
    Math.sin(az) * flat,
    clamp(Math.hypot((right - left) * across, (high - low) * wide) / 2, 0, 2),
  ];
}
