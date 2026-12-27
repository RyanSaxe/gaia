// The finer hand. It has a picture before it and goes over it brush by brush, the
// widest first: a stroke runs along the form, ends where its color ends, and is laid
// only if it makes the painting clearly better under its whole width.

import { type Point, type Way, lengthOf, apart } from "../hand/lines.ts";
import { type Grid, blur, flat, flow, greyOf } from "../hand/raster.ts";
import type { Color, Stroke } from "../hand/stroke.ts";

/** Canvas pixels to a spot of the pictures he works from here. */
export const SPOT = 2;

/** One brush, and what it is used for. Widths are in pixels of a usual canvas, lengths in radii. */
interface Layer {
  readonly width: number;
  /** Over how many spots the picture is seen as flat shapes. 0 is the picture itself. */
  readonly flat: number;
  /** How wrong a place has to be before he looks at it, and how much better a stroke has to make it. */
  readonly wrong: number;
  readonly better: number;
  readonly long: number;
  readonly short: number;
}
/** Brushes for the land: brisker and crisper so coastlines and hills read early without a chunky block stage. */
export const LAND = {
  ground: {
    width: 72,
    flat: 8,
    wrong: 0.05,
    better: 0.03,
    long: 10,
    short: 5.5,
  },
  land: {
    width: 34,
    flat: 6,
    wrong: 0.05,
    better: 0.03,
    long: 12,
    short: 4.5,
  },
  shapes: {
    width: 18,
    flat: 3,
    wrong: 0.07,
    better: 0.04,
    long: 14,
    short: 4.5,
  },
} as const satisfies Record<string, Layer>;
export type LandLayer = keyof typeof LAND;

/** A picture as one brush sees it. */
export interface Look {
  readonly colors: Float32Array;
  /** The direction of a brush over every spot, as an angle. */
  readonly along: Float32Array;
}
export function lookOf(
  colors: Float32Array,
  grid: Grid,
  { width, flat: reach }: Layer,
): Look {
  const grey = blur(greyOf(colors), grid, 1, 1);
  const sigma = Math.max(2, width / SPOT / 1.6);
  return {
    colors: flat(colors, grid, reach),
    along: flow(grey, grid, sigma).along,
  };
}

/** One brush with what it sees. */
interface Pass {
  readonly layer: Layer;
  readonly look: Look;
}
/** What a finished thing is worth to a stroke that would go over it. */
const SPOILT = 0.6;
/** What bare canvas is worth. */
const BARE = 0.4;
/** How far a color may go off along one stroke. */
export const ASTRAY = 0.1;
/** A brush is a little narrower than its width, since its edge is uneven. */
const SURE = 0.86;
/** A flat brush ends unevenly. So far before the ends of its way, beside half its width, it is sure to have covered everything. */
const UNEVEN = 0.9;
/** The wide first coats dry thinner. */
const THIN = 0.6;
/** He goes on from place to place, not in rows. In spots. */
const PLACE = { across: 60, down: 46 } as const;

export class Fine {
  readonly #grid: Grid;
  readonly #unit: number;
  readonly #draw: () => number;
  /** What lies on the canvas, as he believes. */
  readonly #colors: Float32Array;
  readonly #isWet: Uint8Array;
  /** Where something is finished that the land must not be painted over. */
  readonly #isTaken: Uint8Array;
  readonly #asked: Int32Array;
  #ask = 0;
  dip = 0;

  /** `unit` says how large the canvas is beside a usual one. */
  constructor(grid: Grid, unit: number, draw: () => number) {
    const count = grid.width * grid.height;
    this.#grid = grid;
    this.#unit = unit;
    this.#draw = draw;
    this.#colors = new Float32Array(count * 3);
    this.#isWet = new Uint8Array(count);
    this.#isTaken = new Uint8Array(count);
    this.#asked = new Int32Array(count);
  }

