// How the painter sees a place: as flat shapes, the flatter the wider his brush, with
// the direction in which a brush goes over each spot, and what he cares for.

import { smooth } from "@gaia/numbers";
import { KINDS, type Seen, type SpotKind } from "../seen.ts";
import { type House, PARTS, type PartName, houseIn } from "./house.ts";
import { type Way, barsIn, straightIn } from "./lines.ts";
import { maskOf } from "./mask.ts";
import { blur, blurred, flat, flow, greyOf, turned } from "./raster.ts";

/** What he can work on: the whole picture with one thing in mind, or one part of a house. */
export type Care =
  | "cover"
  | "first"
  | "land"
  | "form"
  | "things"
  | "around"
  | "meadow"
  | "accent"
  | "small"
  | "foot"
  | PartName;

type PerKind = Readonly<Record<SpotKind, number>>;
const perKind = (
  air: number,
  afar: number,
  house: number,
  tree: number,
  ground: number,
  way: number,
  beds: number,
): PerKind => ({ air, afar, house, tree, ground, way, beds });

/** How much he cares for a spot while he works on something. */
const CARES = {
  cover: perKind(1, 1, 1, 1, 1, 1, 1),
  first: perKind(0.7, 0.8, 1.7, 1.1, 0.9, 1.1, 1),
  land: perKind(1, 0.25, 0, 0, 1.1, 1.35, 0.3),
  form: perKind(0.62, 0.72, 1.45, 0.95, 0.75, 0.85, 1),
  things: perKind(0, 1, 0, 1, 0, 0, 1),
  planes: perKind(0, 0, 1.3, 0, 0, 0, 0),
  around: perKind(0.9, 1, 0.12, 1, 0.35, 0.35, 1.25),
  meadow: perKind(0, 0, 0, 0, 1, 0.6, 0.2),
  small: perKind(0.4, 0.8, 1.2, 0.9, 1.2, 0.9, 1),
  accent: perKind(0.12, 0.3, 1.6, 0.6, 0.3, 0.12, 0.8),
} as const;
/** The direction of a brush where nothing else says one, as an angle: down the wall, along the land, and round the crown. */
const RESTING = perKind(-0.06, -0.5, 1.57, -0.5, 0.03, 0.1, -0.7);

const LEAVES: ReadonlySet<SpotKind> = new Set(["tree", "beds", "afar"]);
const LAND: ReadonlySet<SpotKind> = new Set(["ground", "way", "beds"]);
/** Parts that are painted from the picture itself, since flat shapes no longer have them. */
const FINE: ReadonlySet<Care> = new Set([
  "small",
  "beam",
  "frame",
  "post",
  "bloom",
  "door",
]);
/** Parts whose straight lines are taken from themselves and not from the picture. */
const LINED: ReadonlySet<Care> = new Set(["beam", "frame", "post"]);
/** For these he looks at all that lies on a house, for the others only at its planes. */
const WHOLE: ReadonlySet<Care> = new Set(["form", "around", "accent"]);
/** So much darker a crown is laid in. Its light comes on top. */
const DUSK = 0.72;
/** Meters beyond which all is equally far. The sky has no end, and no direction could be told next to it. */
const HORIZON = 2000;

const later = <T>(make: () => T): (() => T) => {
  let made: { readonly it: T } | undefined;
  return () => {
    made ??= { it: make() };
    return made.it;
  };
};

/** How large the shape round every spot is, as the way to its nearest edge, and a direction that goes along that edge, round a crown and up the slope of a roof. */
export interface Forms {
  readonly room: Float32Array;
  readonly along: Float32Array;
}

export interface EyesOrder {
  /** Canvas pixels to a spot. */
  readonly scale: number;
  /** How large the canvas is beside the one all brushes are measured for. */
  readonly unit: number;
  readonly draw: () => number;
}

export class Eyes {
  readonly seen: Seen;
  readonly house: House;
  readonly kinds: readonly SpotKind[];
  readonly #count: number;
  readonly #order: EyesOrder;
  readonly #resting: Float32Array;
  readonly #cares: Map<Care, Float32Array>;
  readonly #lines = new Map<Care, Way[]>();
  readonly #along = new Map<() => Float32Array, Float32Array>();

  constructor(seen: Seen, order: EyesOrder) {
    this.seen = seen;
    this.#count = seen.width * seen.height;
    this.#order = order;
    this.kinds = Array.from(seen.kinds, (k) => KINDS[k] as SpotKind);
    this.house = houseIn(seen, (i) => this.kinds[i] === "house");
    this.#resting = this.#restingOf();
    this.#cares = this.#caresOf();
  }

