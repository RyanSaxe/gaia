// Shared mark-budget thinning, form measurement, and sub-part mounting helpers.
// Keeps composite structures within per-tier mark ceilings and world clump room.

import { type Vec3, add, scale, totalOf, turnY } from "@gaia/numbers";
import type { Block, Form, Lamp, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { type Marks, PER_MARK } from "../paint/marks.ts";
import {
  BAGS,
  type Bag,
  Paint,
  type Parts,
  type Placed,
  rankOf,
} from "../paint/paint.ts";
import { pour } from "../paint/pour.ts";

/** Total mark-clump capacity of a world buffer. */
export const CLUMP_ROOM = 134_217_728;

/** Mark ceilings across weights 0..4 for each architectural tier. */
export const TIER_BUDGETS = {
  monument: [35_000, 60_000, 90_000, 125_000, 160_000],
  dwelling: [15_000, 30_000, 50_000, 70_000, 90_000],
  civic: [20_000, 40_000, 65_000, 88_000, 110_000],
  fixture: [2_000, 6_000, 12_000, 18_000, 25_000],
} as const satisfies Readonly<
  Record<string, readonly [number, number, number, number, number]>
>;

export type Tier = keyof typeof TIER_BUDGETS;

/** Returns the mark budget for a tier and weight. */
export const budgetFor = (tier: Tier, weight: Weight): number =>
  TIER_BUDGETS[tier][weight];

/** Stone palette ramp groups shared across plinths, walls and surrounds. */
export interface StonePalette {
  readonly main: number;
  readonly alt: number;
  readonly trim: number;
  readonly tone: number;
}

export const STONE_HUES = {
  honey: { main: R.ochre, alt: R.ochre, trim: R.ochre, tone: 0.015 },
  silver: { main: R.lead, alt: R.lead, trim: R.bone, tone: 0.08 },
  chalk: { main: R.white, alt: R.white, trim: R.white, tone: -0.02 },
  rose: { main: R.rosy, alt: R.clay, trim: R.rosy, tone: -0.13 },
} as const satisfies Readonly<Record<string, StonePalette>>;

export type StoneHue = keyof typeof STONE_HUES;

/** Bags that hold solid or foliage marks rather than soft washes. */
const SOLID_BAGS = ["leaves", "bloom", "solids", "canopy"] as const;

/** A waiting part placement that a budget can thin before settling. */
export interface ThinUse {
  readonly paint: Paint;
  readonly bag: Bag;
  readonly shown: number;
  full: number;
  mark: number;
}

/** Counts every mark across paints, including placed parts and waiting uses. */
export function marksOf(
  paints: readonly Paint[],
  uses: readonly ThinUse[] = [],
): number {
  const inPaints = totalOf(paints.map(({ marks }) => marks));
  return uses.reduce((sum, use) => sum + use.shown, inPaints);
}

/** Counts shown marks for a placed part given its original full count. */
function shownOf(placed: Placed, full: number): number {
  const prev = placed.full ?? 1;
  const total =
    prev > 0 ? Math.max(placed.marks, Math.round(placed.marks / prev)) : 0;
  let shown = 0;
  for (let i = 0; i < total; i++) {
    if (rankOf(i) < full) shown++;
  }
  return shown;
}

interface Pile {
  readonly paint: Paint;
  readonly bag: Bag;
  readonly marks: Marks;
  readonly uses: readonly ThinUse[];
  readonly placedCount: number;
}

const pileSize = ({ marks, uses, placedCount }: Pile): number =>
  uses.reduce((sum, use) => sum + use.shown, marks.count + placedCount);

const isLargePile = (pile: Pile): boolean => pileSize(pile) > 400;

/**
 * Keeps a set of paints inside a mark ceiling, following landmark's thinning
 * priority: foliage on the main paint gives way first (growing slightly to keep
 * density), then secondary canopies, then masonry/solids/bloom, and finally
 * fine-grained trimming so the total never exceeds `most`.
 */
export class MarkBudget {
  readonly #paints: readonly Paint[];
  readonly #uses: readonly ThinUse[];
  readonly #most: number;

  constructor(
    paints: readonly Paint[],
    most: number,
    uses: readonly ThinUse[] = [],
  ) {
    this.#paints = paints;
    this.#uses = uses;
    this.#most = Math.max(1, Math.min(most, CLUMP_ROOM));
  }

  get #count(): number {
    return marksOf(this.#paints, this.#uses);
  }

  #pile(paint: Paint, bag: Bag): Pile {
    const uses = this.#uses.filter((u) => u.paint === paint && u.bag === bag);
    const placedCount = paint.placed.reduce(
      (sum, p) => (p.bag === bag ? sum + p.marks : sum),
      0,
    );
    return { paint, bag, marks: paint.bags[bag], uses, placedCount };
  }

  #thin(piles: readonly Pile[], least: number): void {
    const over = this.#count - this.#most * 0.985;
    const all = totalOf(piles.map(pileSize));
    if (over <= 0 || all === 0) return;
    const share = Math.max(least, 1 - over / all);
    const grow = Math.min(1.36, share ** -0.4);
    for (const pile of piles) this.#thinPile(pile, share, grow);
  }

  #thinPile(pile: Pile, share: number, grow: number): void {
    const { paint, bag, marks, uses } = pile;
    for (const use of uses) {
      use.full *= share;
      use.mark *= grow;
    }
    let left = 0;
    marks.thin(() => {
      left += share;
      if (left < 1) return false;
      left--;
      return true;
    }, grow);
    if (pile.placedCount === 0) return;
    const updated = paint.placed.map((entry): Placed => {
      if (entry.bag !== bag) return entry;
      const full = (entry.full ?? 1) * share;
      const mark = (entry.mark ?? entry.size) * grow;
      return { ...entry, full, mark, marks: shownOf(entry, full) };
    });
    paint.placeAgain(updated);
  }

  keep(): void {
    if (this.#paints.length === 0 || this.#count <= this.#most) return;
    const [own, ...rest] = this.#paints as [Paint, ...Paint[]];
    const piles = (paint: Paint, bags: readonly Bag[]): Pile[] =>
      bags.map((bag) => this.#pile(paint, bag));
    this.#thin(piles(own, ["leaves"]), 0.42);
    const crowns = rest.flatMap((paint) => piles(paint, ["canopy"]));
    this.#thin(crowns.filter(isLargePile), 0.6);
    const broad = [
      ...piles(own, ["leaves", "solids", "bloom"]),
      ...rest.flatMap((paint) => piles(paint, SOLID_BAGS)),
    ];
    this.#thin(broad.filter(isLargePile), 0.05);
    this.#finishTrim();
  }

  #finishTrim(): void {
    if (this.#count <= this.#most) return;
    const allPiles = this.#paints.flatMap((paint) =>
      BAGS.map((bag) => this.#pile(paint, bag)),
    );
    this.#thin(allPiles, 0.02);
    for (let guard = 0; guard < 24 && this.#count > this.#most; guard++) {
      for (const use of this.#uses) use.full *= 0.94;
      for (const paint of this.#paints) {
        for (const bag of BAGS) {
          let keep = 0;
          paint.bags[bag].thin(() => {
            keep += 0.94;
            if (keep < 1) return false;
            keep--;
            return true;
          }, 1.02);
        }
        if (paint.placed.length > 0) {
          const next = paint.placed.map((entry) => {
            const full = (entry.full ?? 1) * 0.92;
            return { ...entry, full, marks: shownOf(entry, full) };
          });
          paint.placeAgain(next);
        }
      }
    }
  }
}

/** Keeps paints within `most` marks using `MarkBudget`'s thinning order. */
export function keepBudget(
  paints: readonly Paint[],
  most: number,
  uses: readonly ThinUse[] = [],
): void {
  new MarkBudget(paints, most, uses).keep();
}

/** Extents measured across solids, washes, bags, and placed parts. */
export function measureForm(
  paints: readonly Paint[],
): Pick<Form, "radius" | "height"> {
  let radius = 0.4;
  let height = 0.4;
  const reach = (x: number, y: number, z: number, pad = 0): void => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return;
    }
    radius = Math.max(radius, Math.hypot(x, z) + pad);
    height = Math.max(height, y + pad);
  };
  const scanPositions = (positions: ArrayLike<number>): void => {
    for (let i = 0; i < positions.length; i += 3) {
      reach(
        positions[i] as number,
        positions[i + 1] as number,
        positions[i + 2] as number,
      );
    }
  };
  const scanLayer = (layer: Pick<Paint, "built" | "wood" | "washes">): void => {
    scanPositions(layer.built.positions);
    scanPositions(layer.wood.positions);
    for (const sweep of layer.built.sweeps) scanPositions(sweep.positions);
    for (const sweep of layer.wood.sweeps) scanPositions(sweep.positions);
    for (const wash of layer.washes) scanPositions(wash.mesh.positions);
  };
  for (const paint of paints) {
    scanLayer(paint);
    for (const part of paint.movingParts) scanLayer(part);
    for (const bag of BAGS) {
      const { numbers } = paint.bags[bag];
      for (let i = 0; i < numbers.length; i += PER_MARK) {
        const w = Math.max(numbers[i + 3] as number, numbers[i + 7] as number);
        reach(
          numbers[i] as number,
          numbers[i + 1] as number,
          numbers[i + 2] as number,
          w,
        );
      }
    }
    for (const { p, size } of paint.placed) {
      reach(p[0], p[1], p[2], size * 0.45);
    }
  }
  return { radius, height };
}

