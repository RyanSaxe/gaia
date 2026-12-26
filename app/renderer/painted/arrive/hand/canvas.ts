// What the painter believes lies on his canvas, on the small picture. The real canvas
// is never read, so every stroke is weighed by what a brush like his will have done.

import { clamp } from "@gaia/numbers";
import type { SpotKind } from "../seen.ts";
import type { Point, Way } from "./lines.ts";
import type { Grid } from "./raster.ts";
import type { Color, Paint, Stroke } from "./stroke.ts";

/** The warm tone that was rubbed over the canvas the day before. */
export const PRIMED: Color = [0.862, 0.775, 0.64];
/** How much bare canvas counts beside a wrong color. */
const BARE = 0.45;
/** How deep the threads of the linen lie, at four places. */
const WEAVE = [0.25, 0.45, 0.65, 0.85] as const;

const hash = (a: number, b: number): number => {
  const v = Math.sin(a * 127.1 + b * 311.7 + 126.99) * 43758.5453;
  return v - Math.floor(v);
};
/** Slow waves along a line, 0 to 1. The brush on the chip has the same. */
function wave(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const share = f * f * (3 - 2 * f);
  return hash(i, seed) * (1 - share) + hash(i + 1, seed) * share;
}

const lightOf = ([red, green, blue]: Color): number =>
  0.3 * red + 0.59 * green + 0.11 * blue;
/** Paint is never quite black, and a little stronger than what the eye sees. */
function rich(color: Color): Color {
  const light = lightOf(color);
  const of = (v: number): number =>
    clamp(Math.max(v, 0.085) + (v - light) * 0.14);
  return [of(color[0]), of(color[1]), of(color[2])];
}

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
function boxRound(way: Way, reach: number, { width, height }: Grid): Box {
  let left = 1e9;
  let top = 1e9;
  let right = -1e9;
  let bottom = -1e9;
  for (const [x, y] of way) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return {
    left: Math.max(0, Math.trunc(left - reach)),
    top: Math.max(0, Math.trunc(top - reach)),
    right: Math.min(width, Math.trunc(right + reach + 2)),
    bottom: Math.min(height, Math.trunc(bottom + reach + 2)),
  };
}

/** The square of the way from a spot to a line. It is asked some million times for a picture, so the points are not taken apart. */
function offWay(way: Way, x: number, y: number): number {
  let best = 1e9;
  let from = way[0] as Point;
  for (let i = 1; i < way.length; i++) {
    const to = way[i] as Point;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const px = x - from[0];
    const py = y - from[1];
    const along = (px * dx + py * dy) / (dx * dx + dy * dy + 1e-9);
    const share = Math.min(1, Math.max(0, along));
    const u = px - share * dx;
    const v = py - share * dy;
    const off = u * u + v * v;
    if (off < best) best = off;
    from = to;
  }
  return best;
}

/** A way with its length, which a brush overruns a little at both ends. */
class Track {
  readonly #way: Way;
  readonly #lengths: number[] = [0];
  readonly #over: number;
  /** Of the spot that was asked for last: the square of its way to the line, how far along it lies, and how far beside it. */
  off = 0;
  along = 0;
  beside = 0;

