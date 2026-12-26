// The land of the first map, without anything that stands on it: meadows in the colors
// of their countries, hills, beaches and water, as the painter will see it from the
// place from which the finished map is taken.

import { clamp, dot, fbm, lerp, smooth, unit } from "@gaia/numbers";
import type { Plan } from "@gaia/plan";
import { sunAt } from "@gaia/sky";
import { KINDS, type Seen, type SpotKind } from "../../arrive/seen.ts";
import { nearWater, warmDryLand } from "../map/dryland.ts";
import { type Eye, groundUnder } from "../map/eye.ts";
import { type Pixels, lightnessOf } from "../map/pixels.ts";
import { type Crown, floorShade, layShade } from "../map/shade.ts";
import { balanceLight } from "../map/tones.ts";
import { HOUR } from "../map/viewpoint.ts";
import { type Color, colorIn, mixed } from "./colors.ts";
import type { LaidLand } from "./laid.ts";

/** The way toward the sun at the clock of the finished map. */
export const SUN = sunAt(HOUR);
const SKY: Color = [0.72, 0.88, 0.92];
const HAZE: Color = [0.29, 0.56, 0.5];
const SAND: Color = [0.86, 0.8, 0.6];
const DEEP: Color = [0.1, 0.5, 0.86];
const SHALLOW: Color = [0.28, 0.7, 0.8];
/** Meters over the water up to which the shore is sand, and how far from it. */
const BEACH = 1.1;
const SHORE = 7;
/** How much richer the green of a meadow is from the air. */
const RICH = 1.35;
/** Meters over which one country passes into the next, on the land and in the hills round it. */
const BORDER = { land: 14, hills: 90 } as const;
/** Meters over which the land passes into the hills, to each side of its edge. */
const EDGE = 45;
/** Places round a spot whose countries count there, in shares of that. */
const ROUND = [
  [0, 0],
  [0.45, 0.2],
  [-0.2, 0.45],
  [-0.45, -0.2],
  [0.2, -0.45],
  [0.75, -0.65],
  [0.65, 0.75],
  [-0.75, 0.65],
  [-0.65, -0.75],
] as const;
/** The hills round the land are of one green, with little of their countries in it. */
const HILLS: Color = [0.25, 0.55, 0.38];
/** Where the haze begins and where all is haze, against how far the middle of the land is. */
const HAZY = [0.9, 3] as const;
/** Shares of a picture's width and height by which the shade of the woods is coarser. */
const COARSE = 2;

type Placed = Pick<Plan["placed"][number], "kind" | "x" | "z" | "reach">;

/** The land, and for each spot the share of the work, from 0 to 1, after which it is done. */
export interface LandSeen extends Seen {
  readonly when: Float32Array;
  /** Where water is, 1 or 0, with `FINER` times as many spots across and down, so that shores are clean. */
  readonly water: Uint8Array;
}
export const FINER = 2;

/** A picture that is being painted. */
interface Sheet {
  readonly picture: Pixels;
  readonly kinds: Uint8Array;
  readonly distances: Float32Array;
  readonly when: Float32Array;
}

/** From the air a meadow is greener than its blades: many shades of it run into one. */
function fresh([r, g, b]: Color): Color {
  const light = lightnessOf(r, g, b);
  const more = (v: number): number => clamp(light + (v - light) * RICH);
  return [more(r) * 0.92, more(g), more(b)];
}

/** The sun warms what is light. */
function sunny([r, g, b]: Color, tone: number): Color {
  const warm = 0.07 * smooth(0.45, 0.85, tone);
  return [clamp(r + warm), g, clamp(b - warm)];
}

/** The color of open ground: that of its country, in drifts, lighter where it lies toward the sun. `hills` says from 0 to 1 how far it belongs to the hills round the land. */
function meadow(
  land: LaidLand,
  [x, z]: readonly [number, number],
  hills: number,
): Color {
  const step = 6;
  const slope = unit([
    land.height(x - step, z) - land.height(x + step, z),
    2 * step,
    land.height(x, z - step) - land.height(x, z + step),
  ]);
  const drift = fbm(x / 60, z / 45 + 9, 3) - 0.5;
  const tone = 0.6 + 0.35 * (dot(slope, SUN) - SUN[1]) + 0.16 * drift;
  const wide = lerp(BORDER.land, BORDER.hills, hills);
  const colors = ROUND.map(([dx, dz]) =>
    colorIn(land.country(x + dx * wide, z + dz * wide), "lawn", tone),
  );
  const mean = (c: 0 | 1 | 2): number =>
    colors.reduce((sum, color) => sum + color[c], 0) / colors.length;
  const color = fresh([mean(0), mean(1), mean(2)]);
  const light = 0.4 + tone;
  const [r, g, b] = HILLS;
  return mixed(
    sunny(color, tone),
    [r * light, g * light, b * light],
    0.85 * hills,
  );
}

/** How much of the ground is sand: low land close to the sea, which lies past the edge of the land. */
function sandAt(
  land: LaidLand,
  [x, z]: readonly [number, number],
  size: number,
): number {
  const isPast = Math.max(Math.abs(x), Math.abs(z)) > size / 2 - SHORE;
  if (!isPast) return 0;
  const isShore = [
    [SHORE, 0],
    [-SHORE, 0],
    [0, SHORE],
    [0, -SHORE],
  ].some(([dx = 0, dz = 0]) => land.water(x + dx, z + dz) === 0);
  return isShore ? smooth(BEACH, 0.3 * BEACH, land.height(x, z)) : 0;
}

interface Spot {
  readonly color: Color;
  readonly kind: SpotKind;
  readonly when: number;
}

