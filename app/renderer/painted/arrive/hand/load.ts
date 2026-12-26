// One load of the brush: one color, and everything within reach that wants it.

import type { SpotKind } from "../seen.ts";
import { type Believed, offColor } from "./canvas.ts";
import type { Care, Eyes } from "./eyes.ts";
import {
  type Point,
  type Way,
  apart,
  endOf,
  lengthOf,
  middleOf,
} from "./lines.ts";
import type { Color, Paint, Stroke } from "./stroke.ts";

/** How he works on something. All distances are in brushes, `reach` is a share of the picture's width. */
export interface How {
  /** How far from one spot he goes on with one color. */
  readonly reach: number;
  /** How far round a spot he looks to see how wrong it is, as a share of the reach. */
  readonly near?: number;
  readonly long: number;
  /** How far the color under a stroke may differ from its own. */
  readonly stop: number;
  /** The narrowest radius, in spots, down to which a brush adapts itself to the shape it paints. Without it, all are about as wide as they are asked for. */
  readonly fit?: number;
  /** Whether crowns are still laid in dark. */
  readonly isUnder?: boolean;
  /** How much he begins with the upper part. */
  readonly down?: number;
  readonly load?: number;
  readonly dry?: number;
  readonly body: number;
  readonly wet?: number;
  readonly pick: number;
}

export interface Tools {
  readonly eyes: Eyes;
  readonly canvas: Believed;
  readonly draw: () => number;
  readonly scale: number;
  readonly unit: number;
}

/** The picture as it is seen for this load. */
export interface Look {
  readonly picture: Float32Array;
  readonly along: Float32Array;
  readonly care: Float32Array;
  readonly room?: Float32Array;
}

export interface LoadOrder {
  readonly look: Look;
  readonly width: number;
  readonly name: Care;
  readonly how: How;
  readonly goal: Point;
  readonly dip: number;
  /** The kinds a stroke may go over. */
  readonly mine: ReadonlySet<SpotKind>;
}

/** Only on these a brush goes a long way. Leaves and grass want short strokes, unless it is wide. */
const LONG: ReadonlySet<SpotKind> = new Set(["air", "house"]);
const CROWNS: ReadonlySet<SpotKind> = new Set(["tree", "beds"]);
/** Shares of the asked width a brush may have. */
const WIDTHS = [0.5, 0.7, 0.9, 1.1, 1.25] as const;
const TURN = 6.2832;

interface Offer {
  way: Way;
  radius: number;
  better: number;
}

export class Load {
  readonly #tools: Tools;
  readonly #order: LoadOrder;
  readonly #on: SpotKind;
  readonly #radius: number;
  /** The spots within reach, how near each is, how wrong, and how much it wants the color. */
  readonly #spots: number[] = [];
  readonly #near: number[] = [];
  readonly #wrong: Float32Array;
  readonly #wants: Float32Array;
  #color: Color = [0, 0, 0];
  #last: Point | undefined;

  constructor(tools: Tools, order: LoadOrder) {
    const { eyes, scale, unit } = tools;
    const { width } = eyes.seen;
    this.#tools = tools;
    this.#order = order;
    this.#radius = (order.width * unit) / 2 / scale;
    this.#on = eyes.kinds[order.goal[1] * width + order.goal[0]] as SpotKind;
    this.#gather();
    this.#wrong = new Float32Array(this.#spots.length);
    this.#wants = new Float32Array(this.#spots.length);
  }

