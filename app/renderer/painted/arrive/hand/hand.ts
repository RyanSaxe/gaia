// The painter's hand. It works load by load: it goes where the picture is most wrong,
// mixes the one color wanted there, lays it wherever it is wanted nearby until the
// brush is dry, and mixes the next.

import type { SpotKind } from "../seen.ts";
import type { Care } from "./eyes.ts";
import type { Pane } from "./house.ts";
import { type Point, type Way, apart } from "./lines.ts";
import { type How, Load, type Look, type Tools, bellOf } from "./load.ts";
import { largestFirst, maskOf, piecesOf } from "./mask.ts";
import { blur } from "./raster.ts";
import type { Color, Stroke } from "./stroke.ts";

/** How much there is to do of something: strokes, the width of the first and of the last one, and how many of them a load gives. */
export interface Amount {
  readonly strokes: number;
  readonly from: number;
  readonly to: number;
  readonly load: readonly [least: number, most: number];
}

/** Kinds that one stroke may go over together. */
const TOGETHER: readonly (readonly SpotKind[])[] = [
  ["air", "afar"],
  ["ground", "way", "beds"],
];
const ALL: ReadonlySet<SpotKind> = new Set([
  "air",
  "afar",
  "house",
  "tree",
  "ground",
  "way",
  "beds",
]);
/** The order in which open patches are closed, and what counts as one. */
const PATCHES: readonly (readonly SpotKind[])[] = [
  ["air"],
  ["afar"],
  ["house"],
  ["tree", "beds"],
  ["ground", "way"],
];
/** So many loads in a row that find nothing to do end a piece of work. */
const IDLE = 14;
/** How often he looks for open patches at most, how many he then closes, and the spots of the smallest one. */
const MENDING = { looks: 4, patches: 16, least: 4 } as const;

export class Hand {
  readonly #tools: Tools;
  /** The places he chooses from, one for four spots: how wrong each is, and how long he has not been there. */
  readonly #across: number;
  readonly #down: number;
  readonly #wrong: Float32Array;
  readonly #fresh: Float32Array;
  /** Where the last stroke lay. */
  #at: Point;
  /** Where he stays for some loads, and for how many more. */
  #place: Point | undefined;
  #stays = 0;
  #dip = 0;

  constructor(tools: Tools) {
    const { width, height } = tools.eyes.seen;
    this.#tools = tools;
    this.#across = width >> 1;
    this.#down = height >> 1;
    this.#wrong = new Float32Array(this.#across * this.#down);
    this.#fresh = new Float32Array(this.#across * this.#down);
    this.#at = [width * 0.3, 0];
  }

  *work(name: Care, amount: Amount, how: How): Generator<Stroke> {
    const { draw } = this.#tools;
    const { strokes, from, to, load } = amount;
    this.#fresh.fill(1);
    this.#stays = 0;
    let laid = 0;
    let idle = 0;
    while (laid < strokes && idle < IDLE) {
      if (this.#stays <= 0) {
        this.#place = undefined;
        this.#stays = 2 + Math.trunc(draw() * 4);
      }
      this.#stays--;
      const width = from + ((to - from) * laid) / strokes;
      const most = load[0] + Math.trunc(draw() * (load[1] - load[0]));
      let got = 0;
      for (const stroke of this.#load(name, width, most, how)) {
        got++;
        yield stroke;
      }
      laid += got;
      idle = got > 0 ? 0 : idle + 1;
    }
  }

