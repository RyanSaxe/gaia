// A country late in a dry summer, and where its land has failed. Every tone that a
// part chose still holds, because each color keeps about its own lightness.
// Neglect shifts toward sun-warmed ochre, autumn russet, aged timber/stone patina,
// and living moss/ivy — never flat cold gray desaturation.

import { clamp } from "@gaia/numbers";
import { type Colors, brightness, joined, mixed, partsOf } from "./colors.ts";
import type { Ramp, Ramps } from "./country.ts";

type Shares = Partial<Readonly<Record<Ramp, number>>>;

/** How far each family of greens turns toward warm late-summer ochre/olive. Moss and climbing ivy stay living green; firs (`blue`) stay deep evergreen. */
const TURNS: Shares = {
  lawn: 0.72,
  moss: 0.2,
  wild: 0.76,
  leaf: 0.44,
  deep: 0.38,
  ivy: 0.14,
  crown: 0.48,
  oak: 0.52,
  birch: 0.62,
  woods: 0.36,
  mist: 0.28,
};
/** Shade on dry land is warm earthy umber, never cold slate or green stain. */
const EARTH = 0x6b5636;

/** Barren clearing earth: warm sun-baked ochre, dry sandstone-clay, weathered umber, and dry sedge. Never cold slate gray. */
const BARREN_EARTH: Colors = [
  0x4f3f2e, 0x6f5a40, 0x937955, 0xb79b71, 0xd4bc92, 0xebd7b2,
];
/** Clinging sparse leaves on ruined trees & shrubs: warm autumn russet, burnt ochre, and amber-gold. */
const AUTUMN_LEAF: Colors = [
  0x462b1e, 0x6b4126, 0x945b31, 0xba7c3f, 0xd8a25b, 0xefc786,
];
/** Living moss and climbing ivy keep deep warm olive-emerald character even on ruined stone and timber. */
const AGED_MOSS: Colors = [
  0x183430, 0x264c34, 0x3b673b, 0x588244, 0x7fa056, 0xb2c278,
];
/** Stagnant pond water on failed land: warm mossy olive-peat, not cold gray. */
const MIRE: Colors = [
  0x2b362b, 0x3e4c38, 0x596649, 0x7a835d, 0xa1a478, 0xc9c69a,
];

const AUTUMN_RAMPS: ReadonlySet<Ramp> = new Set([
  "leaf",
  "deep",
  "crown",
  "oak",
  "birch",
  "woods",
  "canna",
]);
const LIVING_MOSS_RAMPS: ReadonlySet<Ramp> = new Set(["moss", "ivy"]);

/** How far each family shifts in barren/ruined clearings. Deciduous leaves warm to russet-amber, ground warms to dry ochre earth, moss/ivy stay living green. */
const FAILS: Shares = {
  lawn: 0.78,
  moss: 0.32,
  wild: 0.76,
  straw: 0.56,
  leaf: 0.74,
  deep: 0.68,
  ivy: 0.26,
  crown: 0.76,
  oak: 0.76,
  birch: 0.78,
  woods: 0.54,
  mist: 0.32,
  soil: 0.45,
  earth: 0.48,
  rose: 0.42,
  coral: 0.42,
  sun: 0.44,
  gold: 0.42,
  violet: 0.42,
  sky: 0.4,
  poppy: 0.42,
  daisy: 0.32,
  water: 0.72,
};

/** How far a built material ages toward warm patina, and how light it ends against what it was. */
interface Fade {
  readonly by: number;
  readonly light: number;
  /** The same on ruined ground. Weathered clay, thatch, and timber deepen slightly instead of bleaching pale. */
  readonly lightThere?: number;
}

