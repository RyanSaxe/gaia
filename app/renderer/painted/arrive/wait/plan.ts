// What he paints while a world is built for the first time: its map, and of that only
// what is really done. The land broadly at first, then place after place the land
// there, its ways, and thing after thing. While nothing new can be seen he goes calmly
// over what is there.

import { clamp, drawsFrom } from "@gaia/numbers";
import type { MapThing } from "../../easel/first/map.ts";
import type { Point } from "../hand/lines.ts";
import type { Grid } from "../hand/raster.ts";
import type { Color, Stroke } from "../hand/stroke.ts";
import { Calm, type Gesture, type Shown } from "./calm.ts";
import {
  Fine,
  LAND,
  type LandLayer,
  SPOT,
  spotsUnder,
  colorAt,
} from "./fine.ts";
import type { Bare, Posed } from "./portrait.ts";
import type { ReadyMap } from "./ready.ts";
import type { Sweep } from "./sweeps.ts";
import {
  type SweepKind,
  type Tool,
  giantOf,
  isTall,
  lineOf,
  sweepOf,
  thingOf,
} from "./things.ts";
import { nameOf } from "./words.ts";

/** How dark the grass is in the shadow of a house. */
const SHADED = 0.68;
/** The canvas all brushes are measured for, in pixels. */
export const USUAL = 1984 * 1116;
const SEED = 7;
/** What he does meanwhile has its own chance, so that houses and trees are the same however long a build takes. */
const CALM_SEED = 23;
/** So much of the work he takes on at once, at most. */
const PART = 1 / 40;
/** Things as they stand one before the other, but place by place and not in rows: so many rows, and how far they wind. */
const ROWS = 14;

/** A stroke that shows something new: the land before anything stands on it, or what is done of the world. */
export interface WaitStep {
  readonly stroke: Stroke;
  readonly pace: "land" | "due";
}

/** Whatever waits for its share of the work. */
interface Waiting {
  readonly when: number;
}

export const canvasOf = ({ width, height }: Grid): Grid => ({
  width: width * SPOT,
  height: height * SPOT,
});

export class WaitPlan {
  readonly #map: ReadyMap;
  readonly #tool: Tool;
  readonly #fine: Fine;
  readonly #spots: ByShare;
  readonly #calm: Calm;
  /** Where something stands behind which a way disappears. */
  readonly #isHiding: Uint8Array;
  /** Large things by their ID that are to be painted from a picture, and those pictures as they come. None stands for a thing that has no picture and is painted like the small ones. */
  readonly #awaited: Set<string>;
  readonly #portraits = new Map<string, Posed | undefined>();
  /** What is done but still waits for its picture. */
  #late: MapThing[] = [];
  /** The share of the work up to which everything is painted. */
  #done = -1;
  /** How much of the world is built, from 0 to 1. He learns it as he goes. */
  share = 0;
  /** How many of the strokes he has thought of lie on the canvas. Only trees that stand there stir. */
  laid = 0;
  #thought = 0;
  readonly #steps = this.#dues();
  /** Trees, and after how many strokes each of them stands there. */
  readonly #trees: { readonly tree: MapThing; readonly after: number }[] = [];
  /** The number of the tree that one sees at a spot, or -1. */
  readonly #treeAt: Int32Array;