  get #reach(): number {
    return this.#order.how.reach * this.#tools.eyes.seen.width;
  }
  #gather(): void {
    const { eyes } = this.#tools;
    const { goal, look, mine } = this.#order;
    const { width, height } = eyes.seen;
    const reach = this.#reach;
    const far = Math.ceil(reach * 1.9);
    const step = Math.max(1, Math.round(far / 32));
    const bottom = Math.min(height, goal[1] + far);
    const right = Math.min(width, goal[0] + far);
    for (let y = Math.max(0, goal[1] - far); y < bottom; y += step) {
      for (let x = Math.max(0, goal[0] - far); x < right; x += step) {
        const i = y * width + x;
        if (!mine.has(eyes.kinds[i] as SpotKind)) continue;
        const off = (x - goal[0]) ** 2 + (y - goal[1]) ** 2;
        const near =
          Math.exp(-off / (2 * (reach * 0.6) ** 2)) * (look.care[i] as number);
        if (near <= 0.01) continue;
        this.#spots.push(i);
        this.#near.push(near);
      }
    }
  }
  #compare(): void {
    const { canvas } = this.#tools;
    const { picture } = this.#order.look;
    this.#spots.forEach((i, q) => {
      this.#wrong[q] = canvas.wrong(i, picture);
    });
  }
  /** How much every spot wants a color, and all of them together. */
  #want(color: Color): number {
    const { picture } = this.#order.look;
    let sum = 0;
    for (let q = 0; q < this.#spots.length; q++) {
      const off = offColor(picture, this.#spots[q] as number, color);
      const wants =
        Math.max(0, (this.#wrong[q] as number) - 1.15 * off) *
        (this.#near[q] as number);
      this.#wants[q] = wants;
      sum += wants;
    }
    return sum;
  }
  /** A spot, the more likely the more it wants. */
  #pick(sum: number): number {
    let left = this.#tools.draw() * sum;
    let q = 0;
    for (; q < this.#spots.length - 1; q++) {
      left -= this.#wants[q] as number;
      if (left <= 0) break;
    }
    return this.#spots[q] as number;
  }
  /** Mixes the color that puts most right here. Says whether anything was wrong. */
  #mix(): boolean {
    if (this.#spots.length === 0) return false;
    this.#compare();
    let sum = 0;
    for (let q = 0; q < this.#spots.length; q++) {
      const wants = (this.#wrong[q] as number) * (this.#near[q] as number);
      this.#wants[q] = wants;
      sum += wants;
    }
    if (sum <= 0) return false;
    const { picture } = this.#order.look;
    const tries = Array.from({ length: 10 }, () =>
      colorAt(picture, this.#pick(sum)),
    );
    let most = -1;
    for (const color of tries) {
      const wants = this.#want(color);
      if (wants <= most) continue;
      most = wants;
      this.#color = color;
    }
    return true;
  }

  // The way of a stroke

  /** Whether a stroke may go over a spot: it belongs to the same thing, and the color fits. A little past the edge of the picture it always ends. */
  #goesOn(x: number, y: number): boolean {
    const { eyes } = this.#tools;
    const { look, how, mine } = this.#order;
    const { width, height } = eyes.seen;
    if (y < -4 || x < -4 || y >= height + 4 || x >= width + 4) return false;
    const i = spotAt(eyes.seen, x, y);
    return (
      mine.has(eyes.kinds[i] as SpotKind) &&
      mostOff(look.picture, i, this.#color) <= how.stop
    );
  }
  /** From a spot along the form, as long as the color fits and the thing goes on. An arm swings: it hardly changes its direction. */
  #follow([x0, y0]: Point, step: number, most: number, turn: 1 | -1): Point[] {
    const { eyes } = this.#tools;
    const { look } = this.#order;
    const points: Point[] = [];
    let x = x0;
    let y = y0;
    let before: Point | undefined;
    let bent = 0;
    for (let k = 0; k < most; k++) {
      const angle = look.along[spotAt(eyes.seen, x, y)] as number;
      const wish: Point = [Math.cos(angle) * turn, Math.sin(angle) * turn];
      const heading: Point = before === undefined ? wish : swung(before, wish);
      if (before !== undefined) {
        bent += Math.abs(before[0] * heading[1] - before[1] * heading[0]);
        if (bent > 0.55) break;
      }
      x += heading[0] * step;
      y += heading[1] * step;
      if (!this.#goesOn(x, y)) break;
      points.push([x, y]);
      before = heading;
    }
    return points;
  }
  /** Weighs a way, and keeps it if it is the best so far. */
  #weigh(best: Offer | undefined, way: Way, radius: number): Offer | undefined {
    const { canvas } = this.#tools;
    const { look, width } = this.#order;
    const { better, spots } = canvas.gain(
      look,
      way,
      radius * 0.92,
      this.#color,
    );
    if (width < 16 && better < 0.03 * spots) return best;
    const worth = better * this.#handy(way);
    return worth > (best?.better ?? 0) ? { way, radius, better: worth } : best;
  }
  /** What lies near the last stroke is worth more. */
  #handy(way: Way): number {
    if (this.#last === undefined) return 1;
    const far = apart(this.#last, middleOf(way));
    return 0.55 + 0.45 * Math.exp(-far / (this.#reach * 0.9));
  }
  /** The edge of a roof, a beam, the bar of a window: one long mark. */
  #alongEdges(edges: readonly Way[]): Offer | undefined {
    const { draw } = this.#tools;
    const r = this.#radius;
    let best: Offer | undefined;
    for (let k = 0; k < Math.min(22, edges.length); k++) {
      const edge = edges[Math.trunc(draw() * edges.length)] as Way;
      const [ax, ay] = edge[0] as Point;
      const [bx, by] = endOf(edge);
      const length = Math.hypot(bx - ax, by - ay) + 1e-6;
      const ux = (bx - ax) / length;
      const uy = (by - ay) / length;
      for (const side of [-0.9, 0, 0.9]) {
        const x = -uy * side * r;
        const y = ux * side * r;
        const bend = bellOf(draw) * 0.5;
        const way: Way = [
          [ax - ux + x, ay - uy + y],
          [(ax + bx) / 2 + x - uy * bend, (ay + by) / 2 + y + ux * bend],
          [bx + ux + x, by + uy + y],
        ];
        best = this.#weigh(best, way, r * (draw() < 0.5 ? 0.7 : 1));
      }
    }
    return best;
  }
  #radiusAt(i: number): number {
    const { draw, canvas } = this.#tools;
    const { look, how } = this.#order;
    const r = this.#radius;
    if (look.room === undefined) {
      return r * (WIDTHS[Math.trunc(draw() * WIDTHS.length)] as number);
    }
    const room = (look.room[i] as number) * (0.8 + 0.5 * draw());
    const least = (canvas.bare[i] as number) > 0 ? r * 0.55 : 0;
    return Math.min(r, Math.max(how.fit ?? 0, room, least));
  }
  #alongForm(sum: number): { way: Way; radius: number } {
    const { eyes, draw } = this.#tools;
    const { look, how, width, name } = this.#order;
    const i = this.#pick(sum);
    const x = i % eyes.seen.width;
    const y = Math.floor(i / eyes.seen.width);
    const radius = this.#radiusAt(i);
    const isLine = name === "post" || name === "small";
    const isLong = LONG.has(this.#on) || width > 17 || isLine;
    const share = 0.5 + 0.5 * draw();
    const steps = Math.trunc((share * (isLong ? how.long : 1.6)) / 0.8);
    const most = Math.max(1, steps);
    const ahead = this.#follow([x, y], radius * 0.8, most, 1);
    const back = this.#follow([x, y], radius * 0.8, most, -1);
    const way: Way = [...back.toReversed(), [x, y], ...ahead];
    if (way.length > 1) return { way, radius };
    const angle = look.along[i] as number;
    const dx = Math.cos(angle) * radius * 0.7;
    const dy = Math.sin(angle) * radius * 0.7;
    const dab: Way = [
      [x - dx, y - dy],
      [x + dx, y + dy],
    ];
    return { way: dab, radius };
  }
  /** The best stroke in this color, unless nothing here wants it any more. */
  #next(edges: readonly Way[]): Offer | undefined {
    this.#compare();
    const sum = this.#want(this.#color);
    if (sum <= 1e-3) return undefined;
    const { width, how, name } = this.#order;
    let best = this.#alongEdges(edges);
    let tries = width > 60 ? 18 : 34;
    if (how.fit !== undefined) tries = 16;
    for (let k = 0; k < tries; k++) {
      const { way, radius } = this.#alongForm(sum);
      const isStroke = width >= 30 || name === "small";
      if (isStroke && lengthOf(way) <= 2.2 * radius) continue;
      best = this.#weigh(best, way, radius);
    }
    return best;
  }
  /** On a house a stroke that is nearly straight becomes so. Most go the way an arm likes: down a wall, and to the right. */
  #drawn(way: Way): Way {
    const { draw } = this.#tools;
    const isHouse = this.#on === "house";
    const drawn = isHouse ? straightened(way) : way;
    const [ax, ay] = drawn[0] as Point;
    const [bx, by] = endOf(drawn);
    if (draw() >= 0.75) return drawn;
    const isAgainst = isHouse ? by < ay : !CROWNS.has(this.#on) && bx < ax;
    return isAgainst ? drawn.toReversed() : drawn;
  }

  /** The colors a stroke begins and ends in. One that adapts to its shape takes more of what is under it. */
  #colorsFor(way: Way): { from: Color; to: Color } {
    const { eyes, draw } = this.#tools;
    const { look, how } = this.#order;
    const isFit = how.fit !== undefined;
    const under = (point: Point): Color =>
      colorAt(look.picture, spotAt(eyes.seen, ...point));
    const light = isFit ? 0.93 + 0.14 * draw() : 0.975 + 0.05 * draw();
    const from = between(this.#color, under(way[0] as Point), isFit ? 0.55 : 0);
    const to = isFit
      ? between(this.#color, under(endOf(way)), 0.7, 0.3)
      : between(this.#color, under(endOf(way)), 0.2, 0.8);
    return { from: [from[0] * light, from[1] * light, from[2] * light], to };
  }
  /** Near which edges he looks for a way. */
  #edgesHere(): readonly Way[] {
    const { eyes } = this.#tools;
    const { width, name, goal } = this.#order;
    if (width >= 26 || name === "bloom") return [];
    return eyes.edges(name).filter((edge) => {
      const [ax, ay] = edge[0] as Point;
      const [bx, by] = endOf(edge);
      const far = Math.hypot((ax + bx) / 2 - goal[0], (ay + by) / 2 - goal[1]);
      return far < this.#reach * 1.1;
    });
  }

  /** Lays strokes until the brush is dry, or nothing wants its color any more. Gives the middle of the last one. */
  *lay(most: number): Generator<Stroke, Point | undefined> {
    const { canvas, draw, scale } = this.#tools;
    const { how, name, dip, width } = this.#order;
    if (!this.#mix()) return undefined;
    const edges = this.#edgesHere();
    const thin = draw();
    const isRound = draw() >= 0.6 && width >= 14;
    const paint = paintOf(how, thin, width);
    // Later strokes of a load are worth less, down to this share of the first.
    const least = name === "bloom" || name === "post" ? 0.02 : 0.07;
    let first = 0;
    for (let m = 0; m < most; m++) {
      const best = this.#next(edges);
      if (best === undefined || best.better < first * least) break;
      if (m === 0) first = best.better;
      this.#last = middleOf(best.way);
      const way = this.#drawn(best.way);
      yield canvas.lay(way, best.radius * 2 * scale, this.#colorsFor(way), {
        ...paint,
        load: paint.load * (1 - (0.42 * m) / Math.max(3, most - 1)),
        dry: paint.dry * (1 + (0.5 * m) / most),
        on: this.#on,
        dip,
        ...(isRound && { isFlat: false }),
      });
    }
    return this.#last;
  }
}

/** A draw round 0 with a spread of 1. */
export const bellOf = (draw: () => number): number =>
  Math.sqrt(-2 * Math.log(1 - draw())) * Math.cos(TURN * draw());

const colorAt = (picture: Float32Array, i: number): Color => [
  picture[i * 3] as number,
  picture[i * 3 + 1] as number,
  picture[i * 3 + 2] as number,
];
const between = (
  a: Color,
  b: Color,
  share: number,
  rest = 1 - share,
): Color => [
  a[0] * rest + b[0] * share,
  a[1] * rest + b[1] * share,
  a[2] * rest + b[2] * share,
];
/** The part of a color that is farthest from a spot of the picture. */
const mostOff = (picture: Float32Array, i: number, color: Color): number =>
  Math.max(
    Math.abs((picture[i * 3] as number) - color[0]),
    Math.abs((picture[i * 3 + 1] as number) - color[1]),
    Math.abs((picture[i * 3 + 2] as number) - color[2]),
  );
export const spotAt = (
  { width, height }: { width: number; height: number },
  x: number,
  y: number,
): number =>
  Math.min(height - 1, Math.max(0, Math.trunc(y))) * width +
  Math.min(width - 1, Math.max(0, Math.trunc(x)));

/** Between where an arm goes and where the form goes. */
function swung([px, py]: Point, [wx, wy]: Point): Point {
  const back = wx * px + wy * py < 0 ? -1 : 1;
  const x = px * 0.8 + wx * back * 0.2;
  const y = py * 0.8 + wy * back * 0.2;
  const length = Math.hypot(x, y) + 1e-9;
  return [x / length, y / length];
}
function straightened(way: Way): Way {
  const a = way[0] as Point;
  const b = endOf(way);
  if (way.length < 3 || apart(a, b) <= 0.93 * lengthOf(way)) return way;
  const middle = middleOf(way);
  return [
    a,
    [
      middle[0] * 0.3 + (a[0] + b[0]) * 0.35,
      middle[1] * 0.3 + (a[1] + b[1]) * 0.35,
    ],
    b,
  ];
}
/** No two loads are mixed alike. A thin one runs dry sooner, and a wide wet one stays wet longer the thicker it is. */
function paintOf(how: How, thin: number, width: number): Paint {
  const { load = 1.15, dry = 0.28, wet = 0, pick, body } = how;
  return {
    load,
    dry: dry * (0.35 + 1.3 * thin),
    wet: width > 50 && wet > 0 ? wet + 0.45 * (1 - thin) : wet,
    pick,
    body: body * (0.7 + 0.6 * thin),
  };
}
