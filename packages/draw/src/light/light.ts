// Everything that says how a picture is lit but the shadows of things: which light
// falls from where, the air, the ramps of the hour, the shade of the clouds, the
// homes the sun finds and the lamps.

import { type Vec3, clamp, smooth } from "@gaia/numbers";
import {
  type Air,
  COUNTRIES,
  type Country,
  type Moment,
  RAMPS,
  airAt,
  airBetween,
  failingAir,
} from "@gaia/palettes";
import type { Blend } from "@gaia/pieces";
import { type LightFall, WIND, lightAt } from "@gaia/sky";
import type { Program } from "../gl/program.ts";
import { UNITS } from "../gl/units.ts";
import type { LightValues } from "../view/frame.ts";
import { type Blown, CloudShade } from "./cloud-shade.ts";
import { type CountryMap, countryPicture, layersOf } from "./country-map.ts";
import { type DryMap, dryPicture, failureRound } from "./dry-land.ts";
import { type Glade, gladesNear } from "./glades.ts";
import { Lamps, type StandingLamp } from "./lamps.ts";
import { NOISE, noisePicture } from "./noise.ts";
import { type Dyes, dyedRamps } from "./dyes.ts";
import { RampPicture } from "./ramp-picture.ts";
import { textureOn } from "./texture.ts";

/** What the light has to know of a land. */
export interface LitLand {
  /** Meters along each side, with its middle at (0, 0). */
  readonly size: number;
  readonly glades: readonly Glade[];
  readonly lamps: readonly StandingLamp[];
  readonly dry: DryMap;
  readonly countries: CountryMap;
}

/** What one picture asks. */
export interface Asked {
  readonly moment: Moment;
  readonly eye: Vec3;
  /** The countries that meet where the eye is. */
  readonly colors: Blend;
  /** How thick the air is, as a share of that of its country. */
  readonly haze: number;
  /** Shows the very hour. While somebody walks its colors may lag behind by less than one can see. */
  readonly isExact?: boolean;
}

/** Those that say where things throw their shadows. */
export type ShadowValues = Pick<
  LightValues,
  "uSoft" | "uTurn" | "uShadowM" | "uShadowMB" | "uShadeSpanAt"
>;

/** How one picture is lit. */
export interface Lighting {
  readonly moment: Moment;
  readonly fall: LightFall;
  /** The sky has the garden's colors wherever one stands, or it would change as one walks. */
  readonly sky: Air;
  /** How many stars are out, 0 to 1. */
  readonly stars: number;
  /** The ramps of the garden at that hour, for the land's end. They change with the next picture. */
  readonly ramps: Uint8Array;
  /** Together with the values of the shadows they are what `frameOf` takes. */
  readonly values: Omit<LightValues, keyof ShadowValues>;
}

/** Cloud shade crosses the land at a brisk walk, so a person sees it come over the fields and pass. In meters a second. */
const PACE = 2.6;
/** Up to this height the mist is thick, in meters. */
const AIR_TOP = 34;
/** The values that a brush leans toward. */
const VALUES = 9;
/** The darkest part of the glow of a low light, below which a shader would take its own. */
const FAINTEST = 1e-4;

/** Where the glow in the mist lies and how strong it is. It passes from the sun to the moon while neither can be seen. */
function glowOf({ sun, moon }: LightFall): {
  readonly at: Vec3;
  readonly strength: number;
} {
  const bySun = smooth(-0.2, -0.03, sun[1]);
  return bySun > 0
    ? { at: [sun[0], Math.max(0.05, sun[1]), sun[2]], strength: bySun }
    : { at: moon, strength: smooth(-0.2, -0.32, sun[1]) };
}

const countryOf = (number: number): Country => COUNTRIES[number] as Country;

export class Light {
  /** All it may draw with. */
  readonly programs: readonly Program[];
  /** How strong the wind blows here and there: the part of the noise that bends the grass, a square of numbers from 0 to 255. */
  readonly gusts: Uint8Array;
  readonly #gl: WebGL2RenderingContext;
  readonly #land: LitLand;
  readonly #failed: (x: number, z: number) => number;
  readonly #still: readonly WebGLTexture[];
  readonly #ramps: RampPicture;
  readonly #lamps: Lamps;
  readonly #clouds: CloudShade;

