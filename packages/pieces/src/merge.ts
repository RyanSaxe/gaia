// Fewer, larger marks for afar. Marks of one color that lie close together become
// one that covers about what they covered, keeps their mean light, and stays inside
// their outline, so a thing keeps its shape and its brightness as it goes away.

import { type Bag, MARK, PER_MARK } from "@gaia/forms";
import { type Vec3, clamp, length, lerp } from "@gaia/numbers";
import { Box } from "./box.ts";
import type { Strokes } from "./marks.ts";

/** Roughly how much of its square each brush shape paints, and how wide it is against its height, by its number. */
const SHAPES: readonly (readonly [fill: number, aspect: number])[] = [
  [0.52, 1.38],
  [0.46, 1.16],
  [0.26, 1.05],
  [0.22, 3.6],
  [0.22, 0.8],
  [0.28, 1.25],
  [0.34, 1.05],
  [0.45, 1],
  [0.28, 1.1],
  [0.16, 1],
  [0.48, 1.28],
  [0.22, 2.4],
  [0.38, 0.75],
  [0.3, 0.48],
  [0.26, 1.45],
  [0.44, 1.52],
];
const shapeOf = (mark: number): readonly [fill: number, aspect: number] =>
  SHAPES[mark] as readonly [fill: number, aspect: number];

/** Long thin shapes keep the shape of their needles. */
const NEEDLES: ReadonlySet<number> = new Set([
  MARK.flat,
  MARK.birch,
  MARK.streak,
]);

export interface Merging {
  readonly bag: Bag;
  /** Whether the bag is a crown, which has depth, and no skin over a wall. */
  readonly isTree: boolean;
  /** Whether what is painted lies on a surface. */
  readonly hasSurface: boolean;
  /** Whether it is for farthest away. */
  readonly isFar: boolean;
  /** How high the whole thing is, in meters. */
  readonly height: number;
}

const isFoliage = (bag: Bag): boolean =>
  bag === "canopy" || bag === "leaves" || bag === "far";
/** Leaves that cover a wall or a roof become one mass and not separate cobbles. */
const isSkin = ({ hasSurface, bag }: Merging): boolean =>
  hasSurface && isFoliage(bag);

/** Marks of one ramp that lie in one cell. */
interface Heap {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly row: number;
  readonly members: number[];
}

/** Where a heap lies among others. */
interface Lie {
  /** At the outline of its color. */
  readonly isRim: boolean;
  /** Beside another color. */
  readonly isEdge: boolean;
  /** 0 inside, or the dark half of a bough. 2 at the rim, or its light half. Those are never thinner than a pixel. */
  readonly layer: 0 | 2;
}

/** The twenty-six cells round one, and which of them share a side with it. */
const ROUND = Array.from({ length: 27 }, (_, k) => {
  const [x, y, z] = [k % 3, Math.trunc(k / 3) % 3, Math.trunc(k / 9)];
  const [dx, dy, dz] = [x - 1, y - 1, z - 1];
  const far = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
  return { dx, dy, dz, far };
}).filter(({ far }) => far > 0);

const fraction = (x: number): number => x - Math.floor(x);
const isOdd = (x: number): boolean => (x & 1) === 1;

/** The cells that marks are heaped in. Their rows and columns are staggered, so that no stripes show from any side. */
class Cells {
  readonly heaps = new Map<number, Heap>();
  readonly side: number;
  readonly #counts: Vec3;
  /** The one color of a cell, or -1 where several meet. */
  readonly #colors = new Map<number, number>();

