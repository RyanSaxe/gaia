// The names on the map. Every village has its name written into the painting, near
// its landmark, on calm ground, off every roof and away from the frame.

import { villageNames } from "@gaia/land";
import { clamp, smooth } from "@gaia/numbers";
import { letter, widthOf } from "../letterer.ts";
import type { Eye, HeightAt } from "./eye.ts";
import {
  type Box,
  type MapGround,
  type Named,
  type Standing,
  mapGround,
} from "./ground.ts";
import type { Pixels } from "./pixels.ts";

/** A name as it stands in the painting, whatever its size. */
export interface WrittenName {
  /** What it is the name of. */
  readonly id: string;
  readonly text: string;
  /** The middle of its line, from 0 to 1 from the upper left. */
  readonly x: number;
  readonly y: number;
  /** The height of an x as a share of the painting's height. */
  readonly size: number;
  readonly seed: number;
  /** How light the ground under it is, 0 to 1. */
  readonly ground: number;
}

/** The height of an x as a share of the height of a wide and of an upright painting. */
const SIZES = { wide: 0.027, tall: 0.03 } as const;
/** What a village may do for its name, one after the other: write it smaller, touch a roof with a share of it, and come closer to the next name. Only then may its landmark not be the nearest one. The last way always finds a place, since no village goes without a name. */
const WAYS = [
  { small: 1, touch: 0.01, apart: 3, isNearest: true },
  { small: 0.9, touch: 0.01, apart: 2.2, isNearest: true },
  { small: 0.82, touch: 0.015, apart: 1.4, isNearest: true },
  { small: 0.82, touch: 0.08, apart: 0.8, isNearest: true },
  { small: 0.82, touch: 0.08, apart: 0.8, isNearest: false },
  { small: 0.75, touch: 1, apart: 0, isNearest: false },
] as const;
type Way = (typeof WAYS)[number];
/** A picture that is slimmer than this has smaller names, or they would find no room. */
const SLIM = 0.95;
/** Villages from which on all names are written smaller. */
const MANY = 9;

/** A place for a name: the middle of its line in squares, and the room it takes. */
interface Spot {
  readonly x: number;
  readonly y: number;
  readonly box: Box;
}
/** A name that looks for a place beside its landmark. Its measures are in squares. */
interface Seeking {
  readonly mark: Standing;
  /** All other landmarks, and the buildings of its own village and of all others. */
  readonly others: readonly Standing[];
  readonly own: readonly Standing[];
  readonly foreign: readonly Standing[];
  readonly wide: number;
  readonly size: number;
  readonly way: Way;
}

/** All places round a landmark, row after row. */
function* spotsFor({ mark, wide, size }: Seeking): Generator<Spot> {
  const { x: middle, y: foot, meter } = mark;
  const down = 14 * meter + size * 3;
  const aside = wide / 2 + 32 * meter;
  for (let dy = -56 * meter; dy < down; dy += size * 0.3) {
    for (let dx = -aside; dx < aside; dx += size * 0.35) {
      const [x, y] = [middle + dx, foot + dy];
      yield {
        x,
        y,
        box: {
          left: Math.trunc(x - wide / 2 - size * 0.3),
          right: Math.trunc(x + wide / 2 + size * 0.3),
          top: Math.trunc(y - size * 1.7),
          bottom: Math.trunc(y + size * 0.7),
        },
      };
    }
  }
}

/** Whether a name has room there: within the frame, away from the others, and off the roofs. */
function hasRoom(
  { left, right, top, bottom }: Box,
  { size, way }: Seeking,
  ground: MapGround,
  taken: readonly Box[],
): boolean {
  const { width, height } = ground;
  const isInside =
    left >= width * 0.05 &&
    right <= width * 0.95 &&
    top >= height * 0.06 &&
    bottom <= height * 0.975;
  if (!isInside) return false;
  const [aside, above] = [size * way.apart, size * 0.6];
  const isTaken = taken.some(
    (other) =>
      left < other.right + aside &&
      right > other.left - aside &&
      top < other.bottom + above &&
      bottom > other.top - above,
  );
  if (isTaken) return false;
  return ground.roofs.mean({ left, right, top, bottom }) <= way.touch;
}

