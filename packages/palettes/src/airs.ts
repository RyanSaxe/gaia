// The air and the sky of a country, settled or on the way from one look to another.

import { type Vec3, lerp, mix } from "@gaia/numbers";
import { mixed } from "./colors.ts";
import type { Country } from "./countries.ts";
import { passingAt } from "./day.ts";
import {
  type AirLook,
  HOURS,
  type Hour,
  type SkyLook,
  lookOf,
} from "./hours.ts";

/** Red, green and blue, 0 to 1. */
export type Rgb = Vec3;

/** An air as numbers that a shader can take. */
export interface Air extends AirLook<Rgb> {
  /** How thick it is. */
  readonly airK: number;
  readonly fill: number;
  readonly beam: Rgb;
  readonly stars: number;
  /** How many lamps are lit, 0 to 1. */
  readonly lamps: number;
}

/** What a country changes of the hour's own light, and how thick its air is. */
interface CountryAir extends Partial<Omit<AirLook<number>, "sky">> {
  readonly airK: number;
  readonly sky?: SkyLook<number>;
}

const USUAL = 0.0042;
const AIRS: Readonly<Record<Country, CountryAir>> = {
  garden: { airK: USUAL },
  forest: {
    air: 0x94c088,
    airK: 0.0092,
    glow: 0xf6f0a4,
    glowK: 0.6,
    ambient: 0.23,
    sky: {
      low: 0xd2e8c6,
      mid: 0x74bcc0,
      high: 0x2f8bac,
      veil: 0xdcecd4,
      glow: 0xeef2c8,
      glowK: 0.4,
      shade: 0x84b4ac,
      half: 0xaecabc,
      lit: 0xd6decb,
      top: 0xf4f0d8,
    },
  },
  moor: {
    air: 0x9cb4c6,
    airK: 0.0034,
    glow: 0xf0e6d2,
    glowK: 0.3,
    ambient: 0.3,
    sky: {
      low: 0xd6e2e0,
      mid: 0x74b0cc,
      high: 0x2f7cb2,
      veil: 0xe8ecec,
      glow: 0xf2ead8,
      glowK: 0.3,
      shade: 0x90a2c0,
      half: 0xb8c2d2,
      lit: 0xdedee0,
      top: 0xf8f2e6,
    },
  },
  orchard: {
    air: 0xa2cbb8,
    airK: 0.0046,
    glow: 0xfbead0,
    glowK: 0.36,
    ambient: 0.3,
    sky: {
      low: 0xdcece2,
      mid: 0x78c4d6,
      high: 0x3496c0,
      veil: 0xf0eeea,
      glow: 0xfaeeda,
      glowK: 0.35,
      shade: 0x9cb4cc,
      half: 0xc6ced8,
      lit: 0xeae2de,
      top: 0xfdf5e8,
    },
  },
  lake: {
    air: 0x8accd2,
    airK: 0.0036,
    glow: 0xf0f2dc,
    glowK: 0.32,
    ambient: 0.31,
    sky: {
      low: 0xc6e8e6,
      mid: 0x52b2d6,
      high: 0x1470b4,
      veil: 0xdcf0f0,
      glow: 0xeef2dc,
      glowK: 0.25,
      shade: 0x7cacd0,
      half: 0xaccade,
      lit: 0xdce8ea,
      top: 0xfdf8ea,
    },
  },
  hill: {
    air: 0xb4c09c,
    airK: 0.004,
    glow: 0xffe2a4,
    glowK: 0.5,
    ambient: 0.29,
    sky: {
      low: 0xf0e4c0,
      mid: 0x80c0c8,
      high: 0x3084ac,
      veil: 0xf6eacc,
      glow: 0xffe6b0,
      glowK: 0.5,
      shade: 0x92a4b8,
      half: 0xc4c2bc,
      lit: 0xf0dcb8,
      top: 0xfff2d2,
    },
  },
};

const rgb = (color: number): Rgb => [
  ((color >> 16) & 255) / 255,
  ((color >> 8) & 255) / 255,
  (color & 255) / 255,
];