/** A parent structure that can receive mounted sub-parts. */
export interface PartTarget {
  readonly paint: Paint;
  readonly parts: Parts;
  readonly solids?: (Post | Block)[];
  readonly lamps?: Lamp[];
}

function movedSolid(solid: Post | Block, at: Vec3, yaw: number): Post | Block {
  const placed = add(turnY(solid.at, yaw), at);
  if ("radius" in solid) return { ...solid, at: placed };
  return { ...solid, at: placed, turn: solid.turn + yaw };
}

function movedLamp(lamp: Lamp, at: Vec3, yaw: number): Lamp {
  return { ...lamp, at: add(turnY(lamp.at, yaw), at) };
}

/** Pours a sub-part form into `target` at `[x, y, z]` turned by `yaw`. */
export function mountPart(
  target: PartTarget,
  form: Form,
  at: Vec3 = [0, 0, 0],
  yaw = 0,
): void {
  for (const paint of form.paints) pour(target.paint, paint, at, yaw);
  if (target.solids !== undefined) {
    for (const solid of form.solids) {
      target.solids.push(movedSolid(solid, at, yaw));
    }
  }
  if (target.lamps !== undefined && form.lamps !== undefined) {
    for (const lamp of form.lamps) target.lamps.push(movedLamp(lamp, at, yaw));
  }
}

export interface PartPlacement {
  readonly form: Form;
  readonly at?: Vec3;
  readonly yaw?: number;
}

/** Composes multiple sub-part forms into one grounded `Form`. */
export function composeParts(
  entries: readonly PartPlacement[],
  parts: Parts,
  options: { readonly sink?: number; readonly budget?: number } = {},
): Form {
  const paint = new Paint(parts);
  const solids: (Post | Block)[] = [];
  const lamps: Lamp[] = [];
  let sink = options.sink ?? 0.4;
  const ORIGIN: Vec3 = [0, 0, 0];
  for (const { form, at = ORIGIN, yaw = 0 } of entries) {
    mountPart({ paint, parts, solids, lamps }, form, at, yaw);
    sink = Math.max(sink, form.sink);
  }
  if (options.budget !== undefined) keepBudget([paint], options.budget);
  const size = measureForm([paint]);
  const frontZ = size.radius + 1.5;
  return {
    paints: [paint],
    ...size,
    sink,
    solids,
    lamps,
    front: { at: scale([0, 0, frontZ], 1), turn: 0 },
  };
}