  *#load(name: Care, width: number, most: number, how: How): Generator<Stroke> {
    const look = this.#look(name, width, how);
    const goal = this.#goal(look, how);
    this.#place ??= goal;
    this.#leave(goal, how);
    const mine = this.#mineAt(name, goal);
    const dip = this.#dip + 1;
    const order = { look, width, name, how, goal, dip, mine };
    const strokes = new Load(this.#tools, order).lay(most);
    let next = strokes.next();
    while (next.done !== true) {
      this.#dip = dip;
      yield next.value;
      next = strokes.next();
    }
    this.#at = next.value ?? this.#at;
  }
  #look(name: Care, width: number, how: How): Look {
    const { eyes } = this.#tools;
    const isFit = how.fit !== undefined;
    // One that adapts its brush sees the shapes that hold their borders best.
    const asked = isFit ? 40 : width;
    const care = eyes.care(name);
    const shape = eyes.shape(asked, name);
    const along = eyes.along(asked, name);
    const picture = how.isUnder === true ? eyes.dusk() : shape;
    if (!isFit) return { picture, along, care };
    return { picture, care, ...eyes.forms() };
  }
  #mineAt(name: Care, [x, y]: Point): ReadonlySet<SpotKind> {
    const { eyes } = this.#tools;
    const { parts } = eyes.house;
    const isPart = parts !== undefined && name in parts;
    if (isPart || name === "foot") return ALL;
    const here = eyes.kinds[y * eyes.seen.width + x] as SpotKind;
    const others = TOGETHER.filter((some) => some.includes(here)).flat();
    return new Set([here, ...others]);
  }

  /** Where the picture is most wrong, rather near the last stroke, and rather where he has not been. */
  #goal({ picture, care }: Look, how: How): Point {
    const { eyes, canvas, draw } = this.#tools;
    const { width, height } = eyes.seen;
    const reach = how.reach * width;
    const grid = { width: this.#across, height: this.#down };
    for (let j = 0; j < this.#wrong.length; j++) {
      const i = this.#spotOf(j);
      this.#wrong[j] = canvas.wrong(i, picture) * (care[i] as number);
    }
    blur(this.#wrong, grid, 1, Math.max(1, (reach * (how.near ?? 0.3)) / 2));
    let most = -1;
    let best = 0;
    for (let j = 0; j < this.#wrong.length; j++) {
      const y = Math.floor(j / this.#across) * 2;
      const pull =
        (this.#wrong[j] as number) *
        (1.5 - ((how.down ?? 0) * y) / height) *
        this.#pull(j, reach) *
        (1 + 0.12 * draw());
      if (pull <= most) continue;
      most = pull;
      best = j;
    }
    return [(best % this.#across) * 2, Math.floor(best / this.#across) * 2];
  }
  #spotOf(j: number): number {
    const y = Math.floor(j / this.#across);
    const x = j % this.#across;
    return (y * this.#tools.eyes.seen.width + x) * 2;
  }
  #pull(j: number, reach: number): number {
    const { width } = this.#tools.eyes.seen;
    const x = (j % this.#across) * 2;
    const y = Math.floor(j / this.#across) * 2;
    if (this.#place !== undefined) {
      const [u, v] = this.#place;
      const off = (x - u) ** 2 + (y - v) ** 2;
      return Math.exp(-off / (2 * (reach * 1.1) ** 2));
    }
    const far = Math.hypot(x - this.#at[0], (y - this.#at[1]) * 1.2);
    return (this.#fresh[j] as number) / (1 + (2.2 * far) / width);
  }
  /** He doesn't come back to a place at once. */
  #leave([x, y]: Point, { reach }: How): void {
    const near = 2 * (reach * this.#tools.eyes.seen.width * 0.5) ** 2;
    for (let j = 0; j < this.#fresh.length; j++) {
      const u = (j % this.#across) * 2;
      const v = Math.floor(j / this.#across) * 2;
      const off = (u - x) ** 2 + (v - y) ** 2;
      this.#fresh[j] =
        (1 - (1 - (this.#fresh[j] as number)) * 0.8) *
        (1 - 0.75 * Math.exp(-off / near));
    }
  }

  /** Whatever still shows of an old picture is dabbed shut: one stroke along every open patch, in the color that belongs there. */
  *mend(): Generator<Stroke> {
    const { eyes, canvas } = this.#tools;
    const isOpen = (i: number, some: readonly SpotKind[]): boolean =>
      (canvas.bare[i] as number) > 0 &&
      some.includes(eyes.kinds[i] as SpotKind);
    for (let look = 0; look < MENDING.looks; look++) {
      const patches = PATCHES.flatMap((some) =>
        piecesOf(
          maskOf(eyes.kinds.length, (i) => isOpen(i, some)),
          eyes.seen,
        ),
      )
        .filter(({ spots }) => spots.length >= MENDING.least)
        .toSorted(largestFirst)
        .slice(0, MENDING.patches);
      if (patches.length === 0) return;
      for (const { spots } of patches) yield this.#dab(spots);
    }
  }
  #dab(spots: readonly number[]): Stroke {
    const { eyes, canvas, scale } = this.#tools;
    const { width } = eyes.seen;
    const points = spots.map((i): Point => [i % width, Math.floor(i / width)]);
    const { middle, angle, long, wide } = shapeOf(points);
    const [x, y] = middle;
    const u = Math.cos(angle);
    const v = Math.sin(angle);
    const length = Math.max(1.5, 1.6 * long);
    const radius = Math.min(24, Math.max(3.2, 2.1 * wide));
    const inside = leastOf(points, (point) => apart(middle, point));
    const end = leastOf(points, ([px, py]) => -(px * u + py * v));
    const picture = eyes.dusk();
    const at = spots[inside] as number;
    const way: Way = [
      [x - u * length, y - v * length],
      [x, y],
      [x + u * length, y + v * length],
    ];
    const from = colorOf(picture, at);
    const to = colorOf(picture, spots[end] as number);
    return canvas.lay(
      way,
      radius * 2 * scale,
      { from, to },
      {
        load: 1.8,
        dry: 0,
        pick: 0,
        body: 0.12,
        wet: 0,
        on: eyes.kinds[at] as SpotKind,
        dip: ++this.#dip,
      },
    );
  }

  /** A window first is one dark plane: a few strokes from its top to its sill. Its bars come after. */
  *pane({ x, y, width, height, color }: Pane): Generator<Stroke> {
    const { canvas, draw, scale, unit } = this.#tools;
    const wish = Math.round((width * scale) / (30 * unit));
    const count = Math.max(1, Math.min(3, wish));
    const wide = (width * scale) / count;
    const dip = ++this.#dip;
    const shade = (v: number): number => v * (0.96 + 0.08 * draw());
    for (let i = 0; i < count; i++) {
      const u =
        x + (width * (i + 0.5)) / count + (bellOf(draw) * 1.2 * unit) / scale;
      const middle = y + height / 2;
      const top = y + (wide * 0.32) / scale;
      const sill = y + height - (wide * 0.32) / scale;
      const way: Way = [
        [u, Math.min(top, middle - 0.25)],
        [u + (bellOf(draw) * unit) / scale, middle],
        [u, Math.max(sill, middle + 0.25)],
      ];
      const from: Color = [shade(color[0]), shade(color[1]), shade(color[2])];
      yield canvas.lay(
        way,
        wide * 1.22,
        { from, to: color },
        {
          load: 1.5,
          dry: 0.04,
          pick: 0.04,
          body: 0.34,
          wet: 0,
          on: "house",
          dip,
        },
      );
    }
    this.#at = [x + width / 2, y + height / 2];
  }
  /** The windows, each time the one that is nearest. A large one may be farther off. */
  *windows(panes: readonly Pane[]): Generator<Stroke> {
    const left = [...panes];
    while (left.length > 0) {
      const next = leastOf(left, ({ x, y, width, height, spots }) => {
        const middle: Point = [x + width / 2, y + height / 2];
        return apart(this.#at, middle) - 0.3 * Math.sqrt(spots.length);
      });
      for (const pane of left.splice(next, 1)) yield* this.pane(pane);
    }
  }
}

const colorOf = (picture: Float32Array, i: number): Color => [
  picture[i * 3] as number,
  picture[i * 3 + 1] as number,
  picture[i * 3 + 2] as number,
];
/** Which of them has the least of something. */
function leastOf<T>(of: readonly T[], worth: (one: T) => number): number {
  let least = Infinity;
  let at = 0;
  of.forEach((one, i) => {
    const value = worth(one);
    if (value >= least) return;
    least = value;
    at = i;
  });
  return at;
}
/** The middle of some spots, their slant as an angle, and how far they spread along it and across. */
function shapeOf(points: readonly Point[]): {
  middle: Point;
  angle: number;
  long: number;
  wide: number;
} {
  const count = points.length;
  let x = 0;
  let y = 0;
  for (const [u, v] of points) {
    x += u;
    y += v;
  }
  x /= count;
  y /= count;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const [u, v] of points) {
    xx += (u - x) * (u - x);
    yy += (v - y) * (v - y);
    xy += (u - x) * (v - y);
  }
  const mean = (xx + yy) / 2 / count;
  const spread = Math.sqrt(((xx - yy) / 2 / count) ** 2 + (xy / count) ** 2);
  return {
    middle: [x, y],
    angle: Math.atan2(2 * xy, xx - yy) / 2,
    long: Math.sqrt(mean + spread),
    wide: Math.sqrt(Math.max(0.3, mean - spread)),
  };
}