type SkyColor = Exclude<keyof SkyLook<Rgb>, "glowK">;

const skyOf = (
  glowK: number,
  color: (name: SkyColor) => Rgb,
): SkyLook<Rgb> => ({
  low: color("low"),
  mid: color("mid"),
  high: color("high"),
  veil: color("veil"),
  glow: color("glow"),
  glowK,
  shade: color("shade"),
  half: color("half"),
  lit: color("lit"),
  top: color("top"),
});

/** At noon a country has its own air. The later the hour, the more its light rules. */
function settledAir(country: Country, name: Hour): Air {
  const hour = lookOf(name);
  const { rules, thickest = Infinity } = hour;
  const { airK, ...changed } = AIRS[country];
  const own = { ...hour, ...changed };
  return {
    air: rgb(mixed(own.air, hour.air, rules)),
    airK: Math.min(airK, thickest),
    glow: rgb(mixed(own.glow, hour.glow, rules)),
    glowK: lerp(own.glowK, hour.glowK, rules),
    ambient: lerp(own.ambient, hour.ambient, rules),
    sky: skyOf(lerp(own.sky.glowK, hour.sky.glowK, rules), (color) =>
      rgb(mixed(own.sky[color], hour.sky[color], rules)),
    ),
    fill: hour.fill,
    beam: hour.beam,
    stars: hour.stars,
    lamps: hour.shining ? 1 : 0,
  };
}

const SETTLED = new Map(
  (Object.keys(AIRS) as Country[]).map((country) => [
    country,
    new Map(
      (Object.keys(HOURS) as Hour[]).map((hour) => [
        hour,
        settledAir(country, hour),
      ]),
    ),
  ]),
);
const settled = (country: Country, hour: Hour): Air =>
  SETTLED.get(country)?.get(hour) as Air;

function between(a: Air, b: Air, share: number): Air {
  const number = (
    name: "airK" | "ambient" | "fill" | "glowK" | "lamps" | "stars",
  ): number => lerp(a[name], b[name], share);
  return {
    air: mix(a.air, b.air, share),
    airK: number("airK"),
    glow: mix(a.glow, b.glow, share),
    glowK: number("glowK"),
    ambient: number("ambient"),
    sky: skyOf(lerp(a.sky.glowK, b.sky.glowK, share), (color) =>
      mix(a.sky[color], b.sky[color], share),
    ),
    fill: number("fill"),
    beam: mix(a.beam, b.beam, share),
    stars: number("stars"),
    lamps: number("lamps"),
  };
}

/** The air and the sky of a country at any time of day. */
export function airAt(country: Country, clock: number): Air {
  const { from, to, share } = passingAt(clock);
  const air = settled(country, from);
  return share === 0 ? air : between(air, settled(country, to), share);
}

/** Less than this of a second country is none. */
const TRACE = 0.002;

/** The air where two countries meet, with so much of the second. */
export function airBetween(
  [first, second, share]: readonly [Country, Country, number],
  clock: number,
): Air {
  const air = airAt(first, clock);
  return second === first || share <= TRACE
    ? air
    : between(air, airAt(second, clock), share);
}

/** A color drawn subtly toward warm late-summer golden dust of its own lightness, never cold flat gray. */
function tired(color: Rgb, by: number): Rgb {
  const [r, g, b] = color;
  const light = 0.3 * r + 0.59 * g + 0.11 * b;
  return mix(color, [light * 1.07, light * 0.99, light * 0.85], by);
}

/** The air over land of which so much has failed, 0 to 1. Keeps luminous warm sunlight while adding a subtle dry ochre horizon veil. */
export function failingAir(air: Air, failed: number): Air {
  return {
    ...air,
    air: tired(air.air, 0.2 * failed),
    airK: air.airK * (1 + 0.45 * failed),
    beam: tired(air.beam, 0.12 * failed),
    sky: { ...air.sky, veil: tired(air.sky.veil, 0.22 * failed) },
  };
}