  /** `awaited` are the things of which pictures will come. */
  constructor(map: ReadyMap, awaited: Iterable<string> = []) {
    const canvas = canvasOf(map);
    const draw = drawsFrom(SEED);
    const unit = Math.sqrt((canvas.width * canvas.height) / USUAL);
    const fine = new Fine(map, unit, draw);
    const dip = (): number => ++fine.dip;
    this.#map = map;
    this.#awaited = new Set(awaited);
    this.#fine = fine;
    this.#spots = new ByShare(map.when);
    this.#isHiding = new Uint8Array(map.when.length);
    this.#tool = { canvas, light: map.light, draw, unit, dip };
    this.#treeAt = new Int32Array(map.when.length).fill(-1);
    this.#calm = new Calm(
      map,
      { ...this.#tool, draw: drawsFrom(CALM_SEED) },
      this.#shown(),
    );
  }
  #shown(): Shown {
    const { when } = this.#map;
    return {
      isTaken: (i): boolean => this.#fine.isTaken(i),
      colorAt: (i): Color => this.#fine.colorAt(i),
      isDone: (i): boolean => (when[i] as number) <= this.#done,
      treeAt: (i): MapThing | undefined =>
        this.#trees[this.#treeAt[i] ?? -1]?.tree,
      trees: (): MapThing[] =>
        this.#trees
          .filter(({ after }) => after <= this.laid)
          .map(({ tree }) => tree),
    };
  }

  /** Brings the picture of a large thing, or says that there will be none. */
  bring(id: string, portrait: Posed | undefined): void {
    this.#portraits.set(id, portrait);
  }

  /** The next stroke that shows something new, or nothing while there is none. */
  next(): WaitStep | undefined {
    const step = this.#steps.next().value;
    if (step !== undefined) this.#thought++;
    return step;
  }
  /** Something to do meanwhile. */
  calm(): Gesture {
    const gesture = this.#calm.next();
    for (const stroke of gesture.strokes) this.#fine.believe(stroke);
    return gesture;
  }

  /** It never ends, for more may be built. */
  *#dues(): Generator<WaitStep | undefined, never> {
    const all = new Uint8Array(this.#map.when.length).fill(1);
    yield* inPace("land", this.#land(all, ["ground"]));
    for (;;) {
      yield* inPace("due", this.#latecomers());
      if (this.#done >= this.share) {
        yield undefined;
        continue;
      }
      const from = this.#done;
      const to = Math.min(this.share, Math.max(0, from) + PART);
      yield* inPace("due", this.#part(from, to));
      this.#done = to;
    }
  }

  #land(isMine: Uint8Array, names: readonly LandLayer[]): Generator<Stroke> {
    const { looks } = this.#map;
    const passes = names.map((name) => ({
      layer: LAND[name],
      look: looks[name],
    }));
    return this.#fine.paint(isMine, passes);
  }
  /** All that is done between two shares of the work. */
  *#part(from: number, to: number): Generator<Stroke> {
    const { lines, things, names } = this.#map;
    const isDue = (one: Waiting): boolean => one.when > from && one.when <= to;
    const spots = this.#spots
      .between(from, to)
      .filter((i) => !this.#fine.isTaken(i));
    if (spots.length > 0) {
      const isMine = new Uint8Array(this.#map.when.length);
      for (const i of spots) isMine[i] = 1;
      yield* this.#land(isMine, ["land", "shapes"]);
    }
    for (const line of lines.filter(isDue)) {
      const isHidden = (point: Point): boolean => this.#isHiddenAt(point);
      yield* this.#set(lineOf(line, this.#tool, isHidden));
    }
    for (const thing of inOrder(things.filter(isDue))) {
      yield* this.#thing(thing);
    }
    for (const name of names.filter(isDue)) {
      yield* this.#set(nameOf(name, this.#tool));
    }
  }
  /** Things whose pictures have come since their turn. */
  *#latecomers(): Generator<Stroke> {
    const ready = this.#late.filter(({ id }) => this.#portraits.has(id));
    if (ready.length === 0) return;
    this.#late = this.#late.filter((thing) => !ready.includes(thing));
    for (const thing of inOrder(ready)) yield* this.#thing(thing);
  }
  *#thing(thing: MapThing): Generator<Stroke> {
    const { id } = thing;
    if (this.#awaited.has(id) && !this.#portraits.has(id)) {
      // Its place stays open. A stand-in would be painted over a moment later.
      this.#late.push(thing);
      return;
    }
    const portrait = this.#portraits.get(id);
    if (portrait?.is === "tree") {
      const { dark, light, meter } = portrait;
      const giant = { ...thing, dark, light, meter };
      yield* this.#set(giantOf(giant, this.#tool), {
        hides: true,
      });
      return;
    }
    if (portrait === undefined) {
      const hides = isTall(thing, this.#tool);
      const isTree = thing.is === "tree";
      const tree = isTree ? this.#trees.length : -1;
      yield* this.#set(thingOf(thing, this.#tool), { hides, tree });
      if (isTree) this.#trees.push({ tree: thing, after: this.#thought });
      return;
    }
    const { shadow, hedge, first, lawns, planes, windows, spots } = portrait;
    yield* this.#sweeps([this.#onLand(shadow, SHADED)], "shadow");
    yield* this.#sweeps(hedge, "hedge");
    yield* this.#sweeps(first, "plane");
    const green = lawns.map((lawn) => this.#onLand(lawn, 1));
    yield* this.#sweeps(green, "plane");
    yield* this.#sweeps(planes, "plane");
    yield* this.#sweeps(windows, "window");
    this.#fine.take(spots);
    for (const spot of spots) this.#isHiding[spot] = 1;
  }
  /** A stroke in the color of the land where its middle lies, in so much light. */
  #onLand({ way, width }: Bare, light: number): Sweep {
    const { width: wide, height, colors } = this.#map;
    const mean = (k: 0 | 1): number =>
      way.reduce((sum, point) => sum + point[k], 0) / way.length;
    const x = clamp(Math.round(mean(0)), 0, wide - 1);
    const y = clamp(Math.round(mean(1)), 0, height - 1);
    const [red, green, blue] = colorAt(colors, y * wide + x);
    const color: Color = [red * light, green * light, blue * light];
    return { way, width, color };
  }
  #sweeps(sweeps: readonly Sweep[], as: SweepKind): Generator<Stroke> {
    return this.#set(sweeps.map((sweep) => sweepOf(sweep, as, this.#tool)));
  }
  #isHiddenAt([x, y]: Point): boolean {
    const { width, height } = this.#map;
    const column = Math.floor(x / SPOT);
    const row = Math.floor(y / SPOT);
    const isIn = column >= 0 && row >= 0 && column < width && row < height;
    return isIn && this.#isHiding[row * width + column] === 1;
  }
  /** Lays what stands on the land, over which no land is painted any more. */
  *#set(
    strokes: Iterable<Stroke>,
    { hides = false, tree = -1 }: { hides?: boolean; tree?: number } = {},
  ): Generator<Stroke> {
    for (const stroke of strokes) {
      const spots = [...this.#spotsUnder(stroke)];
      this.#fine.believe(stroke);
      this.#fine.take(spots);
      for (const spot of spots) this.#treeAt[spot] = tree;
      if (hides) for (const spot of spots) this.#isHiding[spot] = 1;
      yield stroke;
    }
  }
  *#spotsUnder({ way, width }: Stroke): Generator<number> {
    const spots = way.map(([x, y]): Point => [x / SPOT, y / SPOT]);
    for (const [x, y] of spotsUnder(spots, width / SPOT / 2, this.#map)) {
      yield y * this.#map.width + x;
    }
  }
}

