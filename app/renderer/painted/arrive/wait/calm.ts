// What he does while nothing new can be seen: he works on what is there, as painters
// do. A cloud's shade goes over a meadow or the sun comes back to it, a wave gets a
// light edge, a wood stirs. One place after the other, and each stroke can be seen.
//
// It may go on for an hour. So he never paints over his own last stroke by eye, but
// always mixes the color that the place has, or that a little lighter or deeper. The
// picture stays as light and loose as it was.

import { clamp } from "@gaia/numbers";
import type { MapThing } from "../../easel/first/map.ts";
import { type Point, type Way, apart } from "../hand/lines.ts";
import type { Color, Stroke } from "../hand/stroke.ts";
import { ASTRAY, SPOT, colorAt, offColor } from "./fine.ts";
import type { ReadyMap } from "./ready.ts";
import { Brush, TREE, type Tool, between } from "./things.ts";

/** What there is of the map, painted or planned. Spots are told by their number. */
export interface Shown {
  /** Whether something stands on a spot, and whether its land is done. */
  isTaken(spot: number): boolean;
  isDone(spot: number): boolean;
  /** The color that lies there, as he believes. */
  colorAt(spot: number): Color;
  /** The trees that stand there. */
  trees(): readonly MapThing[];
  /** The tree that one sees at a spot. */
  treeAt(spot: number): MapThing | undefined;
}
/** Strokes that belong together, and are seen together however small each is. */
export interface Gesture {
  readonly strokes: readonly Stroke[];
  readonly pace: "prime" | "calm" | "leaves";
}

/** Places he tries before he turns to something else. */
const TRIES = 60;
/** How often he looks for a place where the land is done, and not anywhere on it. */
const DONE = 0.65;
/** How often he turns to the water and to the trees first. */
const TURNS = { water: 0.25, trees: 0.55 } as const;
/** Colors of one place: in the shade of a cloud, as it is, and in the sun. */
type Mood = -1 | 0 | 1;
/** Of the places he has been to, at most such a share lies in another light than its own. A few may always. */
const CHANGED = { share: 0.3, few: 5 } as const;
/** A place, in spots. */
const PLACE = { across: 44, down: 30 } as const;
/** The strokes for a place, on land that is still laid broadly, on finished land and on water: in pixels of a usual canvas, how many there are, how far they lie apart beside their width, and how small they may get where there is little room. */
const BROAD = {
  width: 60,
  long: 240,
  count: 3,
  beside: 0.75,
  least: 0.55,
} as const;
const LAND = {
  width: 40,
  long: 160,
  count: 5,
  beside: 0.72,
  least: 0.5,
} as const;
const WATER = {
  width: 22,
  long: 170,
  count: 4,
  beside: 1.5,
  least: 0.85,
} as const;
/** Trees of a wood that stir together, and how far apart they are at most. */
const STIRRING = { count: 11, least: 5, near: 120 } as const;

