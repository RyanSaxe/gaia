// What stands on the land and is small on the canvas, each with a few sure strokes: a
// crown dark first and its light on top, a house from its walls to its ridge.

import { clamp } from "@gaia/numbers";
import type { MapLine, MapThing } from "../../easel/first/map.ts";
import { type Point, type Way, apart, lengthOf } from "../hand/lines.ts";
import type { Grid } from "../hand/raster.ts";
import type { Color, Paint, Stroke } from "../hand/stroke.ts";
import type { SpotKind } from "../seen.ts";
import { SPOT } from "./fine.ts";
import type { Sweep } from "./sweeps.ts";

/** From where the light falls into the picture. */
export interface Light {
  /** From -1 for the left to 1 for the right, and from -1 for behind the painter to 1 for the far end of the land. */
  readonly right: number;
  readonly far: number;
  /** How long the shadow of something is beside its height. */
  readonly long: number;
}
export interface Tool {
  readonly light: Light;
  readonly canvas: Grid;
  readonly draw: () => number;
  /** How large the canvas is beside a usual one. */
  readonly unit: number;
  readonly dip: () => number;
}

const shade = ([red, green, blue]: Color, light: number): Color => [
  clamp(red * light),
  clamp(green * light),
  clamp(blue * light),
];
export const between = (a: Color, b: Color, share: number): Color => [
  a[0] + (b[0] - a[0]) * share,
  a[1] + (b[1] - a[1]) * share,
  a[2] + (b[2] - a[2]) * share,
];

/** Where the shadow of something ends that is so high, seen as steeply as a map is. */
const shadowOf = ({ light }: Tool, [x, y]: Point, high: number): Point => {
  const long = high * Math.min(LONGEST, light.long);
  return [x - light.right * long, y + light.far * long * FLAT];
};
/** A shadow longer than this beside its height would hide what lies next to it. */
const LONGEST = 0.9;
/** How much of its depth the ground keeps, looked at from above. */
const FLAT = 0.6;

type Brushed = Partial<Paint & Pick<Stroke, "isFlat" | "isPlane">>;

/** Meters of a usual tree and of a usual house, before their own scale: half their width, and their heights. */
export const TREE = { half: 3.3, high: 6.6 } as const;
const HOMES = {
  home: { half: 5, wall: 3.4, roof: 4.6 },
  landmark: { half: 6.4, wall: 9, roof: 7 },
} as const;
/** A crown narrower than this many pixels is one dab, and one wider than that is a heap of them. */
const ONE_DAB = 8;
const HEAP = 15;

export class Brush {
  readonly #tool: Tool;
  readonly #on: SpotKind;
  readonly #dip: number;