  // Shapes, from the flattest to the picture nearly as it is

  readonly #calm = later(() => flat(this.seen.colors, this.seen, 1));
  /** Large brushes see no flowers in the grass, and no beams on the house. */
  readonly #under = later(() => {
    const colors = flat(this.seen.colors, this.seen, 2);
    const { mask, plain } = this.house;
    for (let i = 0; i < this.#count; i++) {
      if (mask[i] === 0) continue;
      colors.set(plain.subarray(i * 3, i * 3 + 3), i * 3);
    }
    return colors;
  });
  readonly #broad = later(() =>
    flat(this.#under(), this.seen, Math.round(this.seen.width / 60)),
  );
  readonly #shapes = later(() =>
    flat(this.#under(), this.seen, Math.round(this.seen.width / 110)),
  );
  readonly #things = later(() => flat(this.#calm(), this.seen, 3));
  /** The light on a meadow has no borders, but it is stronger than it looks. */
  readonly #soft = later(() => {
    const { width } = this.seen;
    const colors = blurred(this.#broad(), this.seen, 3, width / 110);
    const wide = blurred(colors, this.seen, 3, width / 14);
    return colors.map((v, i) =>
      Math.min(1, Math.max(0, v + (v - (wide[i] as number)) * 0.45)),
    );
  });
  /** The first shapes over another picture, with their crowns still dark. */
  readonly dusk = later(() => {
    const colors = Float32Array.from(this.#broad());
    for (let i = 0; i < this.#count; i++) {
      if (this.kinds[i] !== "tree" && this.kinds[i] !== "beds") continue;
      for (let k = i * 3; k < i * 3 + 3; k++) {
        colors[k] = (colors[k] as number) * DUSK;
      }
    }
    return colors;
  });

  #shapeFor(width: number, care: Care): () => Float32Array {
    if (WHOLE.has(care)) return width > 14 ? this.#things : this.#calm;
    if (width > 60) return this.#broad;
    return width > 20 ? this.#shapes : this.#calm;
  }
  /** The picture as he sees it for a brush so wide. */
  shape(width: number, care: Care): Float32Array {
    if (FINE.has(care)) return this.seen.colors;
    if (care === "meadow") return this.#soft();
    if (care === "roof" || care === "planes") return this.house.plain;
    return this.#shapeFor(width, care)();
  }
  /** The way of a brush over every spot. */
  along(width: number, care: Care): Float32Array {
    if (care === "small") return this.#blades();
    const shape = this.#shapeFor(width, care);
    const known = this.#along.get(shape);
    if (known !== undefined) return known;
    const { scale, unit } = this.#order;
    const sigma = Math.max(3, (width * unit) / 2 / scale);
    const { along, sure } = flow(greyOf(shape()), this.seen, sigma);
    for (let i = 0; i < this.#count; i++) {
      const share = smooth(0.3, 0.65, sure[i] as number);
      const rest = this.#resting[i] as number;
      along[i] = turned(rest, along[i] as number, share);
    }
    this.#along.set(shape, along);
    return along;
  }
  /** Blades and twigs stand as they grow, whichever way the slope goes. */
  readonly #blades = later(
    () => flow(greyOf(this.seen.colors), this.seen, 1.2).along,
  );
  readonly #edges = later(() =>
    straightIn(greyOf(this.seen.colors), this.seen, 7),
  );
  /** The straight edges near which a thin brush looks for its way. */
  edges(care: Care): readonly Way[] {
    return this.#lines.get(care) ?? this.#edges();
  }
  care(name: Care): Float32Array {
    return this.#cares.get(name) as Float32Array;
  }

  // What he knows from the start

  #weigh(values: PerKind): Float32Array {
    return Float32Array.from(this.kinds, (kind) => values[kind]);
  }
  /** On the ground a brush follows what is equally far away, and beside a path its bend. */
  #restingOf(): Float32Array {
    const { seen, kinds } = this;
    const resting = this.#weigh(RESTING);
    const depth = seen.distances.map((far) =>
      Math.log(Math.min(HORIZON, Math.max(1, far))),
    );
    const path = Float32Array.from(kinds, (kind) => (kind === "way" ? 1 : 0));
    const beside = blurred(path, seen, 1, seen.width * 0.035);
    const level = flow(blur(depth, seen, 1, 4), seen, 6).along;
    const bend = flow(blur(path, seen, 1, 4), seen, 6);
    for (let i = 0; i < this.#count; i++) {
      if (kinds[i] !== "ground" && kinds[i] !== "way") continue;
      const share =
        Math.min(1, (beside[i] as number) * 2.2) *
        smooth(0.2, 0.6, bend.sure[i] as number);
      resting[i] = turned(level[i] as number, bend.along[i] as number, share);
    }
    const roof = this.house.parts?.roof;
    if (roof === undefined) return resting;
    const slope = flow(blurred(roof, seen, 1, 6), seen, 9).along;
    return resting.map((v, i) => (roof[i] === 1 ? (slope[i] as number) : v));
  }
  #caresOf(): Map<Care, Float32Array> {
    const { seen, house, kinds } = this;
    const cares = new Map<Care, Float32Array>();
    for (const [name, values] of Object.entries(CARES)) {
      cares.set(name as Care, this.#weigh(values));
    }
    const form = cares.get("form") as Float32Array;
    for (let i = 0; i < this.#count; i++) {
      const y = Math.floor(i / seen.width) / seen.height;
      form[i] = (form[i] as number) * (1 - 0.25 * smooth(0.8, 1, y));
    }
    const { parts } = house;
    for (const name of parts === undefined ? [] : PARTS) {
      const part = parts?.[name] ?? new Uint8Array();
      const care = blurred(part, seen, 1, 0.6);
      cares.set(
        name,
        care.map((v) => v * 1.3),
      );
      if (LINED.has(name)) this.#lines.set(name, barsIn(part, seen));
    }
    const isLand = maskOf(this.#count, (i) => LAND.has(kinds[i] as SpotKind));
    const land = blurred(isLand, seen, 1, 3);
    const foot = blurred(house.own, seen, 1, 3);
    cares.set(
      "foot",
      foot.map((v, i) => v * (land[i] as number) * 4),
    );
    return cares;
  }

  /** For a picture that has to be there in a moment. */
  readonly forms = later((): Forms => {
    const { seen, kinds } = this;
    const room = this.#roomOf();
    const near = room.map((v) => Math.min(v, 40));
    const { along } = flow(blur(near, seen, 1, 1.5), seen, 3);
    const some = kinds.map(() => this.#order.draw() - 0.5);
    const sway = blurred(some, seen, 1, 7);
    const most = sway.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    const ways = this.#resting.map((rest, i) => {
      const kind = kinds[i] as SpotKind;
      if (kind === "air" || kind === "ground" || kind === "way") return rest;
      const swayed = LEAVES.has(kind) ? ((sway[i] as number) / most) * 1.3 : 0;
      return (along[i] as number) + swayed;
    });
    return { room, along: ways };
  });
  /** Whether a border runs between two spots that lie side by side. */
  #isBorder(i: number, j: number): boolean {
    const a = this.kinds[i] as SpotKind;
    const b = this.kinds[j] as SpotKind;
    const areLeaves = LEAVES.has(a) && LEAVES.has(b);
    const isOneLand = LAND.has(a) && LAND.has(b);
    if (a !== b && !areLeaves && !isOneLand) return true;
    const colors = areLeaves ? this.#broad() : this.#shapes();
    let off = 0;
    for (let k = 0; k < 3; k++) {
      const here = colors[i * 3 + k] as number;
      off += Math.abs(here - (colors[j * 3 + k] as number));
    }
    return off > (areLeaves ? 0.3 : 0.2);
  }
  #markBorders(room: Float32Array): void {
    const { width, height } = this.seen;
    for (let i = 0; i < this.#count; i++) {
      const isLastOfRow = (i + 1) % width === 0;
      for (const step of isLastOfRow ? [width] : [1, width]) {
        const j = i + step;
        if (j >= width * height || !this.#isBorder(i, j)) continue;
        room[i] = 0.5;
        room[j] = 0.5;
      }
    }
  }
  /** The way from every spot to the nearest border, over its eight neighbors. */
  #roomOf(): Float32Array {
    const { width, height } = this.seen;
    const room = new Float32Array(this.#count).fill(99);
    this.#markBorders(room);
    const take = (i: number, x: number, y: number, way: number): void => {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      const far = (room[y * width + x] as number) + way;
      if (far < (room[i] as number)) room[i] = far;
    };
    // Once from the upper left and once from the lower right is enough.
    for (const step of [1, -1]) {
      for (let k = 0; k < this.#count; k++) {
        const i = step === 1 ? k : this.#count - 1 - k;
        const x = i % width;
        const y = Math.floor(i / width);
        take(i, x - step, y, 1);
        take(i, x, y - step, 1);
        take(i, x - 1, y - step, 1.41);
        take(i, x + 1, y - step, 1.41);
      }
    }
    return room;
  }
}