export class Calm {
  readonly #map: ReadyMap;
  readonly #tool: Tool;
  readonly #shown: Shown;
  readonly #moods = {
    land: new Map<number, Mood>(),
    water: new Map<number, Mood>(),
  };
  /** Strokes for the place he is at. */
  #going: Stroke[] = [];
  /** Never twice in a row, since leaves are so small. */
  #hasStirred = false;

  constructor(map: ReadyMap, tool: Tool, shown: Shown) {
    this.#map = map;
    this.#tool = tool;
    this.#shown = shown;
  }

  /** The next strokes. If he finds no place for them he steps back for a moment. */
  next(): Gesture {
    const stroke = this.#going.shift();
    if (stroke !== undefined) return { strokes: [stroke], pace: "calm" };
    const turn = this.#tool.draw();
    const isForTrees = turn > TURNS.water && turn < TURNS.trees;
    if (isForTrees && !this.#hasStirred) {
      const leaves = this.#stir();
      this.#hasStirred = leaves !== undefined;
      if (leaves !== undefined) return leaves;
    }
    this.#hasStirred = false;
    this.#going = this.#somewhere(turn < TURNS.water);
    const first = this.#going.shift();
    if (first === undefined) return this.#stir() ?? this.#pause();
    return { strokes: [first], pace: "calm" };
  }
  #pause(): Gesture {
    const nothing: Color = [0, 0, 0];
    const way: Way = [
      [0, 0],
      [1, 0],
    ];
    const stroke = this.#stroke(way, 1, nothing, "ground");
    return { strokes: [{ ...stroke, load: 0 }], pace: "calm" };
  }

  /** Strokes side by side, mostly where the land is done. */
  #somewhere(isWaterFirst: boolean): Stroke[] {
    const isDoneFirst = this.#tool.draw() < DONE;
    for (const isDone of [isDoneFirst, !isDoneFirst]) {
      for (let i = 0; i < TRIES; i++) {
        const isWater = isWaterFirst && i < TRIES / 2;
        // The longer he looks, the smaller the place may be.
        const brush = brushFor({ isDone, isWater });
        const size = 1 - ((1 - brush.least) * i) / TRIES;
        const strokes = this.#strokesAt({ isDone, isWater, size });
        if (strokes.length > 1) return strokes;
      }
    }
    return [];
  }
  /** A spot anywhere, or in a place that gets its own light back if enough of them have another one. */
  #any(moods: ReadonlyMap<number, Mood>): Point {
    const { width, height } = this.#map;
    const { draw } = this.#tool;
    const changed = [...moods].filter(([, mood]) => mood !== 0);
    const most = Math.max(CHANGED.few, moods.size * CHANGED.share);
    const [place] = changed[Math.floor(draw() * changed.length)] ?? [];
    if (place === undefined || changed.length < most) {
      return [Math.floor(draw() * width), Math.floor(draw() * height)];
    }
    const column = (place % width) + draw();
    const row = Math.floor(place / width) + draw();
    return [
      Math.min(width - 1, Math.floor(column * PLACE.across)),
      Math.min(height - 1, Math.floor(row * PLACE.down)),
    ];
  }
  #strokesAt({ isDone, isWater, size }: Search): Stroke[] {
    const { width, water } = this.#map;
    const { draw, unit } = this.#tool;
    const moods = this.#moods[isWater ? "water" : "land"];
    const [x, y] = this.#any(moods);
    const spot = y * width + x;
    if ((water[spot] === 1) !== isWater) return [];
    const place =
      Math.floor(y / PLACE.down) * width + Math.floor(x / PLACE.across);
    const mood = this.#moodFor(spot, moods.get(place) ?? 0);
    const { count, beside, ...brush } = brushFor({ isDone, isWater });
    const wide = brush.width * unit * size * (0.85 + 0.3 * draw());
    const angle = this.#angleAt(spot, { isDone, isWater });
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const strokes: Stroke[] = [];
    for (let i = 0; i < count; i++) {
      const side = ((i - (count - 1) / 2) * wide * beside) / SPOT;
      const long = (brush.long * unit * size * (0.6 + 0.7 * draw())) / SPOT;
      const off = (draw() - 0.5) * long * 0.7;
      const at = (t: number): Point => [
        x + cos * (off + t * long) - sin * side,
        y + sin * (off + t * long) + cos * side,
      ];
      const way = [at(-0.5), at(0), at(0.5)] as const;
      const under = LOOKS.map(at);
      const color = this.#colorAlong(under, wide, { isDone, isWater });
      if (color === undefined) continue;
      const lit = inMood(color, mood, 1 + (draw() - 0.5) * 0.06);
      if (!this.#isSeen(lit, way[1])) continue;
      const there = way.map(([u, v]): Point => [
        (u + 0.5) * SPOT,
        (v + 0.5) * SPOT,
      ]);
      const on = isWater ? "air" : "ground";
      strokes.push(this.#stroke(there, wide * (0.85 + 0.3 * draw()), lit, on));
    }
    if (strokes.length > 1) moods.set(place, mood);
    return strokes;
  }
  /** Along the form of the land, and nearly level on water. */
  #angleAt(spot: number, { isDone, isWater }: Omit<Search, "size">): number {
    if (isWater) return (this.#tool.draw() - 0.5) * 0.06;
    const { land, ground } = this.#map.looks;
    return (isDone ? land : ground).along[spot] as number;
  }
  /** Whether a color stands out from what lies on the canvas at a point. */
  #isSeen(color: Color, [x, y]: Point): boolean {
    const there = this.#shown.colorAt(
      Math.round(y) * this.#map.width + Math.round(x),
    );
    return color.some((v, k) => Math.abs(v - (there[k] as number)) > SEEN);
  }
  /** Another light than the place has now. */
  #moodFor(spot: number, now: Mood): Mood {
    if (now !== 0) return 0;
    const [, green] = colorAt(this.#map.looks.shapes.colors, spot);
    const isDark = green < DARK;
    return isDark || this.#tool.draw() < 0.55 ? 1 : -1;
  }
  /** The color of the picture under a stroke, if it is one all along, and nothing stands there. */
  #colorAlong(
    way: Way,
    wide: number,
    { isDone, isWater }: Omit<Search, "size">,
  ): Color | undefined {
    const { water, looks } = this.#map;
    const spots = way.flatMap((point) => this.#around(point, wide / SPOT / 2));
    const isRoom = spots.every(
      (i) =>
        i !== undefined &&
        !this.#shown.isTaken(i) &&
        (!isDone || this.#shown.isDone(i)) &&
        (water[i] === 1) === isWater,
    );
    if (!isRoom) return undefined;
    const { colors } = looks.shapes;
    const [first, ...others] = (spots as number[]).filter(
      (_, k) => k % ROUND.length === 0,
    );
    if (first === undefined) return undefined;
    const color = colorAt(colors, first);
    // The fields keep their borders.
    const isOne = others.every((k) => offColor(colors, k, color) < ASTRAY);
    return isOne ? color : undefined;
  }
  /** The spots round one, as far as they lie in the picture. */
  #around([x, y]: Point, radius: number): (number | undefined)[] {
    const { width, height } = this.#map;
    return ROUND.map(([u, v]) => {
      const column = Math.round(x + u * radius);
      const row = Math.round(y + v * radius);
      const isIn = column >= 0 && row >= 0 && column < width && row < height;
      return isIn ? row * width + column : undefined;
    });
  }

  /** New leaves on some trees that stand together, as light as leaves are at that height. */
  #stir(): Gesture | undefined {
    const trees = this.#shown.trees();
    const { canvas, draw, unit } = this.#tool;
    const middle = trees[Math.floor(draw() * trees.length)];
    if (middle === undefined) return undefined;
    const placeOf = ({ x, y }: MapThing): Point => [
      x * canvas.width,
      y * canvas.height,
    ];
    const from = placeOf(middle);
    const strokes = trees
      .map((tree) => ({ tree, off: apart(placeOf(tree), from) }))
      .filter(({ off }) => off < STIRRING.near * unit)
      .toSorted((a, b) => a.off - b.off)
      .slice(0, STIRRING.count)
      .flatMap(({ tree }) => this.#leafOf(tree) ?? []);
    if (strokes.length < STIRRING.least) return undefined;
    return { strokes, pace: "leaves" };
  }
  #leafOf(tree: MapThing): Stroke | undefined {
    const { canvas, draw, light, unit } = this.#tool;
    const meter = tree.meter * canvas.height;
    const [half, high] = [TREE.half * meter, TREE.high * meter];
    // Just as `treeOf` paints the upper part of a crown.
    const up = 0.3 + 0.7 * draw();
    const u = (draw() - 0.5) * 1.5 * Math.sqrt(1 - (up - 0.4) ** 2);
    const x = tree.x * canvas.width + u * half;
    const y = tree.y * canvas.height - high * (0.38 + 0.6 * up);
    const spot = Math.floor(y / SPOT) * this.#map.width + Math.floor(x / SPOT);
    if (this.#shown.treeAt(spot) !== tree) return undefined;
    const lit = clamp(up * 0.95 + u * light.right * 0.3 + (draw() - 0.5) * 0.3);
    const angle = (draw() - 0.5) * 2.4;
    const wide = Math.max(3 * unit, 2 * half * (0.42 - 0.2 * up));
    const reach = wide * (0.32 + 0.3 * draw());
    const [dx, dy] = [Math.cos(angle) * reach, Math.sin(angle) * reach];
    const way: Way = [
      [x - dx, y - dy],
      [x + dx, y + dy],
    ];
    const color = between(tree.dark, tree.light, lit);
    return new Brush(this.#tool, "tree").lay(way, wide, color);
  }

  #stroke(way: Way, width: number, color: Color, on: Stroke["on"]): Stroke {
    const { draw, dip } = this.#tool;
    const seed = draw() * 90;
    return {
      ...COAT,
      way,
      width,
      from: color,
      to: color,
      seed,
      dip: dip(),
      on,
    };
  }
}
interface Search {
  readonly isDone: boolean;
  readonly isWater: boolean;
  /** How large the strokes are beside the usual ones. */
  readonly size: number;
}