  constructor(
    { count, numbers }: Strokes,
    low: Vec3,
    size: Vec3,
    side: number,
    offset: Vec3,
  ) {
    this.side = side;
    this.#counts = size.map((wide) =>
      clamp(Math.ceil((wide + side * 1.5) / side), 1, 256),
    ) as unknown as Vec3;
    const [nx, ny, nz] = this.#counts;
    const aside = (is: boolean): number => (is ? 0.5 * side : 0);
    const begins = (a: 0 | 1 | 2): number => offset[a] * side;
    const [ox, oy, oz] = [begins(0), begins(1), begins(2)];
    for (let i = 0; i < count; i++) {
      const s = i * PER_MARK;
      const rx = (numbers[s] as number) - low[0] + ox;
      const ry = (numbers[s + 1] as number) - low[1] + oy;
      const rz = (numbers[s + 2] as number) - low[2] + oz;
      const floor = clamp(Math.floor(ry / side), 0, ny - 1);
      const x = clamp(
        Math.floor((rx + aside(isOdd(floor)) + 0.37 * rz) / side) % nx,
        0,
        nx - 1,
      );
      const z = clamp(
        Math.floor((rz + aside(isOdd(x + floor))) / side),
        0,
        nz - 1,
      );
      const y = clamp(Math.floor((ry + aside(isOdd(x + z))) / side), 0, ny - 1);
      this.#put(x, y, z, Math.round(numbers[s + 13] as number) & 127, i);
    }
  }

  #cell(x: number, y: number, z: number): number {
    return (x * this.#counts[1] + y) * this.#counts[2] + z;
  }

  #put(x: number, y: number, z: number, row: number, i: number): void {
    const cell = this.#cell(x, y, z);
    const heap = this.heaps.get(cell * 128 + row);
    if (heap !== undefined) {
      heap.members.push(i);
      return;
    }
    this.heaps.set(cell * 128 + row, { x, y, z, row, members: [i] });
    this.#colors.set(cell, this.#colors.has(cell) ? -1 : row);
  }

  #isInside(x: number, y: number, z: number): boolean {
    const [nx, ny, nz] = this.#counts;
    return x >= 0 && x < nx && y >= 0 && y < ny && z >= 0 && z < nz;
  }

  /** How many of the six cells beside a heap, and of all twenty-six round it, hold its color, and whether it touches another. */
  around({ x, y, z, row }: Heap): {
    readonly beside: number;
    readonly round: number;
    readonly isEdge: boolean;
  } {
    let [beside, round] = [0, 0];
    let isEdge = this.#colors.get(this.#cell(x, y, z)) === -1;
    for (const { dx, dy, dz, far } of ROUND) {
      if (!this.#isInside(x + dx, y + dy, z + dz)) continue;
      const cell = this.#cell(x + dx, y + dy, z + dz);
      if (this.heaps.has(cell * 128 + row)) {
        round++;
        if (far === 1) beside++;
      } else if (far === 1 && this.#colors.has(cell)) isEdge = true;
    }
    return { beside, round, isEdge };
  }
}

/** Finds cells of such a size that about `wanted` heaps come out. */
function cellsFor(strokes: Strokes, wanted: number, isTree: boolean): Cells {
  const { count, numbers } = strokes;
  const box = new Box();
  for (let s = 0; s < count * PER_MARK; s += PER_MARK) {
    const [x, y, z] = [numbers[s], numbers[s + 1], numbers[s + 2]];
    box.hold(x as number, y as number, z as number);
  }
  const { low } = box;
  const size = box.size(0.2);
  // Every thing lays its cells from elsewhere, so that no two things beside each other line up.
  const seed = (numbers[18] || 0.37) * 9973 + low[0] * 13.7 + low[2] * 29.3;
  const offset: Vec3 = [
    fraction(Math.sin(seed * 1.13) * 43758.5453),
    fraction(Math.sin(seed * 2.71 + 1.7) * 43758.5453),
    fraction(Math.sin(seed * 4.19 + 3.1) * 43758.5453),
  ];
  const most = Math.max(...size) * 0.5;
  let side = Math.max(
    0.05,
    Math.cbrt((size[0] * size[1] * size[2]) / (wanted * 1.5)),
  );
  let cells = new Cells(strokes, low, size, side, offset);
  for (let round = 0; round < 4; round++) {
    const ratio = cells.heaps.size / Math.max(1, wanted);
    if (ratio >= 0.85 && ratio <= 1.18) break;
    side = clamp(side * ratio ** (isTree ? 0.38 : 0.48), 0.045, most);
    cells = new Cells(strokes, low, size, side, offset);
  }
  return cells;
}

/** What the marks of a heap add up to. */
interface Sums {
  /** The middle of their paint, their mean facing at no set length, and the way they were brushed. */
  readonly place: Vec3;
  readonly out: Vec3;
  readonly way: Vec3;
  /** Their mean value and openness, each weighed by what it paints, and their mean lift, sway, and turn to the eye. */
  readonly tone: number;
  readonly open: number;
  readonly flex: number;
  readonly face: number;
  readonly lift: number;
  /** Their mean half width and height, and the largest of either. */
  readonly wide: number;
  readonly high: number;
  readonly largest: number;
  /** What they paint, in square meters, as if none lay on another. */
  readonly painted: number;
  /** Whether most of them stand upright. */
  readonly isUpright: boolean;
  readonly box: Box;
}

/** The numbers of a mark that are summed by what it paints: place, facing, tone, openness. */
const PAINTED = [0, 1, 2, 4, 5, 6, 14, 15] as const;
/** Those summed as they are: the way it was brushed, sway, turn to the eye, lift. */
const PLAIN = [8, 9, 10, 11, 16, 17] as const;

const add = (sums: number[], k: number, v: number): void => {
  sums[k] = (sums[k] as number) + v;
};

function sumsOf(numbers: Float32Array, members: readonly number[]): Sums {
  const box = new Box();
  const paint = [0, 0, 0, 0, 0, 0, 0, 0];
  const each = [0, 0, 0, 0, 0, 0, 0, 0];
  let [painted, largest, upright] = [0, 0, 0];
  for (const member of members) {
    const s = member * PER_MARK;
    const of = (k: number): number => numbers[s + k] as number;
    const wide = Math.abs(of(3));
    const high = Math.abs(of(7));
    const mark = clamp(Math.round(of(12)), 0, 15);
    const area = Math.max(1e-5, 4 * wide * high * shapeOf(mark)[0]);
    largest = Math.max(largest, wide, high);
    box.hold(of(0) - wide, of(1) - high, of(2) - wide);
    box.hold(of(0) + wide, of(1) + high, of(2) + wide);
    painted += area;
    for (let k = 0; k < 8; k++) add(paint, k, of(PAINTED[k] as number) * area);
    const isUpright = of(8) ** 2 + of(9) ** 2 + of(10) ** 2 < 0.01;
    if (isUpright) upright++;
    for (let k = isUpright ? 3 : 0; k < 6; k++) {
      add(each, k, of(PLAIN[k] as number));
    }
    add(each, 6, wide);
    add(each, 7, high);
  }
  const mean = (k: number): number =>
    (each[k] as number) * (1 / members.length);
  const share = 1 / Math.max(1e-6, painted);
  const by = (k: number): number => (paint[k] as number) * share;
  return {
    place: [by(0), by(1), by(2)],
    out: [paint[3], paint[4], paint[5]] as unknown as Vec3,
    way: [each[0], each[1], each[2]] as unknown as Vec3,
    tone: by(6),
    open: by(7),
    flex: mean(3),
    face: mean(4),
    lift: mean(5),
    wide: mean(6),
    high: mean(7),
    largest,
    painted,
    isUpright: upright > members.length * 0.5,
    box,
  };
}

/** Everything that decides how the marks of one bag become fewer. */
class Merger {
  readonly #numbers: Float32Array;
  readonly #how: Merging;
  readonly #side: number;
  /** Whether its marks are leaves, and whether those cover a surface. */
  readonly #isFoliage: boolean;
  readonly #isSkin: boolean;
  /** Finished marks, one after another. Their last number is their layer, where a painted mark has its twig. */
  readonly merged: number[] = [];

  constructor(numbers: Float32Array, how: Merging, side: number) {
    this.#numbers = numbers;
    this.#how = how;
    this.#side = side;
    this.#isFoliage = isFoliage(how.bag);
    this.#isSkin = isSkin(how);
  }

  /** The most a heap may grow, so that it stays inside its outline. */
  #mostRadius(
    { wide, high, largest, box }: Sums,
    { isRim, isEdge }: Lie,
  ): number {
    const { isTree, isFar, bag, height } = this.#how;
    const side = this.#side;
    const span = Math.max(largest, 0.5 * Math.max(...box.size(0)));
    const inside = (): number => {
      if (bag === "bloom") return Math.min(largest * 1.15, span * 0.58);
      if (isEdge) return Math.min(span * 0.76, side * 0.64);
      if (isRim) return Math.min(span * 0.82, side * 0.7);
      if (!this.#isSkin) return Math.min(span * 1.14, side * 0.94);
      return isFar
        ? Math.min(span * 1.24, side * 1.02)
        : Math.min(span * 1.2, side * 0.98);
    };
    if (isTree) {
      const usual = clamp(height * 0.022, 0.16, 0.42);
      const own = Math.max(wide, high, 0.62 * largest) * (isFar ? 2.1 : 1.85);
      return Math.min(
        isFar ? usual * 1.35 : usual,
        inside(),
        Math.max(0.07, own),
      );
    }
    const own = Math.max(wide, high) * (isFar ? 2.5 : 2.15);
    return Math.min(
      isFar ? 0.36 : 0.24,
      inside(),
      this.#isSkin ? Math.max(0.08, own) : 1e9,
    );
  }

  /** How much of the paint of a heap still shows where marks lie on each other. */
  #boost({ isRim, isEdge }: Lie): number {
    if (this.#how.bag === "bloom") return 0.62;
    if (this.#isSkin && !isRim) return this.#how.isFar ? 1.4 : 1.36;
    return isRim || isEdge ? 0.86 : 1.04;
  }

  /** How wide a heap is against its height. */
  #aspect({ wide, high }: Sums, across: Vec3, mark: number): number {
    const raw = Math.sqrt(across[0] * across[2]) / Math.max(0.04, across[1]);
    if (this.#how.isTree && NEEDLES.has(mark)) {
      return clamp(wide / Math.max(0.01, high), 0.55, 2.2);
    }
    return this.#isFoliage
      ? clamp(Math.sqrt(raw) / Math.sqrt(shapeOf(mark)[1]), 0.86, 1.12)
      : clamp(Math.sqrt(raw), 0.72, 1.45);
  }

  /** Half the width and height of the one mark that covers what its heap did. */
  #sizeOf(sums: Sums, lie: Lie, mark: number): readonly [number, number] {
    const { wide, high, painted, box } = sums;
    const [sx, sy, sz] = box.size(0);
    const across: Vec3 = [
      Math.max(wide * 2, sx),
      Math.max(high * 2, sy),
      Math.max(wide * 2, sz),
    ];
    const [x, y, z] = across;
    const outline = Math.max(
      wide * high * 3.14,
      0.36 * (x * y + z * y + x * z),
    );
    const overlap = this.#isSkin && !lie.isRim ? 0.84 : 1;
    const layers =
      (painted * this.#boost(lie)) / Math.max(1e-4, outline * overlap);
    const area = (outline * (1 - Math.exp(-layers))) / shapeOf(mark)[0];
    const radius = 0.5 * Math.sqrt(Math.max(1e-5, area));
    const long = Math.sqrt(this.#aspect(sums, across, mark));
    const most = this.#mostRadius(sums, lie);
    // The least counts even where the most is less.
    const within = (half: number): number =>
      half < 0.025 ? 0.025 : Math.min(half, most);
    return [within(radius * long), within(radius / long)];
  }

  /** The way it is brushed: leaves any way, everything else as its heap was. */
  #wayOf({ way, isUpright }: Sums, seed: number): Vec3 {
    if (this.#isFoliage) {
      const angle = seed * 6.2831853;
      const tilt = (((seed * 17.31) % 1) - 0.5) * 0.78;
      const l = Math.hypot(Math.cos(angle), tilt, Math.sin(angle)) || 1;
      return [Math.cos(angle) / l, tilt / l, Math.sin(angle) / l];
    }
    const l = length(way);
    return !isUpright && l > 0.01
      ? [way[0] / l, way[1] / l, way[2] / l]
      : [0, 0, 0];
  }

  /** How far it turns to the eye, and how far it is lifted toward it. */
  #standing({ face, lift }: Sums, lie: Lie): readonly [number, number] {
    const { isFar, isTree, bag } = this.#how;
    if (this.#isSkin) {
      const least = lie.isRim || lie.isEdge ? 0.24 : 0.4;
      return isFar
        ? [Math.max(least, face), Math.max(0.036, lift)]
        : [face, Math.max(0.018, lift)];
    }
    if (bag === "bloom") return [Math.max(0.45, face), Math.max(0.03, lift)];
    if (!isTree) return [face, lift];
    return [
      Math.max(isFar ? 0.64 : 0.56, face),
      Math.max(0, lift) + (lie.layer === 2 ? 0.03 : 0),
    ];
  }

  /** How far a skin is moved off its surface, in meters, so that it does not sink in where a wall bends. */
  get #lift(): number {
    return this.#how.isFar ? 0.022 : 0.01;
  }

  /** The brush of the first mark, or inside a skin one that joins with its neighbors. */
  #shape(own: number, { isRim, isEdge }: Lie): number {
    if (!this.#isSkin || isRim || isEdge) return own;
    return this.#how.isFar ? MARK.lobed : MARK.clump;
  }

  /** How strongly it is drawn to the first mark of its heap, so that crowns keep the scatter they were painted with. */
  #pull({ isRim, isEdge }: Lie): number {
    if (this.#how.isTree) return isRim ? 0.45 : 0.58;
    return isRim || isEdge ? 0.16 : 0.22;
  }

  /** Puts one mark in the place of a heap. */
  add(members: readonly number[], row: number, lie: Lie): void {
    const numbers = this.#numbers;
    const { hasSurface, bag } = this.#how;
    const from = (members[0] as number) * PER_MARK;
    const first = numbers.subarray(from, from + PER_MARK);
    if (members.length === 1 || (bag === "solids" && hasSurface)) {
      this.merged.push(...first.subarray(0, 19), lie.layer);
      return;
    }
    const sums = sumsOf(numbers, members);
    const seed = first[18] as number;
    const mark = this.#shape(
      clamp(Math.round(first[12] as number), 0, 15),
      lie,
    );
    const [wide, high] = this.#sizeOf(sums, lie, mark);
    const l = length(sums.out) || 1;
    const push = this.#isSkin ? this.#lift : 0;
    const pull = this.#pull(lie);
    const out = sums.out.map((v) => v / l) as unknown as Vec3;
    const place = sums.place.map(
      (v, a) => lerp(v, first[a] as number, pull) + (out[a] as number) * push,
    );
    const [face, lift] = this.#standing(sums, lie);
    this.merged.push(...place, wide, ...out, high, ...this.#wayOf(sums, seed));
    this.merged.push(sums.flex, mark, row, clamp(sums.tone, -1.2, 1.2));
    this.merged.push(clamp(sums.open), face, lift, seed, lie.layer);
  }
}