/** What people built acquires warm sun-aged stone, terracotta, and dark timber patina instead of monochrome gray desaturation. Timber stays darker than roof and roof darker than wall. */
const FADES: Partial<Readonly<Record<Ramp, Fade>>> = {
  cream: { by: 0.36, light: 0.96, lightThere: 0.94 },
  rosy: { by: 0.42, light: 0.94, lightThere: 0.92 },
  ochre: { by: 0.3, light: 0.96, lightThere: 0.94 },
  white: { by: 0.38, light: 0.95, lightThere: 0.93 },
  clay: { by: 0.36, light: 1.04, lightThere: 1.04 },
  thatch: { by: 0.38, light: 0.96, lightThere: 0.94 },
  slate: { by: 0.32, light: 0.96, lightThere: 0.94 },
  lead: { by: 0.28, light: 0.97, lightThere: 0.95 },
  timber: { by: 0.44, light: 0.82, lightThere: 0.8 },
  bark: { by: 0.28, light: 0.94, lightThere: 0.92 },
  stone: { by: 0.3, light: 0.96, lightThere: 0.94 },
  canna: { by: 0.38, light: 0.95, lightThere: 0.91 },
  blue: { by: 0.42, light: 0.95, lightThere: 0.92 },
  sky: { by: 0.4, light: 0.93, lightThere: 0.9 },
  gold: { by: 0.34, light: 0.94, lightThere: 0.9 },
  rust: { by: 0.22, light: 0.97, lightThere: 0.94 },
  lichen: { by: 0.24, light: 0.97, lightThere: 0.95 },
};

const lightOf = (color: number): number => brightness(partsOf(color));

/** The color of a ramp that is as light as `light`, preserving RGB ratios so bright warm colors never clip red into greenish-white. */
function asLight(colors: Colors, light: number): number {
  const found = colors.findIndex((color) => lightOf(color) >= light);
  const i = clamp(found, 1, colors.length - 1);
  const [below, above] = [colors[i - 1] as number, colors[i] as number];
  const [a, b] = [lightOf(below), lightOf(above)];
  const isPast = light >= lightOf(colors.at(-1) as number);
  const share = isPast ? 1 : clamp((light - a) / (b - a));
  const color = mixed(below, above, share);
  const rgb = partsOf(color);
  const cur = Math.max(1, lightOf(color));
  const peak = Math.max(1, ...rgb);
  const scale = Math.min(light / cur, 255 / peak);
  return joined(rgb.map((v) => v * scale));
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

const SUNLIT = [1.06, 0.97, 0.86] as const;

/** Sun-warmed late-summer grass and foliage: rich golden-ochre and warm olive rather than chalky bleached white. */
function dried(color: number, straw: Colors, far: number): number {
  const light = lightOf(color);
  const warmLight = light * 0.96 + 10 * clamp(light / 110);
  const rgb = partsOf(asLight(straw, warmLight));
  const gold = joined(
    rgb.map(
      (v, k) => (warmLight + (v - warmLight) * 1.04) * (SUNLIT[k] as number),
    ),
  );
  const shade = joined(
    partsOf(EARTH).map((v) => (v * warmLight) / Math.max(1, lightOf(EARTH))),
  );
  const hay = mixed(gold, shade, 0.65 * clamp((130 - warmLight) / 70));
  return mixed(color, hay, greenness(color) * far);
}

/** Warm sandstone/amber-umber patina weights (R > G > B), never cold neutral gray. */
const PATINA = [1.1, 0.99, 0.8] as const;

function weathered(color: number, by: number, light: number): number {
  const targetL = lightOf(color) * light;
  const maxK = Math.max(...PATINA);
  const clampedL = Math.min(targetL, 255 / maxK);
  return mixed(color, joined(PATINA.map((k) => clampedL * k)), by);
}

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

function failTargetFor(name: Ramp): Colors {
  if (name === "water") return MIRE;
  if (LIVING_MOSS_RAMPS.has(name)) return AGED_MOSS;
  if (AUTUMN_RAMPS.has(name)) return AUTUMN_LEAF;
  return BARREN_EARTH;
}

/** A country late in a dry summer (lived-in worn): warm golden-olive meadows, gentle aged stone/timber patina, and living moss/ivy. */
export const dryOf = (ramps: Ramps): Ramps => ({
  ...ramps,
  ...changed(ramps, FADES, (color, { by, light }) =>
    weathered(color, by, light),
  ),
  ...changed(ramps, TURNS, (color, far) => dried(color, ramps.straw, far)),
});

/** A country where its land has failed (ruined/barren): warm sun-baked ochre earth, sparse russet-amber clinging leaves, warm aged stone/timber patina, and living moss/ivy. */
export function failedOf(ramps: Ramps): Ramps {
  const dry = dryOf(ramps);
  return {
    ...dry,
    ...changed(ramps, FADES, (color, { by, light, lightThere = light }) =>
      weathered(color, clamp(by * 1.35, 0, 0.56), lightThere),
    ),
    ...changed(dry, FAILS, (color, far, name) =>
      mixed(color, asLight(failTargetFor(name), lightOf(color)), far),
    ),
  };
}
