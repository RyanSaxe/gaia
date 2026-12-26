// The lines a hand puts down first: the outline of the house, the edges of its roofs,
// a few beams, the large windows and the door, then the path, the wall and the land.

import type { SpotKind } from "../seen.ts";
import type { Eyes } from "./eyes.ts";
import type { PartName } from "./house.ts";
import { type Point, type Way, apart, endOf, lengthOf } from "./lines.ts";
import { type Tools, bellOf } from "./load.ts";
import {
  type Mask,
  type Piece,
  largestFirst,
  maskOf,
  piecesOf,
} from "./mask.ts";
import { outlineOf } from "./outline.ts";
import type { Color, Stroke } from "./stroke.ts";

const GRAPHITE: Color = [0.3, 0.285, 0.33];
/** So many lines and no more, and none shorter than this in the pixels of a usual canvas. */
const MOST = 92;
const LEAST = 34;

/** Lines of one thing: how many at most, and how often one is drawn a second time. */
interface Group {
  readonly lines: readonly Way[];
  readonly most: number;
  readonly twice: number;
}
/** How a line leaves the one it follows: how far beside it, how far past its end, and which share of it is drawn. */
interface Gesture {
  readonly beside: number;
  readonly past: number;
  readonly part: number;
}

/** A point at some way along a line whose lengths are known. */
function pointAlong(way: Way, lengths: readonly number[], at: number): Point {
  let i = 1;
  while (i < lengths.length - 1 && (lengths[i] as number) < at) i++;
  const from = lengths[i - 1] as number;
  const share = (at - from) / ((lengths[i] as number) - from + 1e-9);
  const [ax, ay] = way[i - 1] as Point;
  const [bx, by] = way[i] as Point;
  return [ax + (bx - ax) * share, ay + (by - ay) * share];
}
/** The same points without their corners. */
function rounded(way: Way): Way {
  const last = way.length - 1;
  return way.map((point, i) => {
    if (i === 0 || i === last) return point;
    let x = 0;
    let y = 0;
    let sum = 0;
    for (let j = -3; j < 4; j++) {
      const weight = Math.exp((-j * j) / 4);
      const [u, v] = way[Math.min(last, Math.max(0, i + j))] as Point;
      x += u * weight;
      y += v * weight;
      sum += weight;
    }
    return [x / sum, y / sum];
  });
}
/** A little past a point, away from another one. */
function past([x, y]: Point, [bx, by]: Point, far: number, share = 1): Point {
  const dx = x - bx;
  const dy = y - by;
  const length = Math.hypot(dx, dy) + 1e-6;
  return [x + (dx / length) * far * share, y + (dy / length) * far * share];
}
/** The four sides of a window or a door. */
function frameOf({ x, y, width, height }: Piece): Way[] {
  const right = x + width;
  const bottom = y + height;
  const midX = x + width / 2;
  const midY = y + height / 2;
  return [
    [
      [x, y],
      [midX, y],
      [right, y],
    ],
    [
      [right, y],
      [right, midY],
      [right, bottom],
    ],
    [
      [right, bottom],
      [midX, bottom],
      [x, bottom],
    ],
    [
      [x, bottom],
      [x, midY],
      [x, y],
    ],
  ];
}

/** The line that begins nearest to where the hand is, the way round it is drawn. A long one may begin farther off. */
function nextLine(
  lines: readonly Way[],
  hand: Point,
): { at: number; way: Way } {
  let nearest = 1e9;
  let next: { at: number; way: Way } = { at: 0, way: lines[0] as Way };
  lines.forEach((line, at) => {
    for (const isTurned of [false, true]) {
      const from = isTurned ? endOf(line) : (line[0] as Point);
      const far = apart(hand, from) - 0.3 * lengthOf(line);
      if (far >= nearest) continue;
      nearest = far;
      next = { at, way: isTurned ? line.toReversed() : line };
    }
  });
  return next;
}

class Pencil {
  readonly #tools: Tools;
  #hand: Point = [0, 0];
  #drawn = 0;

  constructor(tools: Tools) {
    this.#tools = tools;
  }