function spotAt(
  land: LaidLand,
  { x, z, far }: { x: number; z: number; far: number },
  { size, middle }: { readonly size: number; readonly middle: number },
): Spot {
  const haze = smooth(...HAZY, far / middle) * 0.8;
  const out = Math.max(Math.abs(x), Math.abs(z)) - size / 2;
  const grass = meadow(land, [x, z], smooth(-EDGE, EDGE, out));
  const level = land.water(x, z);
  if (level !== undefined) {
    const deep = level - land.height(x, z);
    const water = mixed(SHALLOW, DEEP, smooth(0, 5, deep));
    // The bed shines through where a brook is shallow.
    const clear = mixed(grass, water, 0.45 + 0.55 * smooth(0, 2, deep));
    return { color: mixed(clear, SKY, haze * 0.4), kind: "air", when: 0 };
  }
  const isInside = out <= 0;
  const ground = mixed(grass, SAND, sandAt(land, [x, z], size));
  return {
    color: mixed(ground, HAZE, haze),
    kind: isInside ? "ground" : "afar",
    when: isInside ? land.doneAt(x, z) : 0,
  };
}

function lay(sheet: Sheet, at: number, spot: Spot, far: number): void {
  const [r, g, b] = spot.color;
  sheet.picture.data.set([r * 255, g * 255, b * 255, 255], at * 4);
  sheet.kinds[at] = KINDS.indexOf(spot.kind);
  sheet.when[at] = spot.when;
  sheet.distances[at] = far;
}

/** Meters that count as endless, for the sky. */
const ENDLESS = 9000;

/** Larger woods are a darker mass. The painter sets their crowns on it. */
function shadeWoods(
  sheet: Sheet,
  land: LaidLand,
  { eye, form, placed }: { eye: Eye; form: number; placed: readonly Placed[] },
): void {
  const { picture, kinds } = sheet;
  const { width, height } = picture;
  const crowns = placed.flatMap(({ kind, x, z, reach }): Crown[] =>
    kind === "tree" ? [{ x, z, radius: reach, tall: 2 * reach }] : [],
  );
  const shade = floorShade(crowns, (x, z) => land.surface(x, z), SUN, {
    eye,
    form,
    columns: Math.ceil(width / COARSE),
    rows: Math.ceil(height / COARSE),
  });
  const ground = KINDS.indexOf("ground");
  layShade(picture, picture, shade, (x, y) =>
    kinds[y * width + x] === ground ? 0 : 1,
  );
}

/** Finds the shores between the spots of a picture. Only where water and land meet is anything looked at again. */
function shores(
  { width, height, kinds }: Pick<Seen, "width" | "height" | "kinds">,
  isWater: (u: number, v: number) => boolean,
): Uint8Array {
  const wide = width * FINER;
  const high = height * FINER;
  const water = KINDS.indexOf("air");
  const isWet = (i: number, j: number): boolean =>
    kinds[clamp(j, 0, height - 1) * width + clamp(i, 0, width - 1)] === water;
  return Uint8Array.from({ length: wide * high }, (_, at) => {
    const [x, y] = [at % wide, Math.floor(at / wide)];
    const [i, j] = [Math.floor(x / FINER), Math.floor(y / FINER)];
    const own = isWet(i, j);
    const isShore =
      isWet(i - 1, j) !== own ||
      isWet(i + 1, j) !== own ||
      isWet(i, j - 1) !== own ||
      isWet(i, j + 1) !== own;
    if (!isShore) return own ? 1 : 0;
    return isWater((x + 0.5) / wide, (y + 0.5) / high) ? 1 : 0;
  });
}

/** The form of the canvas, width by height, and how many spots its small picture has. They are whole, so their own form is a little off. */
interface Frame {
  readonly form: number;
  readonly width: number;
  readonly height: number;
}

/** Paints the land as an eye sees it, for the painter. */
export function landSeen(
  land: LaidLand,
  {
    size,
    placed,
    ground,
  }: Pick<Plan, "size"> & {
    readonly placed: readonly Placed[];
    readonly ground: Pick<Plan["ground"], "waters" | "streams">;
  },
  eye: Eye,
  { form, width, height }: Frame,
): LandSeen {
  const count = width * height;
  const sheet: Sheet = {
    picture: { width, height, data: new Uint8ClampedArray(count * 4) },
    kinds: new Uint8Array(count),
    distances: new Float32Array(count),
    when: new Float32Array(count),
  };
  const surface = (x: number, z: number): number => land.surface(x, z);
  const middle = Math.hypot(eye.x, eye.y, eye.z);
  for (let at = 0; at < count; at++) {
    const u = ((at % width) + 0.5) / width;
    const v = (Math.floor(at / width) + 0.5) / height;
    const spot = groundUnder(eye, form, [u, v], surface);
    if (spot === undefined) {
      lay(sheet, at, { color: SKY, kind: "air", when: 0 }, ENDLESS);
    } else {
      lay(sheet, at, spotAt(land, spot, { size, middle }), spot.far);
    }
  }
  shadeWoods(sheet, land, { eye, form, placed });
  balanceLight(sheet.picture);
  warmDryLand(sheet.picture, eye, {
    height: surface,
    dryness: (x, z) => land.dryness(x, z),
    isWet: nearWater(ground),
  });
  const { picture, kinds, distances, when } = sheet;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < colors.length; i++) {
    const at = Math.floor(i / 3) * 4 + (i % 3);
    colors[i] = clamp((picture.data[at] as number) / 255);
  }
  const water = shores({ width, height, kinds }, (u, v) => {
    const spot = groundUnder(eye, form, [u, v], surface);
    return spot === undefined || land.water(spot.x, spot.z) !== undefined;
  });
  return { width, height, colors, kinds, distances, when, water };
}
