// The first map made ready for the painter: the land twice as fine as it comes, with
// clean shores, and as each of his wide brushes sees it. That takes a second or two,
// so it is done beside him.

import { clamp } from "@gaia/numbers";
import type { Laid } from "../../easel/first/laid.ts";
import { FINER, type LandSeen } from "../../easel/first/land.ts";
import {
  type FirstMap,
  type MapLine,
  type MapThing,
  firstMap,
} from "../../easel/first/map.ts";
import { widthOf } from "../../easel/letterer.ts";
import type { WrittenName } from "../../easel/map/names.ts";
import type { Grid } from "../hand/raster.ts";
import { LAND, type LandLayer, type Look, lookOf } from "./fine.ts";
import { orderOf } from "./order.ts";
import { HIGH, isLarge } from "./portrait.ts";
import type { Light } from "./things.ts";

/** All that he needs for the map. Places go from 0 to 1 from the upper left. */
export interface ReadyMap extends Grid {
  readonly eye: FirstMap["eye"];
  readonly light: Light;
  /** The picture of the land itself. */
  readonly colors: Float32Array;
  readonly looks: Readonly<Record<LandLayer, Look>>;
  /** For every spot the share of the work after which he paints it. */
  readonly when: Float32Array;
  /** 1 where water is. */
  readonly water: Uint8Array;
  readonly things: readonly MapThing[];
  /** Those that are so large that they have to be painted as they really look, by their ID. */
  readonly large: readonly string[];
  readonly lines: readonly MapLine[];
  readonly names: readonly (WrittenName & { readonly when: number })[];
}

/** The land with its spots divided, where water never takes a color of the land, nor the land one of the water. */
function finer(land: LandSeen): Float32Array {
  const { width, height, colors, kinds, water } = land;
  const wide = width * FINER;
  const fine = new Float32Array(water.length * 3);
  const isWater = (i: number): boolean => kinds[i] === 0;
  for (let i = 0; i < water.length; i++) {
    const x = Math.max(0, ((i % wide) + 0.5) / FINER - 0.5);
    const y = Math.max(0, (Math.floor(i / wide) + 0.5) / FINER - 0.5);
    const left = Math.floor(x);
    const top = Math.floor(y);
    let sum = 0;
    for (const [u, v] of CORNERS) {
      const column = Math.min(width - 1, left + u);
      const row = Math.min(height - 1, top + v);
      const from = row * width + column;
      const near = Math.abs(1 - u - (x - left)) * Math.abs(1 - v - (y - top));
      const share = isWater(from) === (water[i] === 1) ? near + 1e-4 : 1e-9;
      sum += share;
      for (let k = 0; k < 3; k++) {
        fine[i * 3 + k] =
          (fine[i * 3 + k] as number) +
          share * (colors[from * 3 + k] as number);
      }
    }
    for (let k = 0; k < 3; k++) {
      fine[i * 3 + k] = (fine[i * 3 + k] as number) / sum;
    }
  }
  return fine;
}
const CORNERS = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;

/** A name is written once all stands that reaches into it, or a tree would be painted over it. */
function writtenAt(
  name: WrittenName,
  things: readonly MapThing[],
  { form, own }: { form: number; own: number },
): number {
  const width = widthOf(name.text, name.size, name.seed);
  const half = (width / 2 + name.size) / form;
  const reaches = ({ is, x, y, meter }: MapThing): boolean => {
    const high = HIGH[is] * meter;
    const isBeside = Math.abs(x - name.x) > half + high / form;
    // A yard reaches a little below the foot of its house.
    const isAbove = y + high / 3 < name.y - 2 * name.size;
    return !isBeside && !isAbove && y - high <= name.y + name.size;
  };
  return things
    .filter(reaches)
    .reduce((latest, { when }) => Math.max(latest, when), own);
}

/** Where the sun of the map stands for somebody who looks at it from there. */
function lightFor({ eye: { yaw }, sun: [x, up, z] }: FirstMap): Light {
  const flat = Math.hypot(x, z);
  return {
    right: (x * Math.cos(yaw) - z * Math.sin(yaw)) / flat,
    far: -(x * Math.sin(yaw) + z * Math.cos(yaw)) / flat,
    long: flat / up,
  };
}

/** Nothing for a world without any building. `form` is the width of his canvas by its height. */
export function readyMap(laid: Laid, form: number): ReadyMap | undefined {
  const map = firstMap(laid, form);
  if (map === undefined) return undefined;
  const { land, things, lines, names, eye } = map;
  const grid = { width: land.width * FINER, height: land.height * FINER };
  const colors = finer(land);
  const order = orderOf(names, things, form);
  const when = Float32Array.from(land.water, (_, i) => {
    const x = i % grid.width;
    const y = Math.floor(i / grid.width);
    const from = Math.floor(y / FINER) * land.width + Math.floor(x / FINER);
    // Water and what lies past the edge of the land are there from the start.
    if (land.when[from] === 0) return 0;
    return order.land(x / grid.width, y / grid.height);
  });
  const whenAt = (x: number, y: number): number => {
    const column = Math.floor(clamp(x, 0, 0.9999) * grid.width);
    const row = Math.floor(clamp(y, 0, 0.9999) * grid.height);
    return when[row * grid.width + column] as number;
  };
  const comers = things.map((thing) => ({
    ...thing,
    when: order.thing(thing.x, thing.y),
  }));
  return {
    ...grid,
    eye,
    light: lightFor(map),
    colors,
    looks: {
      ground: lookOf(colors, grid, LAND.ground),
      land: lookOf(colors, grid, LAND.land),
      shapes: lookOf(colors, grid, LAND.shapes),
    },
    when,
    water: land.water,
    things: comers,
    large: comers
      .filter((thing) => isLarge(thing, grid.height))
      .map(({ id }) => id),
    // A way comes with the last village that it leads to.
    lines: lines.map((line) => ({
      ...line,
      when: line.points.reduce(
        (latest, [x, y]) => Math.max(latest, whenAt(x, y)),
        0,
      ),
    })),
    names: names.map((name) => ({
      ...name,
      when: writtenAt(name, comers, { form, own: whenAt(name.x, name.y) }),
    })),
  };
}

/** Everything large in a map, to be given away and not copied. */
export function landOf({
  colors,
  looks,
  when,
  water,
}: ReadyMap): ArrayBuffer[] {
  const lists = Object.values(looks).flatMap((look) => [
    look.colors,
    look.along,
  ]);
  const all = [colors, when, water, ...lists].map(({ buffer }) => buffer);
  return [...new Set(all)] as ArrayBuffer[];
}