/** How far a name at a place is from the nearest of some buildings, in squares. */
const gapTo = (
  { x, y }: Spot,
  { wide, size }: Seeking,
  all: readonly Standing[],
): number =>
  all.reduce((least, to) => {
    const aside = Math.max(0, Math.abs(x - to.x) - wide / 2);
    const down = y - size * 0.5 - (to.y - 9 * to.meter);
    return Math.min(least, Math.hypot(aside, down));
  }, 1e9);

/** How little a place suits a name. It suits best on calm, dark, open land, close to its own landmark and far from others. */
function costOf(
  spot: Spot,
  seeking: Seeking,
  { light, unrest, crowns }: MapGround,
): number {
  const { x, y, box } = spot;
  const { mark, others, wide, size } = seeking;
  const { meter } = mark;
  const own = Math.max(gapTo(spot, seeking, [mark]), 8 * meter);
  const other = gapTo(spot, seeking, others);
  const [dx, dy] = [x - mark.x, y - mark.y];
  const far =
    Math.hypot(
      Math.max(0, Math.abs(dx) - wide / 2 - 9 * meter),
      Math.max(0, dy - size * 1.5, -30 * meter - dy),
    ) / size;
  return (
    unrest.mean(box) * 18 +
    smooth(0.42, 0.6, light.mean(box)) * 1.1 +
    crowns.mean(box) * 1.8 +
    far * 1.2 +
    (dy < -20 * meter ? 0.35 : 0) +
    6 * Math.max(0, 1.5 - other / own)
  );
}

function leastOf(
  spots: readonly Spot[],
  costAt: (spot: Spot) => number,
): Spot | undefined {
  let best: Spot | undefined;
  let least = Infinity;
  for (const spot of spots) {
    const cost = costAt(spot);
    if (cost < least) [best, least] = [spot, cost];
  }
  return best;
}

/** The best place for a name. One sees at once what it belongs to, so it leaves a lake only for a place that is as near to its landmark and beside its own village. */
function bestFor(
  seeking: Seeking,
  ground: MapGround,
  taken: readonly Box[],
): Spot | undefined {
  const { mark, others, own, foreign, way } = seeking;
  const spots = [...spotsFor(seeking)].filter(
    (spot) =>
      hasRoom(spot.box, seeking, ground, taken) &&
      (!way.isNearest ||
        gapTo(spot, seeking, [mark]) <= gapTo(spot, seeking, others)),
  );
  const best = leastOf(spots, (spot) => costOf(spot, seeking, ground));
  if (best === undefined || ground.water.mean(best.box) === 0) return best;
  const far = gapTo(best, seeking, [mark]);
  const near = spots.filter(
    (spot) =>
      gapTo(spot, seeking, [mark]) <= far &&
      gapTo(spot, seeking, own) < gapTo(spot, seeking, foreign),
  );
  return leastOf(
    [best, ...near],
    (spot) => costOf(spot, seeking, ground) + ground.water.mean(spot.box) * 1.6,
  );
}

const rounded = (value: number, digits: number): number =>
  Number(value.toFixed(digits));

