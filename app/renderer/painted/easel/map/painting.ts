// Turns a picture of the finished world, taken from the viewpoint of its map, into the
// painting on the easel: shade under the woods, no haze, true darks, dry land that shows.

import type { Plan } from "@gaia/plan";
import { type DryLand, warmDryLand } from "./dryland.ts";
import { type Eye, projection } from "./eye.ts";
import { BUILDINGS } from "./ground.ts";
import type { Kept, Pixels } from "./pixels.ts";
import { type Crown, calmWoods, floorShade, layShade } from "./shade.ts";
import { balanceLight, liftHaze } from "./tones.ts";

/** Pixels to a side of a spot of shade. */
const SPOT = 3;
/** The share of a building's width that is surely walls and roof, and how far that reaches below its foot. */
const WALLS = { wide: 0.8, below: 0.25 } as const;

/** One view of a world, as it is and without all that grows. */
export interface Views {
  readonly full: Pixels;
  readonly bare: Pixels;
}

/** What the land says that lies before the eye of a map. */
export interface Scene extends DryLand {
  readonly eye: Eye;
  readonly placed: Plan["placed"];
  readonly crowns: readonly Crown[];
  /** The way toward the sun by which the views are lit. */
  readonly sun: readonly [number, number, number];
}

/** Walls and roofs in a picture, which the shade of the trees behind must not darken: what isn't green where a building stands. */
function builtIn(
  { data, width, height }: Pixels,
  { eye, placed, height: heightAt }: Scene,
): Kept {
  const near = new Uint8Array(width * height);
  const see = projection(eye, width / height);
  for (const { kind, x, z, scale } of placed) {
    const size = BUILDINGS[kind];
    if (size === undefined) continue;
    const ground = heightAt(x, z);
    const foot = see(x, ground, z);
    if (foot.deep < 1) continue;
    const head = see(x, ground + size.tall * scale, z);
    const aside = size.wide * scale * foot.meter * height * WALLS.wide;
    const left = Math.max(0, Math.trunc(foot.u * width - aside));
    const right = Math.min(width, Math.ceil(foot.u * width + aside));
    const bottom = Math.min(height, foot.v * height + WALLS.below * aside);
    for (let j = Math.max(0, Math.trunc(head.v * height)); j < bottom; j++) {
      if (left < right) near.fill(1, j * width + left, j * width + right);
    }
  }
  const isGreen = (at: number): boolean => {
    const green = data[at + 1] as number;
    return (
      green > 1.25 * (data[at] as number) && green >= (data[at + 2] as number)
    );
  };
  return (x, y) => {
    const at = y * width + x;
    return near[at] === 1 && !isGreen(at * 4) ? 1 : 0;
  };
}

/** The radius of the crown in the middle of all, in pixels of a picture. */
function usualCrown(
  { width, height }: Pixels,
  { eye, crowns, height: heightAt }: Scene,
): number | undefined {
  const see = projection(eye, width / height);
  const sizes = crowns
    .map(({ x, z, radius }) => radius * see(x, heightAt(x, z), z).meter)
    .toSorted((a, b) => a - b);
  const middle = sizes[Math.floor(sizes.length / 2)];
  return middle === undefined ? undefined : middle * height;
}

/** Paints a map, without names yet, over the full view. */
export function paintMap({ full, bare }: Views, scene: Scene): void {
  const { eye, crowns, height, sun } = scene;
  const built = builtIn(bare, scene);
  const shade = floorShade(crowns, height, sun, {
    eye,
    form: full.width / full.height,
    columns: Math.ceil(full.width / SPOT),
    rows: Math.ceil(full.height / SPOT),
  });
  layShade(full, bare, shade, built);
  liftHaze(full);
  balanceLight(full);
  const crown = usualCrown(full, scene);
  if (crown !== undefined) calmWoods(full, shade, crown, built);
  warmDryLand(full, eye, scene);
}