  constructor(way: Way, over: number) {
    this.#way = way;
    this.#over = over;
    for (let i = 1; i < way.length; i++) {
      const [ax, ay] = way[i - 1] as Point;
      const [bx, by] = way[i] as Point;
      this.#lengths.push(this.length + Math.hypot(bx - ax, by - ay));
    }
  }
  get length(): number {
    return this.#lengths.at(-1) as number;
  }
  ask(x: number, y: number): void {
    this.off = 1e9;
    const last = this.#way.length - 2;
    for (let i = 0; i <= last; i++) {
      const [ax, ay] = this.#way[i] as Point;
      const [bx, by] = this.#way[i + 1] as Point;
      const dx = bx - ax;
      const dy = by - ay;
      const l = Math.sqrt(dx * dx + dy * dy) + 1e-6;
      const from = i === 0 ? -this.#over / l : 0;
      const to = i === last ? 1 + this.#over / l : 1;
      const share = Math.min(
        to,
        Math.max(from, ((x - ax) * dx + (y - ay) * dy) / (l * l)),
      );
      const u = x - ax - share * dx;
      const v = y - ay - share * dy;
      const off = u * u + v * v;
      if (off >= this.off) continue;
      this.off = off;
      this.along = (this.#lengths[i] as number) + share * l;
      this.beside = (dx * v - dy * u) / l;
    }
  }
}

/** A stroke in the measure of the small picture. */
interface Brush extends Paint {
  readonly radius: number;
  readonly over: number;
  readonly length: number;
  /** How many tufts its hairs stand in. */
  readonly tufts: number;
  readonly isFlat: boolean;
  readonly seed: number;
}
/** What a brush does to one spot. */
interface Touch {
  /** How far along the stroke it lies, 0 to 1. */
  readonly way: number;
  readonly cover: number;
  readonly hairs: number;
  /** Whether the hairs surely come there: they begin on a slant, and do not all end at once. */
  readonly isSure: boolean;
}

function coverOf(
  { load, dry, wet }: Paint,
  at: { way: number; hairs: number; edge: number; rim: number },
  filled: number,
): number {
  const { way, hairs, edge, rim } = at;
  const full =
    load * (1 - dry * Math.max(0, way) ** 1.5) +
    (hairs - 0.5) * 0.95 * (0.35 + 0.65 * dry) -
    0.3 * edge ** 5;
  // Paint stays on the threads first, and in the hollows between them last.
  let cover = 0;
  for (const depth of WEAVE) {
    cover += clamp((full - 0.1 - 0.58 * depth * filled) / 0.3) / 4;
  }
  cover *= rim;
  return wet > 0 ? cover * ((1 - edge * edge) ** (wet * 0.9) * 0.9) : cover;
}

function touchOf(
  brush: Brush,
  { off, along, beside }: Track,
  thick: number,
): Touch | undefined {
  const { radius, over, length, seed, isFlat } = brush;
  if (off > radius * radius) return undefined;
  const side = beside / radius;
  const way = (along + over) / length;
  const lag =
    (0.5 - wave((side + 1) * 2.3 + seed, seed + 4)) * 0.7 + side * side * 0.3;
  const end = way + (lag * radius) / length;
  if (end > 1) return undefined;
  const press =
    Math.min(1, (isFlat ? 0.9 : 0.6) + way * 2.6) *
    Math.min(1, 0.62 + (1 - way) * 2.4);
  const reach = radius * press;
  const far = Math.sqrt(off);
  if (far > reach + 0.5) return undefined;
  const hairs = wave((side + 1) * brush.tufts * 0.5 + seed, seed) * 0.62 + 0.19;
  const edge = Math.min(1, far / reach);
  const filled = 1 - Math.min(0.75, thick * 1.5);
  const rim = Math.min(1, reach - far + 0.5);
  const cover = coverOf(brush, { way, hairs, edge, rim }, filled);
  if (cover <= 0) return undefined;
  const slant = 0.42 + 0.26 * side * (seed > 45 ? 1 : -1) + 0.16 * side * side;
  const isBegun = !isFlat || along + over > radius * slant;
  const isSure = cover > 0.6 && end < 0.92 && isBegun;
  return { way, cover, hairs, isSure };
}

export interface BelievedOrder {
  /** Canvas pixels to a spot. */
  readonly scale: number;
  readonly unit: number;
  /** Whether another picture hangs there already, of which nothing may be left. */
  readonly isOver: boolean;
  readonly draw: () => number;
}

export class Believed {
  readonly colors: Float32Array;
  /** How much every spot still wants any paint at all. */
  readonly bare: Float32Array;
  readonly #thick: Float32Array;
  readonly #grid: Grid;
  readonly #order: BelievedOrder;

  constructor(grid: Grid, order: BelievedOrder) {
    const count = grid.width * grid.height;
    this.#grid = grid;
    this.#order = order;
    this.colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) this.colors.set(PRIMED, i * 3);
    this.bare = new Float32Array(count).fill(BARE);
    this.#thick = new Float32Array(count);
  }