/** Finds a place for the name of every village, the most important first. `picture` is the painting without names. */
export function placeNames(
  world: Named,
  height: HeightAt,
  eye: Eye,
  picture: Pixels,
): WrittenName[] {
  const { regions } = world;
  const ground = mapGround(world, height, eye, picture);
  const { buildings } = ground;
  const landmarks = buildings.filter(
    ({ thing }) => thing.seat === "heart" || thing.kind === "landmark",
  );
  const leadOf = ({ thing }: Standing): string | undefined =>
    regions[thing.region]?.lead;
  const texts = villageNames(regions);
  const byLead = new Map(regions.map((region) => [region.lead, region]));
  const villages = landmarks
    .flatMap((mark) => {
      const region = byLead.get(mark.thing.entity.id);
      return region ? [{ mark, region }] : [];
    })
    .toSorted((a, b) => b.region.importance - a.region.importance);
  const form = picture.width / picture.height;
  const crowd = clamp(Math.sqrt(MANY / villages.length), 0.72, 1);
  const usual =
    SIZES[form > 1 ? "wide" : "tall"] * crowd * Math.min(1, form / SLIM);
  const squares = picture.height / (picture.width / ground.width);
  const taken: Box[] = [];
  return villages.flatMap(({ mark, region }, n): WrittenName[] => {
    const text = texts.get(region.lead) as string;
    const others = landmarks.filter((one) => one !== mark);
    const own = buildings.filter((one) => leadOf(one) === region.lead);
    const foreign = buildings.filter((one) => leadOf(one) !== region.lead);
    const seed = 3 + n;
    for (const way of WAYS) {
      const share = usual * way.small;
      const size = share * squares;
      const wide = widthOf(text, size, seed);
      const spot = bestFor(
        { mark, others, own, foreign, wide, size, way },
        ground,
        taken,
      );
      if (spot === undefined) continue;
      taken.push(spot.box);
      return [
        {
          id: region.lead,
          text,
          x: rounded(spot.x / ground.width, 4),
          y: rounded(spot.y / ground.height, 4),
          size: rounded(share, 4),
          seed,
          ground: rounded(ground.light.mean(spot.box), 2),
        },
      ];
    }
    return [];
  });
}

const INK = "#f6eccc";
const SHADE = "rgb(14, 34, 28)";
const HALO = "rgb(20, 26, 22)";

/** The strokes of a name as something that covers as much as there is paint. */
function covering(strokes: OffscreenCanvas): ImageData {
  const { width, height } = strokes;
  const from = strokes.getContext("2d") as OffscreenCanvasRenderingContext2D;
  const paint = from.getImageData(0, 0, width, height);
  for (let at = 0; at < paint.data.length; at += 4) {
    paint.data[at + 3] = paint.data[at] as number;
    paint.data.fill(255, at, at + 3);
  }
  return paint;
}
/** The same in one color. */
function inked(strokes: ImageData, color: string): OffscreenCanvas {
  const { width, height } = strokes;
  const canvas = new OffscreenCanvas(width, height);
  const c = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
  c.putImageData(strokes, 0, 0);
  c.globalCompositeOperation = "source-in";
  c.fillStyle = color;
  c.fillRect(0, 0, width, height);
  return canvas;
}

/** Writes names into a painting of any size, each backed by a soft shadow and crisp dark ink halo so pale stone stays legible. */
export function writeNames(
  c: OffscreenCanvasRenderingContext2D,
  names: readonly WrittenName[],
): void {
  const { width, height } = c.canvas;
  for (const { text, seed, ground, ...name } of names) {
    const size = name.size * height;
    const { canvas, ...own } = letter(text, size, seed);
    const x = name.x * width - own.width / 2 - own.x;
    const y = name.y * height - own.y;
    const strokes = covering(canvas);
    const shade = inked(strokes, SHADE);
    const halo = inked(strokes, HALO);
    const pale = smooth(0.32, 0.58, ground);
    const drop = Math.max(0.9, size * 0.06);
    c.save();
    // Broad soft backing shade lifts the label off busy or pale terrain.
    c.globalAlpha = 0.36 + 0.5 * pale;
    c.filter = `blur(${Math.max(1.5, size * 0.36)}px)`;
    c.drawImage(shade, x, y + drop);
    c.drawImage(shade, x, y + drop);
    // Tight dark ink halo preserves crisp letter contrast over light stone areas.
    c.globalAlpha = 0.52 + 0.38 * pale;
    c.filter = `blur(${Math.max(0.8, size * 0.1)}px)`;
    for (const [ox, oy] of [
      [-drop, 0],
      [drop, 0],
      [0, -drop * 0.7],
      [0, drop * 1.15],
    ] as const) {
      c.drawImage(halo, x + ox, y + oy);
    }
    c.filter = "none";
    c.globalAlpha = 0.98;
    c.drawImage(inked(strokes, INK), x, y);
    c.restore();
  }
}