function brushFor({
  isDone,
  isWater,
}: Omit<Search, "size">): typeof BROAD | typeof LAND | typeof WATER {
  if (isWater) return WATER;
  return isDone ? LAND : BROAD;
}
/** How much lighter or deeper a color gets, as a share of it, and at least. In a dark place a share alone could not be seen. */
const CHANGE = { share: 0.18, least: 0.1 } as const;
/** Sun is warm and shade is cool, so red changes most and blue least. */
const WARMTH: Color = [1, 0.85, 0.35];
/** Land with less green than this lies in the shade already. Deeper still it would look like a hole. */
const DARK = 0.42;
/** A stroke that differs less than this from what lies there is none that one sees. */
const SEEN = 0.075;
function inMood([red, green, blue]: Color, mood: Mood, light: number): Color {
  const of = (v: number, k: 0 | 1 | 2): number => {
    const change = Math.max(CHANGE.least, v * CHANGE.share) * WARMTH[k];
    return clamp((v + mood * change) * light);
  };
  return [of(red, 0), of(green, 1), of(blue, 2)];
}
/** Where along a stroke he looks what is there. A brook is narrow. */
const LOOKS = Array.from({ length: 13 }, (_, i) => i / 12 - 0.5);
/** Paint as on the rest of the land. */
const COAT = {
  tool: "brush",
  isFlat: true,
  load: 1.45,
  dry: 0.14,
  pick: 0.03,
  body: 0.3,
  wet: 0.24,
} as const;
const ROUND = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