/** How many marks come out of a heap, on the whole. */
function outOf({ isTree, isFar }: Merging): number {
  if (isTree) return isFar ? 1.55 : 1.35;
  return isFar ? 1.25 : 1.15;
}

/** Whether a heap with so many like neighbors lies at the outline. */
function isAtRim(how: Merging, beside: number, round: number): boolean {
  if (!how.isTree && isSkin(how)) return round < 5;
  return beside < 6 && round < (how.isTree ? 15 : 13);
}

/** Merges marks until about `target` are left. */
export function merged(
  strokes: Strokes,
  target: number,
  how: Merging,
): Strokes {
  const { count, numbers } = strokes;
  if (count <= target) return strokes;
  const { isTree } = how;
  const cells = cellsFor(strokes, Math.max(16, target / outOf(how)), isTree);
  const merger = new Merger(numbers, how, cells.side);
  const value = (i: number): number =>
    (numbers[i * PER_MARK + 14] as number) +
    0.25 * (numbers[i * PER_MARK + 5] as number);
  for (const heap of cells.heaps.values()) {
    const { members, row } = heap;
    const { beside, round, isEdge } = cells.around(heap);
    const isRim = isAtRim(how, beside, round);
    if (members.length >= 10 && isTree && !isRim) {
      // A bough keeps its dark and its light side.
      const sorted = members.toSorted((a, b) => value(a) - value(b));
      const half = members.length >> 1;
      const inside = { isRim: false, isEdge: false } as const;
      merger.add(sorted.slice(0, half), row, { ...inside, layer: 0 });
      merger.add(sorted.slice(half), row, { ...inside, layer: 2 });
      continue;
    }
    merger.add(members, row, { isRim, isEdge, layer: isRim ? 2 : 0 });
  }
  const out = Float32Array.from(merger.merged);
  return { count: out.length / PER_MARK, numbers: out };
}