  isTaken(i: number): boolean {
    return this.#isTaken[i] === 1;
  }
  /** Nobody paints land over these from now on. */
  take(spots: Iterable<number>): void {
    for (const i of spots) this.#isTaken[i] = 1;
  }
  /** The color that lies on a spot, as he believes. */
  colorAt(i: number): Color {
    return colorAt(this.#colors, i);
  }
  /** A stroke that somebody else laid. */
  believe({ way, width, from }: Stroke): void {
    const spots = way.map(([x, y]): Point => [x / SPOT - 0.5, y / SPOT - 0.5]);
    const radius = Math.max(0.6, (width / 2 / SPOT) * SURE);
    this.#lay(spots, radius, from);
  }

  /** Goes over the land where `isMine` is 1, with one brush after the other. */
  *paint(isMine: Uint8Array, passes: readonly Pass[]): Generator<Stroke> {
    for (const { layer, look } of passes) {
      const radius = (layer.width * this.#unit) / SPOT / 2;
      for (const cell of this.#cellsOf(isMine, radius * 1.15)) {
        const stroke = this.#strokeFrom(cell, { isMine, look, layer, radius });
        if (stroke !== undefined) yield stroke;
      }
    }
  }

  /** The places he looks at, in the order in which he goes there. */
  #cellsOf(isMine: Uint8Array, size: number): Cell[] {
    const { width, height } = this.#grid;
    const cells: (Cell & { readonly turn: number })[] = [];
    for (let y = size / 2; y < height; y += size) {
      for (let x = size / 2; x < width; x += size) {
        const i = Math.floor(y) * width + Math.floor(x);
        if (isMine[i] !== 1) continue;
        const row = Math.floor(y / PLACE.down);
        const place = Math.floor((x + (row % 2) * 25) / PLACE.across);
        const turn = row * 1000 + place + this.#draw() * 0.9;
        cells.push({ x, y, size, turn });
      }
    }
    return cells.toSorted((a, b) => a.turn - b.turn);
  }

  #strokeFrom(cell: Cell, work: Work): Stroke | undefined {
    const start = this.#wrongestIn(cell, work);
    if (start === undefined) return undefined;
    const { look, layer, radius } = work;
    const color = colorAt(look.colors, start);
    const way = this.#wayFrom(start, color, work);
    const mixed = this.#mixedAlong(way, color, work);
    const middle = way.length >> 2;
    const inner = way.length > 5 ? way.slice(middle, -middle) : way;
    let best: { way: Way; radius: number; gain: number } | undefined;
    for (const [some, share] of [
      [way, 1],
      [way, 0.66],
      [inner, 1],
    ] as const) {
      const width = radius * share;
      const { gain, spots } = this.#gain(some, width * SURE, mixed, work);
      const isWorthIt = spots > 0 && gain / spots > layer.better;
      if (isWorthIt && gain > (best?.gain ?? 0)) {
        best = { way: some, radius: width, gain };
      }
    }
    if (best === undefined) return undefined;
    this.#lay(inside(best.way, best.radius), best.radius * SURE, mixed);
    return this.#strokeOf(best.way, best.radius, mixed);
  }
  #strokeOf(way: Way, radius: number, color: Color): Stroke {
    const light = 1 + (this.#draw() - 0.5) * 0.07;
    const last = way.length - 1;
    const points =
      way.length > 6 ? way.filter((_, i) => i % 2 === 0 || i === last) : way;
    return {
      tool: "brush",
      way: points.map(([x, y]): Point => [
        (over(x, this.#grid.width - 1, radius) + 0.5) * SPOT,
        (over(y, this.#grid.height - 1, radius) + 0.5) * SPOT,
      ]),
      width: radius * 2 * SPOT,
      from: lit(color, light),
      to: lit(color, 2 - light),
      isFlat: true,
      seed: this.#draw() * 90,
      dip: ++this.dip,
      on: "ground",
      load: 1.42,
      dry: 0.18,
      pick: 0.04,
      body: 0.34,
      wet: 0.18,
    };
  }

  /** The spot of a place that is most wrong, unless the whole place is good enough. */
  #wrongestIn({ x, y, size }: Cell, work: Work): number | undefined {
    const { isMine, look, layer } = work;
    const { width, height } = this.#grid;
    const bottom = Math.min(height, y + size / 2);
    const right = Math.min(width, x + size / 2);
    let sum = 0;
    let count = 0;
    let most = -1;
    let at = 0;
    for (let v = Math.max(0, Math.round(y - size / 2)); v < bottom; v++) {
      for (let u = Math.max(0, Math.round(x - size / 2)); u < right; u++) {
        const i = v * width + u;
        if (isMine[i] !== 1) continue;
        const wrong = this.#wrongAt(look.colors, i);
        sum += wrong;
        count++;
        if (wrong <= most) continue;
        most = wrong;
        at = i;
      }
    }
    return count > 0 && sum / count >= layer.wrong ? at : undefined;
  }
  #wrongAt(picture: Float32Array, i: number): number {
    if (this.#isWet[i] !== 1) return 1;
    return apartIn(this.#colors, picture, i);
  }

  /** From a spot to both sides along the form, as long as its color goes on. */
  #wayFrom(start: number, color: Color, work: Work): Way {
    const { look, layer, radius } = work;
    const { width } = this.#grid;
    const most = layer.long * radius;
    const x = start % width;
    const y = Math.floor(start / width);
    const ahead = this.#follow([x, y], 1, most / 2, color, work);
    const back = this.#follow([x, y], -1, most / 2, color, work);
    const way: Way = [...back.toReversed(), [x, y], ...ahead];
    const { short } = layer;
    if (lengthOf(way) >= short * radius) return way;
    const angle = look.along[start] as number;
    const dx = Math.cos(angle) * short * radius * 0.55;
    const dy = Math.sin(angle) * short * radius * 0.55;
    return [
      [x - dx, y - dy],
      [x + dx, y + dy],
    ];
  }
  #follow(
    from: Point,
    turn: 1 | -1,
    far: number,
    color: Color,
    { look, radius }: Work,
  ): Point[] {
    const { width } = this.#grid;
    const step = Math.max(0.8, radius * 0.7);
    const points: Point[] = [];
    let at = from;
    let before: Point | undefined;
    for (let length = 0; length < far; length += step) {
      const i = Math.round(at[1]) * width + Math.round(at[0]);
      const angle = look.along[i] as number;
      const heading = headingFrom(before, angle, turn);
      const next: Point = [
        at[0] + heading[0] * step,
        at[1] + heading[1] * step,
      ];
      if (!isWithin(next, this.#grid)) break;
      const j = Math.round(next[1]) * width + Math.round(next[0]);
      const off = offColor(look.colors, j, color);
      if (off > ASTRAY) break;
      const wrong = this.#wrongAt(look.colors, j);
      if (wrong < off && length > radius) break;
      at = next;
      before = heading;
      points.push(at);
    }
    return points;
  }
  /** The mean color under a stroke, where it is about the one he looked for. */
  #mixedAlong(way: Way, color: Color, { look }: Work): Color {
    const { width, height } = this.#grid;
    let [red, green, blue, count] = [0, 0, 0, 0];
    for (const [x, y] of way) {
      const u = Math.min(width - 1, Math.max(0, Math.round(x)));
      const v = Math.min(height - 1, Math.max(0, Math.round(y)));
      const i = v * width + u;
      if (offColor(look.colors, i, color) >= ASTRAY) continue;
      const under = colorAt(look.colors, i);
      red += under[0];
      green += under[1];
      blue += under[2];
      count++;
    }
    return count === 0 ? color : [red / count, green / count, blue / count];
  }

  /** How much better the painting gets under a stroke. */
  #gain(
    way: Way,
    radius: number,
    color: Color,
    { isMine, look }: Work,
  ): { gain: number; spots: number } {
    const ask = ++this.#ask;
    let gain = 0;
    let spots = 0;
    for (const [x, y] of spotsUnder(way, radius, this.#grid)) {
      const i = y * this.#grid.width + x;
      if (this.#asked[i] === ask) continue;
      this.#asked[i] = ask;
      spots++;
      const isSpoilt = isMine[i] !== 1 && this.#isTaken[i] === 1;
      const now =
        this.#isWet[i] === 1 ? apartIn(this.#colors, look.colors, i) : BARE;
      gain += isSpoilt ? -SPOILT : now - offColor(look.colors, i, color);
    }
    return { gain, spots };
  }
  #lay(way: Way, radius: number, color: Color): void {
    const isThin = radius * SPOT * 2 > 60 * this.#unit;
    const sure = isThin ? radius * THIN : radius;
    for (const [x, y] of spotsUnder(way, sure, this.#grid)) {
      const i = y * this.#grid.width + x;
      this.#isWet[i] = 1;
      for (let k = 0; k < 3; k++) {
        const old = this.#colors[i * 3 + k] as number;
        const goal = color[k as 0 | 1 | 2];
        this.#colors[i * 3 + k] = old + (goal - old) * 0.9;
      }
    }
  }
}

interface Cell {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}
interface Work {
  readonly isMine: Uint8Array;
  readonly look: Look;
  readonly layer: Layer;
  /** In spots. */
  readonly radius: number;
}

export const colorAt = (picture: Float32Array, i: number): Color => [
  picture[i * 3] as number,
  picture[i * 3 + 1] as number,
  picture[i * 3 + 2] as number,
];
const lit = ([red, green, blue]: Color, light: number): Color => [
  Math.min(1, red * light),
  Math.min(1, green * light),
  Math.min(1, blue * light),
];
function apartIn(a: Float32Array, b: Float32Array, i: number): number {
  const red = (a[i * 3] as number) - (b[i * 3] as number);
  const green = (a[i * 3 + 1] as number) - (b[i * 3 + 1] as number);
  const blue = (a[i * 3 + 2] as number) - (b[i * 3 + 2] as number);
  return Math.sqrt(red * red + green * green + blue * blue);
}
export function offColor(
  picture: Float32Array,
  i: number,
  color: Color,
): number {
  const red = (picture[i * 3] as number) - color[0];
  const green = (picture[i * 3 + 1] as number) - color[1];
  const blue = (picture[i * 3 + 2] as number) - color[2];
  return Math.sqrt(red * red + green * green + blue * blue);
}
/** Near the edge of the canvas a stroke goes on over it, or bare linen would show there. */
const OVER = 0.7;
function over(at: number, last: number, radius: number): number {
  const before = Math.max(0, radius - at);
  const beyond = Math.max(0, radius - (last - at));
  return at + (beyond - before) * OVER;
}
/** A way without its ends. */
function inside(way: Way, radius: number): Way {
  const [from, next] = [way[0] as Point, way[1] as Point];
  const [before, to] = [way.at(-2) as Point, way.at(-1) as Point];
  const nearer = (end: Point, other: Point): Point => {
    const long = apart(end, other);
    const share = Math.min(0.45, (UNEVEN * radius) / Math.max(1e-6, long));
    return [
      end[0] + (other[0] - end[0]) * share,
      end[1] + (other[1] - end[1]) * share,
    ];
  };
  return [nearer(from, next), ...way.slice(1, -1), nearer(to, before)];
}
const isWithin = ([x, y]: Point, { width, height }: Grid): boolean =>
  x >= 0 && y >= 0 && x <= width - 1 && y <= height - 1;
/** Along the form, but no arm turns at once. */
function headingFrom(
  before: Point | undefined,
  angle: number,
  turn: 1 | -1,
): Point {
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  if (before === undefined) return [x * turn, y * turn];
  const back = x * before[0] + y * before[1] < 0 ? -1 : 1;
  const u = x * back * 0.6 + before[0] * 0.4;
  const v = y * back * 0.6 + before[1] * 0.4;
  const length = Math.hypot(u, v);
  return [u / length, v / length];
}
/** All spots under a stroke. One may come more than once. */
export function* spotsUnder(
  way: Way,
  radius: number,
  { width, height }: Grid,
): Generator<Point> {
  for (let i = 1; i < way.length; i++) {
    const [ax, ay] = way[i - 1] as Point;
    const [bx, by] = way[i] as Point;
    const dx = bx - ax;
    const dy = by - ay;
    const square = dx * dx + dy * dy + 1e-9;
    const bottom = Math.min(height - 1, Math.max(ay, by) + radius);
    const right = Math.min(width - 1, Math.max(ax, bx) + radius);
    const top = Math.max(0, Math.floor(Math.min(ay, by) - radius));
    const left = Math.max(0, Math.floor(Math.min(ax, bx) - radius));
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const along = ((x - ax) * dx + (y - ay) * dy) / square;
        const share = Math.min(1, Math.max(0, along));
        const u = x - ax - share * dx;
        const v = y - ay - share * dy;
        if (u * u + v * v <= radius * radius) yield [x, y];
      }
    }
  }
}