  constructor(tool: Tool, on: SpotKind) {
    this.#tool = tool;
    this.#on = on;
    this.#dip = tool.dip();
  }
  /** Something about 0, up to half of `spread` to both sides. */
  off(spread: number): number {
    return (this.#tool.draw() - 0.5) * spread;
  }
  lay(way: Way, width: number, color: Color, how: Brushed = {}): Stroke {
    const light = 1 + this.off(0.12);
    return {
      tool: "brush",
      way,
      width: Math.max(2.4 * this.#tool.unit, width),
      from: shade(color, light),
      to: shade(color, light * 0.95),
      isFlat: false,
      seed: this.#tool.draw() * 90,
      dip: this.#dip,
      on: this.#on,
      load: 1.45,
      dry: 0.12,
      pick: 0.03,
      body: 0.36,
      wet: 0,
      ...how,
    };
  }
}

/** A tree. The more room it takes, the more shades it has. */
function* treeOf(thing: MapThing, tool: Tool): Generator<Stroke> {
  const { canvas, draw, unit } = tool;
  const meter = thing.meter * canvas.height;
  const x = thing.x * canvas.width;
  const foot = thing.y * canvas.height;
  const half = TREE.half * meter;
  const high = TREE.high * meter;
  const { dark, light } = thing;
  const brush = new Brush(tool, "tree");
  const dab = (u: number, v: number, wide: number, color: Color): Stroke => {
    const angle = brush.off(2.4);
    const reach = wide * (0.32 + 0.3 * draw());
    const at: Point = [x + u * half, foot - high * v];
    const dx = Math.cos(angle) * reach;
    const dy = Math.sin(angle) * reach;
    const way: Way = [
      [at[0] - dx, at[1] - dy],
      [at[0] + dx, at[1] + dy],
    ];
    return brush.lay(way, wide, color);
  };
  const wide = 2 * half;
  if (wide < ONE_DAB * unit) {
    yield dab(brush.off(0.3), 0.5, wide * 1.1, between(dark, light, draw()));
    return;
  }
  if (wide > HEAP * unit) {
    const shadow: Way = [[x, foot], shadowOf(tool, [x, foot], high)];
    yield brush.lay(shadow, wide * 0.34, shade(dark, 0.6), {
      body: 0.1,
      wet: 0.5,
    });
    const trunk: Way = [
      [x, foot],
      [x + brush.off(half * 0.3), foot - high * 0.4],
    ];
    yield brush.lay(trunk, wide * 0.11, BARK);
  }
  yield dab(brush.off(0.3), 0.46, wide * 0.8, shade(dark, 0.9));
  if (wide <= HEAP * unit) {
    yield dab(-0.2, 0.74, wide * 0.5, between(dark, light, 0.3 + 0.7 * draw()));
    return;
  }
  yield dab(brush.off(0.4), 0.62, wide * 0.62, dark);
  const count = Math.min(14, Math.round(4 + wide / (7 * unit)));
  for (let i = 0; i < count; i++) {
    // From the shade below to the light above, and to the side of the sun.
    const up = i / (count - 1);
    const u = brush.off(1.7) * Math.sqrt(1 - (up - 0.4) ** 2);
    const lit = clamp(up * 0.95 + u * tool.light.right * 0.3 + brush.off(0.3));
    const color = between(dark, light, lit);
    yield dab(u, 0.38 + 0.6 * up, wide * (0.42 - 0.2 * up), color);
  }
}

/** A landmark that is a tree. Its leaves are no larger than those of the others, there are only many more. */
export function* giantOf(thing: MapThing, tool: Tool): Generator<Stroke> {
  const { canvas, draw, unit } = tool;
  const meter = thing.meter * canvas.height;
  const [half, high] = [CROWN.half * TREE.high * meter, TREE.high * meter];
  const x = thing.x * canvas.width;
  const foot = thing.y * canvas.height;
  const middle = foot - high * CROWN.middle;
  const brush = new Brush(tool, "tree");
  const { dark, light } = thing;
  const shadow: Way = [
    [x - half * 0.5, foot],
    [x + half * 0.5, foot],
  ];
  yield brush.lay(shadow, high * 0.16, shade(dark, 0.9), { body: 0.1, wet: 1 });
  const trunk: Way = [
    [x, foot],
    [x + brush.off(half * 0.1), middle],
  ];
  yield brush.lay(trunk, half * 0.3, BARK);
  const width = Math.min(CROWN.leaf * unit, half * 0.42);
  const size = Math.PI * half * high * CROWN.tall;
  const count = Math.round((CROWN.coats * size) / width ** 2);
  for (let i = 0; i < count; i++) {
    // From the shade below to the light above, in each coat a little lighter.
    const up = ((i * CROWN.layers) / count) % 1;
    const coat = Math.floor((i * CROWN.layers) / count) / (CROWN.layers - 1);
    const level = 1 - 2 * up;
    const u = brush.off(2) * Math.sqrt(1 - level ** 2);
    const at: Point = [x + u * half, middle + level * high * CROWN.tall];
    const lit = up * 0.55 + coat * 0.45 + u * tool.light.right * 0.25;
    const angle = brush.off(2.4);
    const reach = width * (0.3 + 0.3 * draw());
    const [dx, dy] = [Math.cos(angle) * reach, Math.sin(angle) * reach];
    const way: Way = [
      [at[0] - dx, at[1] - dy],
      [at[0] + dx, at[1] + dy],
    ];
    const color = between(dark, light, clamp(lit - 0.2 + brush.off(0.3)));
    yield brush.lay(way, width * (1.2 - 0.4 * coat), color);
  }
}
/** The crown of such a tree: how far it reaches to each side, where its middle is, and how far it reaches up and down from there, as shares of the height, how wide a dab of leaves is, how often they cover it, and in how many coats. */
const CROWN = {
  half: 0.56,
  middle: 0.62,
  tall: 0.38,
  leaf: 14,
  coats: 3.2,
  layers: 3,
} as const;
const BARK: Color = [0.3, 0.24, 0.17];

/** The shadow of a house on the grass. */
function shadowUnder(thing: MapThing, tool: Tool): Stroke {
  const { canvas } = tool;
  const { half, wall, roof } = HOMES[thing.is === "home" ? "home" : "landmark"];
  const meter = thing.meter * canvas.height;
  const middle: Point = [
    thing.x * canvas.width,
    thing.y * canvas.height - 0.2 * half * meter,
  ];
  const way: Way = [middle, shadowOf(tool, middle, (wall + roof) * meter)];
  const brush = new Brush(tool, "house");
  return brush.lay(way, 1.5 * half * meter, [0.13, 0.27, 0.19], {
    body: 0.1,
    wet: 0.5,
  });
}

/** A house, seen from above and a little from the side: a long wall in the light, a gable in the shade, and the roof from ridge to eaves. */
function* houseOf(thing: MapThing, tool: Tool): Generator<Stroke> {
  const { canvas, unit } = tool;
  const { half, wall, roof } = HOMES[thing.is === "home" ? "home" : "landmark"];
  const meter = thing.meter * canvas.height;
  const { dark: tiles, light: plaster } = thing;
  const foot = thing.y * canvas.height;
  const side = Math.cos(thing.turn * 2) > 0 ? 1 : -1;
  const eaves = foot - wall * meter;
  const ridge = eaves - roof * meter;
  const x = (share: number): number =>
    thing.x * canvas.width + side * half * meter * share;
  const brush = new Brush(tool, "house");
  const wide = 2 * half * meter;

  yield shadowUnder(thing, tool);
  const down = function* (
    from: number,
    to: number,
    color: Color,
    top: (share: number) => number,
  ): Generator<Stroke> {
    const long = (Math.abs(to - from) * wide) / 2;
    const count = Math.max(1, Math.round(long / (9 * unit)));
    for (let i = 0; i < count; i++) {
      const at = from + ((to - from) * (i + 0.5)) / count;
      const way: Way = [
        [x(at), top(at)],
        [x(at), foot],
      ];
      yield brush.lay(way, (long / count) * 1.25, color, { isFlat: true });
    }
  };
  const CORNER = 0.2;
  const peak = (CORNER + 1) / 2;
  // The gable is on the side to which the house is turned.
  const isGableLit = tool.light.right * side > 0;
  const wallLight = isGableLit ? 0.78 : 1;
  yield* down(-1, CORNER, shade(plaster, wallLight), () => eaves);
  yield* down(CORNER, 1, shade(plaster, isGableLit ? 1 : 0.74), (at) => {
    const rise = 1 - Math.abs(at - peak) / (1 - peak);
    return eaves - rise * roof * meter * 0.85;
  });
  // The roof leans back, so its far end is a little higher and shorter.
  const slope = (peak + 1) / 2;
  const count = Math.max(2, Math.round((slope * wide) / (8 * unit)));
  for (let i = 0; i < count; i++) {
    const at = (i + 0.5) / count;
    const way: Way = [
      [x(-0.8 + (peak + 0.8) * at), ridge],
      [x(-1.12 + (CORNER + 1.2) * at), eaves + 0.4 * meter],
    ];
    const color = shade(tiles, 1.12 - 0.12 * at + brush.off(0.1));
    yield brush.lay(way, ((slope * wide) / count) * 1.15, color, {
      isFlat: true,
      dry: 0.3,
    });
  }
  const verge: Way = [
    [x(peak - 0.02), ridge + 0.1 * meter],
    [x(1.12), eaves + 0.6 * meter],
  ];
  yield brush.lay(verge, 1.3 * meter, shade(tiles, 0.66));
  if (wide < 26 * unit) return;
  // Windows and the door are only dark dabs.
  for (const [at, high] of WINDOWS) {
    const way: Way = [
      [x(at), foot - wall * meter * high],
      [x(at), foot - wall * meter * (high - 0.24)],
    ];
    yield brush.lay(way, 0.07 * wide, shade(plaster, 0.55), { body: 0.2 });
  }
}
const WINDOWS = [
  [-0.72, 0.62],
  [-0.3, 0.3],
  [0.58, 0.6],
] as const;

/** Whether something is so large that a way behind it disappears. Through a wood of small trees one sees it all the way. */
export const isTall = (thing: MapThing, { canvas, unit }: Tool): boolean =>
  thing.is !== "tree" ||
  2 * TREE.half * thing.meter * canvas.height > HIDING * unit;
const HIDING = 34;

export const thingOf = (thing: MapThing, tool: Tool): Generator<Stroke> =>
  thing.is === "tree" ? treeOf(thing, tool) : houseOf(thing, tool);

/** What a stroke of a large house is for, and how it is laid. */
const SWEEPS = {
  shadow: { body: 0.06, wet: 1, pick: 0.25, load: 1.1, dry: 0 },
  hedge: { body: 0.2, load: 1.15, pick: 0.35 },
  plane: { isPlane: true, body: 0.34, load: 1.7, dry: 0, pick: 0 },
  window: { body: 0.3 },
} as const satisfies Record<string, Brushed>;
export type SweepKind = keyof typeof SWEEPS;
export function sweepOf(
  { way, width, color }: Sweep,
  as: SweepKind,
  tool: Tool,
): Stroke {
  const there = way.map(([x, y]): Point => [
    (x + 0.5) * SPOT,
    (y + 0.5) * SPOT,
  ]);
  return new Brush(tool, "house").lay(there, width * SPOT, color, SWEEPS[as]);
}

/** Points of a line that lie so close that nothing small is missed between them. */
function finely(way: Way, step: number): Point[] {
  return way.flatMap((point, i) => {
    const next = way[i + 1];
    if (next === undefined) return [point];
    const count = Math.max(1, Math.ceil(apart(point, next) / step));
    return Array.from({ length: count }, (_, k): Point => [
      point[0] + ((next[0] - point[0]) * k) / count,
      point[1] + ((next[1] - point[1]) * k) / count,
    ]);
  });
}
/** The parts of a line that can be seen. */
function partsOf(way: Way, isHidden: (point: Point) => boolean): Point[][] {
  const parts: Point[][] = [[]];
  for (const point of way) {
    if (isHidden(point)) parts.push([]);
    else parts.at(-1)?.push(point);
  }
  return parts;
}

/** A way or a brook in long strokes, each a little over the end of the last. It may come after what stands before it, and then stops there and goes on beyond. */
export function* lineOf(
  line: MapLine,
  tool: Tool,
  isHidden: (point: Point) => boolean,
): Generator<Stroke> {
  const { canvas, unit } = tool;
  const isWay = line.is === "way";
  const brush = new Brush(tool, isWay ? "way" : "air");
  const width = Math.max(
    (isWay ? 3.4 : 2.8) * unit,
    line.width * canvas.height,
  );
  const way = line.points.map(([x, y]): Point => [
    x * canvas.width,
    y * canvas.height,
  ]);
  for (const part of partsOf(finely(way, FINELY * unit), isHidden)) {
    for (let i = 0; i + 1 < part.length; i += STRETCH) {
      const some = part.slice(i, i + STRETCH + 3).filter((_, k) => k % 2 === 0);
      if (some.length < 2 || lengthOf(some) < width) continue;
      yield brush.lay(some, width, line.color, { body: 0.3, dry: 0.05 });
    }
  }
}
/** Pixels of a usual canvas between two points of a line, and how many of them one stroke takes. */
const FINELY = 7;
const STRETCH = 12;