/** Finds the spots that are done between two shares of the work, without a look at all of them each time. */
class ByShare {
  readonly #when: Float32Array;
  readonly #steps = Array.from({ length: STEPS + 1 }, (): number[] => []);

  constructor(when: Float32Array) {
    this.#when = when;
    when.forEach((at, i) => this.#steps[stepOf(at)]?.push(i));
  }
  /** Those after `from`, up to `to`. */
  between(from: number, to: number): number[] {
    return this.#steps
      .slice(stepOf(from), stepOf(to) + 1)
      .flat()
      .filter((i) => {
        const at = this.#when[i] as number;
        return at > from && at <= to;
      });
  }
}
const STEPS = 512;
const stepOf = (share: number): number =>
  Math.min(STEPS, Math.max(0, Math.floor(share * STEPS)));

function* inPace(
  pace: WaitStep["pace"],
  strokes: Iterable<Stroke>,
): Generator<WaitStep> {
  for (const stroke of strokes) yield { stroke, pace };
}
function rowOf({ x, y }: MapThing): number {
  const row = Math.round(y * ROWS);
  return row + Math.sin(x * 9 + row) * 0.5;
}
/** From far to near, so that the nearer one stands before the other. */
function inOrder(things: readonly MapThing[]): MapThing[] {
  return things
    .map((thing) => ({ thing, row: rowOf(thing) }))
    .toSorted((a, b) => a.row - b.row)
    .map(({ thing }) => thing);
}
