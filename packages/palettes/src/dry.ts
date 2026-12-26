// A country late in a dry summer, and where its land has failed. Every tone that a
// part chose still holds, because each color keeps about its own lightness.

import { clamp } from "@gaia/numbers";
import { type Colors, brightness, joined, mixed, partsOf } from "./colors.ts";
import type { Ramp, Ramps } from "./country.ts";

type Shares = Partial<Readonly<Record<Ramp, number>>>;

/** How far each family of greens turns to straw: grass nearly all the way, leaves to olive and gold. `blue` and `canna` don't turn: firs are evergreen, and people paint their doors in both. */
const TURNS: Shares = {
  lawn: 0.95,
  moss: 0.92,
  wild: 0.95,
  leaf: 0.66,
  deep: 0.58,
  ivy: 0.86,
  crown: 0.68,
  oak: 0.68,
  birch: 0.76,
  woods: 0.62,
  mist: 0.5,
};
/** Shade on dry land is brown. The deep end of a country's straw is as blue as its shade, and would lie on hay like green stains. */
const EARTH = 0x6e5f3f;

/** Failed land is silver straw over pale earth, with a cool slate for its shade, and its water is a mire. */
const ASH: Colors = [
  0x3f4956, 0x58606a, 0x77787a, 0x989389, 0xbab3a3, 0xdad4c4,
];
const MIRE: Colors = [
  0x2c3a3a, 0x40504a, 0x5c6757, 0x7e8468, 0xa3a486, 0xcbc8ac,
];
/** How far each family goes there. Crowns keep a trace of their own color, blossom fades, and earth only pales. What people built shows its years by itself. */
const FAILS: Shares = {
  lawn: 0.94,
  moss: 0.9,
  wild: 0.94,
  straw: 0.72,
  leaf: 0.84,
  deep: 0.8,
  ivy: 0.8,
  crown: 0.84,
  oak: 0.84,
  birch: 0.86,
  woods: 0.6,
  mist: 0.45,
  soil: 0.4,
  earth: 0.35,
  rose: 0.55,
  coral: 0.55,
  sun: 0.6,
  gold: 0.6,
  violet: 0.5,
  sky: 0.5,
  poppy: 0.55,
  daisy: 0.35,
  water: 0.8,
};

/** How far a color fades, and how light it ends against what it was. */
interface Fade {
  readonly by: number;
  readonly light: number;
  /** The same on land that has failed. Old wood is paler there. */
  readonly lightThere?: number;
}

/** What people built fades with the land it stands on. Plaster turns gray and a little dimmer, tiles, reed and wood go gray-brown, and paint keeps only a memory of its color. Each keeps its own depth, so roof, wall and timber stay apart. Stone and bark give up their blue and green. */
const FADES: Partial<Readonly<Record<Ramp, Fade>>> = {
  cream: { by: 1, light: 0.94 },
  rosy: { by: 1, light: 0.93 },
  ochre: { by: 1, light: 0.95 },
  white: { by: 0.85, light: 0.94 },
  clay: { by: 0.95, light: 1.02, lightThere: 1.1 },
  thatch: { by: 0.95, light: 0.94 },
  slate: { by: 0.8, light: 0.97 },
  lead: { by: 0.7, light: 1 },
  timber: { by: 0.9, light: 0.86, lightThere: 0.96 },
  bark: { by: 0.55, light: 1, lightThere: 1.12 },
  stone: { by: 0.7, light: 1 },
  canna: { by: 0.7, light: 0.95 },
  blue: { by: 0.9, light: 0.96 },
  sky: { by: 0.85, light: 0.92 },
  gold: { by: 0.7, light: 0.9 },
  rust: { by: 0.6, light: 1 },
  lichen: { by: 0.6, light: 1 },
};

const lightOf = (color: number): number => brightness(partsOf(color));

/** The color of a ramp that is as light as `light`. */
function asLight(colors: Colors, light: number): number {
  const found = colors.findIndex((color) => lightOf(color) >= light);
  const i = clamp(found, 1, colors.length - 1);
  const [below, above] = [colors[i - 1] as number, colors[i] as number];
  const [a, b] = [lightOf(below), lightOf(above)];
  const isPast = light >= lightOf(colors.at(-1) as number);
  const share = isPast ? 1 : clamp((light - a) / (b - a));
  const color = mixed(below, above, share);
  return joined(partsOf(color).map((v) => (v * light) / lightOf(color)));
}

/** Only a green dries: blossom in a crown stays blossom. */
function greenness(color: number): number {
  const [r, g, b] = partsOf(color).map((v) => v / 255) as [
    number,
    number,
    number,
  ];
  return (
    clamp((g - r) * 7 + 0.35) *
    clamp((g - b) * 4 + 1) *
    clamp(1.3 - (r - g) * 16)
  );
}

const SUNLIT = [1.05, 0.985, 0.97] as const;

/** Straw in the sun is paler and more golden than the few dead blades of a green country are. */
function dried(color: number, straw: Colors, far: number): number {
  const light = lightOf(color);
  const pale = light * 0.86 + 58 * clamp(light / 110);
  const gold = joined(
    partsOf(asLight(straw, pale)).map(
      (v, k) => (pale + (v - pale) * 0.98) * (SUNLIT[k] as number),
    ),
  );
  const shade = joined(partsOf(EARTH).map((v) => (v * pale) / lightOf(EARTH)));
  const hay = mixed(gold, shade, 0.75 * clamp((135 - pale) / 70));
  return mixed(color, hay, greenness(color) * far);
}

const GRAY = [1.05, 1, 0.91] as const;

const weathered = (color: number, by: number, light: number): number =>
  mixed(color, joined(GRAY.map((k) => lightOf(color) * light * k)), by);

/** The ramps that are named in `by`, each color changed by what stands there. */
const changed = <How>(
  ramps: Ramps,
  by: Partial<Readonly<Record<Ramp, How>>>,
  change: (color: number, how: How, name: Ramp) => number,
): Partial<Ramps> =>
  Object.fromEntries(
    (Object.entries(by) as [Ramp, How][]).map(([name, how]) => [
      name,
      ramps[name].map((color) => change(color, how, name)),
    ]),
  );

/** A country late in a dry summer. What was never green and what nobody built stays as it is, like earth and most flowers. */
export const dryOf = (ramps: Ramps): Ramps => ({
  ...ramps,
  ...changed(ramps, FADES, (color, { by, light }) =>
    weathered(color, by, light),
  ),
  ...changed(ramps, TURNS, (color, far) => dried(color, ramps.straw, far)),
});

/** A country where its land has failed. */
export function failedOf(ramps: Ramps): Ramps {
  const dry = dryOf(ramps);
  return {
    ...dry,
    ...changed(ramps, FADES, (color, { by, light, lightThere = light }) =>
      weathered(color, clamp(by * 1.15), lightThere),
    ),
    ...changed(dry, FAILS, (color, far, name) =>
      mixed(color, asLight(name === "water" ? MIRE : ASH, lightOf(color)), far),
    ),
  };
}