  /** A line drawn from the arm: smooth, a little beside what it follows, and past the corner. */
  #gesture(line: Way, { beside, past: over, part }: Gesture): Way {
    const { draw, scale, unit } = this.#tools;
    const way: Way = line.map(([x, y]) => [x * scale, y * scale]);
    const lengths = [0];
    for (let i = 1; i < way.length; i++) {
      const step = apart(way[i - 1] as Point, way[i] as Point);
      lengths.push((lengths[i - 1] as number) + step);
    }
    const whole = lengths.at(-1) as number;
    const length = whole * part;
    const start = draw() * (whole - length);
    const count = Math.max(6, Math.trunc(length / (16 * unit)));
    const smooth = rounded(
      Array.from({ length: count }, (_, i) =>
        pointAlong(way, lengths, start + (length * i) / (count - 1)),
      ),
    );
    const far = over * unit * (0.2 + 0.8 * draw());
    const second = smooth[Math.min(3, count - 1)] as Point;
    const before = smooth[Math.max(0, count - 4)] as Point;
    const all = [
      past(smooth[0] as Point, second, far),
      ...smooth,
      past(endOf(smooth), before, far, 0.4 + 0.8 * draw()),
    ];
    const shake = Array.from({ length: 5 }, (): Point => [
      bellOf(draw) * beside * unit,
      bellOf(draw) * beside * unit,
    ]);
    return all.map(([x, y], i) => {
      const at = (i / (all.length - 1)) * 4;
      const k = Math.min(3, Math.trunc(at));
      const share = at - k;
      const [ax, ay] = shake[k] as Point;
      const [bx, by] = shake[k + 1] as Point;
      return [
        x + ax * (1 - share) + bx * share,
        y + ay * (1 - share) + by * share,
      ];
    });
  }
  #line(way: Way, width: number): Stroke {
    const { draw, unit } = this.#tools;
    const shade = (v: number): number => v * (0.9 + 0.25 * draw());
    const from: Color = [
      shade(GRAPHITE[0]),
      shade(GRAPHITE[1]),
      shade(GRAPHITE[2]),
    ];
    const seed = draw() * 90;
    return {
      tool: "pencil",
      way,
      width: width * unit,
      from,
      to: GRAPHITE,
      isFlat: false,
      seed,
      dip: 0,
      on: "air",
      load: 0,
      dry: 0,
      pick: 0,
      body: 0,
      wet: 0,
    };
  }
  /** A line begins near where the last one ended, and is often drawn a second time, a little beside the first, until it sits. */
  *draw({ lines, most, twice }: Group): Generator<Stroke> {
    const { draw, scale, unit } = this.#tools;
    const left = lines
      .filter((line) => lengthOf(line) * scale > LEAST * unit)
      .toSorted((a, b) => lengthOf(b) - lengthOf(a))
      .slice(0, most);
    while (left.length > 0 && this.#drawn < MOST) {
      const { at, way } = nextLine(left, this.#hand);
      left.splice(at, 1);
      this.#hand = endOf(way);
      this.#drawn++;
      const first = this.#gesture(way, { beside: 1.6, past: 20, part: 1 });
      yield this.#line(first, 2.7);
      if (draw() >= twice) continue;
      this.#drawn++;
      const part = 0.55 + 0.45 * draw();
      const again = { beside: 3.6, past: 30, part };
      yield this.#line(this.#gesture(way.toReversed(), again), 2.2);
    }
  }
}

/** What he draws, the most important first. */
function* groupsOf(eyes: Eyes, spot: number): Generator<Group> {
  const { seen, house, kinds } = eyes;
  const outline = (mask: Mask, soft: number, least: number): Way[] =>
    outlineOf(mask, seen, {
      soft: soft * spot,
      slack: soft * 1.1 * spot,
      least: least * spot,
    });
  const of = (...some: SpotKind[]): Mask =>
    maskOf(kinds.length, (i) => some.includes(kinds[i] as SpotKind));
  const part = (name: PartName): Mask =>
    house.parts?.[name] ?? new Uint8Array(kinds.length);
  const hasParts = house.parts !== undefined;

  yield { lines: outline(house.mask, 7, 60), most: 9, twice: 0.75 };
  if (hasParts) {
    yield { lines: outline(part("roof"), 5, 60), most: 11, twice: 0.5 };
    const beams = eyes
      .edges("beam")
      .filter((line) => apart(line[0] as Point, endOf(line)) > 16);
    yield { lines: beams, most: 7, twice: 0.2 };
    for (const pane of house.panes.slice(0, 6)) {
      yield { lines: frameOf(pane), most: 4, twice: 0.25 };
    }
    const [door] = piecesOf(part("door"), seen).toSorted(largestFirst);
    if (door !== undefined && door.spots.length > 40) {
      yield { lines: frameOf(door), most: 4, twice: 0.3 };
    }
  }
  yield { lines: outline(of("way"), 10, 90), most: 5, twice: 0.6 };
  if (hasParts) {
    yield { lines: outline(part("stone"), 9, 90), most: 3, twice: 0.3 };
  }
  yield { lines: outline(of("air"), 12, 90), most: 4, twice: 0.3 };
  yield { lines: outline(of("afar", "tree"), 12, 90), most: 5, twice: 0.2 };
}

export function* sketch(tools: Tools): Generator<Stroke> {
  const pencil = new Pencil(tools);
  for (const group of groupsOf(tools.eyes, tools.unit / tools.scale)) {
    yield* pencil.draw(group);
  }
}