  constructor(gl: WebGL2RenderingContext, land: LitLand) {
    this.#gl = gl;
    this.#land = land;
    this.#failed = failureRound(land.dry);
    const noise = noisePicture();
    this.gusts = Uint8Array.from(
      { length: NOISE ** 2 },
      (_, i) => noise[i * 4] as number,
    );
    this.#still = [
      noiseOn(gl, noise),
      dryPicture(gl, land.dry),
      countryPicture(gl, land.countries),
    ];
    this.#ramps = new RampPicture(gl);
    this.#lamps = new Lamps(gl, land.lamps, land.size);
    this.#clouds = new CloudShade(gl);
    this.programs = [this.#clouds.program];
  }

  /**
   * Says how a picture is lit, and brings the pictures that its shaders read to that
   * hour and place. They hold until the next call, so whoever draws several pictures
   * asks before each of them. It binds a target of its own, so it comes before the film.
   */
  at({ moment, eye, colors, haze, isExact = false }: Asked): Lighting {
    const { clock, seconds } = moment;
    const [x, , z] = eye;
    const [first, second, share] = colors;
    const own = airBetween(
      [countryOf(first), countryOf(second), clamp(share)],
      clock,
    );
    const air = failingAir(
      { ...own, airK: own.airK * haze },
      this.#failed(x, z),
    );
    const sky = airAt("garden", clock);
    const fall = lightAt(clock);
    const glow = glowOf(fall);
    const blown: Blown = [
      WIND.x * seconds * PACE,
      WIND.z * seconds * PACE,
      seconds,
    ];
    this.#ramps.show(clock, isExact);
    const { glades, lit } = gladesNear(this.#land.glades, x, z);
    const { countries, dry } = this.#land;
    return {
      moment,
      fall,
      sky,
      stars: air.stars,
      ramps: this.#ramps.tableOf("garden"),
      values: {
        uSun: fall.from,
        uBeam: air.beam,
        uDull: 1 - fall.cast,
        uGlow: [...air.glow, Math.max(FAINTEST, air.glowK * glow.strength)],
        uGlowAt: glow.at,
        uAmb: air.ambient,
        uFill: air.fill,
        uSteps: VALUES,
        uAir: air.air,
        uAirK: air.airK,
        uAirTop: AIR_TOP,
        uVeil: air.sky.veil,
        uSkyLow: sky.sky.low,
        uSkyMid: sky.sky.mid,
        uSkyHigh: sky.sky.high,
        uRows: RAMPS.length,
        uDrySpan: dry.span,
        uPalMapInfo: [0, 0, 1 / countries.span, layersOf(countries)],
        uCloudInfo: this.#clouds.round(x, z, blown),
        uGlade: glades,
        uGladeW: lit,
        uLampPlan: this.#lamps.light(air.lamps),
      },
    };
  }

  /** Has something drawn with a flat dye for each ramp, and with the colors of the last hour again afterwards. */
  dyed(dyes: Dyes, draw: () => void): void {
    const ramps = dyedRamps(this.#gl, dyes);
    draw();
    this.#ramps.bind();
    this.#gl.deleteTexture(ramps);
  }

  drop(): void {
    for (const texture of this.#still) this.#gl.deleteTexture(texture);
    this.#ramps.drop();
    this.#lamps.drop();
    this.#clouds.drop();
  }
}

function noiseOn(gl: WebGL2RenderingContext, noise: Uint8Array): WebGLTexture {
  const target = gl.TEXTURE_2D;
  const made = textureOn(gl, UNITS.uNoise, target, {
    small: gl.LINEAR_MIPMAP_LINEAR,
    large: gl.LINEAR,
    past: gl.REPEAT,
  });
  gl.texImage2D(
    target,
    0,
    gl.RGBA8,
    NOISE,
    NOISE,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    noise,
  );
  gl.generateMipmap(target);
  return made;
}