  /** How far a spot is from a picture. */
  wrong(i: number, picture: Float32Array): number {
    const k = i * 3;
    const red = (this.colors[k] as number) - (picture[k] as number);
    const green = (this.colors[k + 1] as number) - (picture[k + 1] as number);
    const blue = (this.colors[k + 2] as number) - (picture[k + 2] as number);
    return (
      Math.sqrt(red * red + green * green + blue * blue) +
      (this.bare[i] as number)
    );
  }
  /** One steps back and sees where the canvas still shows. */
  look(): void {
    for (let i = 0; i < this.bare.length; i++) {
      this.bare[i] = clamp(1 - (this.#thick[i] as number) / 0.08) * 0.7;
    }
  }

  /** How much better a picture gets if this way is painted so wide in this color. A wide brush is asked at fewer spots. */
  gain(
    { picture, care }: { picture: Float32Array; care: Float32Array },
    way: Way,
    radius: number,
    color: Color,
  ): { better: number; spots: number } {
    const step = Math.max(1, Math.round(radius / 4));
    const { left, top, right, bottom } = boxRound(way, radius, this.#grid);
    let better = 0;
    let spots = 0;
    for (let y = top; y < bottom; y += step) {
      for (let x = left; x < right; x += step) {
        if (offWay(way, x, y) > radius * radius) continue;
        const i = y * this.#grid.width + x;
        const rest = offColor(picture, i, color);
        better += (care[i] as number) * (this.wrong(i, picture) - rest);
        spots++;
      }
    }
    return { better: better * step * step, spots };
  }

  /** Lays a stroke. `isFlat` is told by its width if nobody says it. */
  lay(
    way: Way,
    width: number,
    colors: { readonly from: Color; readonly to: Color },
    how: Paint & { on: SpotKind; dip: number; isFlat?: boolean },
  ): Stroke {
    const { scale, unit, draw } = this.#order;
    const from = rich(colors.from);
    const to = rich(colors.to);
    const radius = width / 2 / scale;
    const isFlat = how.isFlat ?? width > 11 * unit;
    const over = radius * (isFlat ? 0.3 : 0.45);
    const seed = draw() * 90;
    const track = new Track(way, over);
    const { load, dry, pick, wet, on, dip } = how;
    const { from: seen } = colors;
    const body =
      how.body * (0.5 + 0.3 * seen[0] + 0.59 * seen[1] + 0.11 * seen[2]);
    const brush = {
      radius,
      over,
      isFlat,
      seed,
      load,
      dry,
      pick,
      body,
      wet,
      length: track.length + 1e-6 + 2 * over,
      tufts: Math.max(1, width / (3.4 * unit)),
    };
    const box = boxRound(way, radius + over, this.#grid);
    for (let y = box.top; y < box.bottom; y++) {
      for (let x = box.left; x < box.right; x++) {
        track.ask(x, y);
        this.#touch(y * this.#grid.width + x, brush, track, { from, to });
      }
    }
    const half = scale / 2;
    return {
      tool: "brush",
      width,
      from,
      to,
      isFlat,
      seed,
      dip,
      on,
      load,
      dry,
      pick,
      body,
      wet,
      way: way.map(([x, y]) => [x * scale + half, y * scale + half]),
    };
  }
  #touch(
    i: number,
    brush: Brush,
    track: Track,
    { from, to }: { from: Color; to: Color },
  ): void {
    const thick = this.#thick[i] as number;
    const touch = touchOf(brush, track, thick);
    if (touch === undefined) return;
    const { way, cover, hairs, isSure } = touch;
    for (let k = 0; k < 3; k++) {
      const color = (from[k] as number) * (1 - way) + (to[k] as number) * way;
      const old = this.colors[i * 3 + k] as number;
      this.colors[i * 3 + k] = old + (color - old) * cover * (1 - brush.pick);
    }
    this.#thick[i] =
      thick * (1 - 0.55 * cover) + cover * brush.body * (0.25 + 0.95 * hairs);
    const isInside = Math.sqrt(track.off) < 0.85 * brush.radius;
    if (isInside && (!this.#order.isOver || isSure)) this.bare[i] = 0;
  }
}

/** How far a color is from a spot of a picture. */
export function offColor(
  picture: Float32Array,
  i: number,
  color: Color,
): number {
  const k = i * 3;
  const red = color[0] - (picture[k] as number);
  const green = color[1] - (picture[k + 1] as number);
  const blue = color[2] - (picture[k + 2] as number);
  return Math.sqrt(red * red + green * green + blue * blue);
}
