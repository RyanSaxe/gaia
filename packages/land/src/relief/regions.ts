// Which region a place belongs to, and which palettes show there. Borders wander, so
// none is a line.

import { clamp, lerp, noise, smooth, totalOf } from "@gaia/numbers";
import {
  type Cells,
  type LandRasters,
  type Notes,
  type Plan,
  Sheet,
  distances,
  softly,
  wonBy,
} from "@gaia/plan";

/** How much of each palette every cell has. A border among the hills has to be a hundred meters wide and wander, or whole hillsides would change color at a seam that one sees from every height. Farther out a palette that is only a narrow strip melts into its neighbors. */
interface PaletteShare {
  readonly name: string;
  readonly wide: Float64Array;
  readonly broad: Float64Array;
}
export interface PaletteRasters {
  readonly shares: readonly PaletteShare[];
  /** Meters from each cell to the nearest house. */
  readonly toHouses: Float64Array;
}

function toHousesOf(
  { n, step, min }: Cells,
  pads: Plan["ground"]["pads"],
): Float64Array {
  const built = new Uint8Array(n * n);
  const middle = (i: number): number => min + (i + 0.5) * step;
  for (const { x, z, radius } of pads) {
    const far = radius + step;
    const first = (v: number): number =>
      Math.max(0, Math.floor((v - far - min) / step));
    const last = (v: number): number =>
      Math.min(n - 1, Math.floor((v + far - min) / step));
    for (let j = first(z); j <= last(z); j++) {
      for (let i = first(x); i <= last(x); i++) {
        if (Math.hypot(middle(i) - x, middle(j) - z) < far) {
          built[j * n + i] = 1;
        }
      }
    }
  }
  return distances(n, step, (q) => built[q] === 1);
}

export function paletteRastersOf(
  cells: Cells,
  region: Int16Array,
  palettes: readonly string[],
  pads: Plan["ground"]["pads"],
): PaletteRasters {
  return {
    shares: [...new Set(palettes)].map((name) => {
      const is = (q: number): boolean => palettes[region[q] as number] === name;
      return {
        name,
        wide: softly(cells, is, 38),
        broad: softly(cells, is, 120),
      };
    }),
    toHouses: toHousesOf(cells, pads),
  };
}

/** The two regions that a place has most of, and how much of the second, 0 to 0.5. */
export interface Between {
  readonly a: number;
  readonly b: number;
  readonly share: number;
}

/** The two palettes that show most, and how much of the second. */
export interface PaletteMix {
  readonly a: string;
  readonly b: string;
  readonly weight: number;
}

/** All palettes of the land by name, with how much of each a place shows. Together they are 1. */
export type PaletteShares = readonly (readonly [name: string, share: number])[];

interface Regions {
  /** Past the land's edge it is the nearest region. */
  at(x: number, z: number): Between;
  /** Among the houses a palette ends with its region, and out in the open it gives way slowly. */
  palettes(x: number, z: number): PaletteMix;
  shares(x: number, z: number): PaletteShares;
}

/** Regions and how much of each a place has. */
interface Shares {
  readonly ids: readonly number[];
  readonly shares: readonly number[];
}

export function regionsOf(
  cells: Cells,
  { region }: Pick<LandRasters, "region">,
  { shares: rasters, toHouses }: PaletteRasters,
  palettes: readonly string[],
  o: number,
  notes: Notes,
): Regions {
  const { n, step, min } = cells;
  const sheet = new Sheet(cells, notes);
  const start = wonBy(cells);
  const inside = (i: number): number => clamp(i + start.won, 0, n - 1);
  const near = (i: number, j: number): number =>
    region[inside(j) * n + inside(i)] as number;
  const isLone = (i: number, j: number, here: number): boolean => {
    for (let q = -1; q <= 2; q++) {
      for (let p = -1; p <= 2; p++) {
        if (near(i + p, j + q) !== here) return false;
      }
    }
    return true;
  };
  const sharesAt = (x: number, z: number): Shares => {
    const wx =
      x +
      9 * (noise(x / 17 + o, z / 17) - 0.5) +
      3 * (noise(x / 4.3, z / 4.3 + o) - 0.5);
    const wz =
      z +
      9 * (noise(x / 17, z / 17 + o + 40) - 0.5) +
      3 * (noise(x / 4.3 + o + 9, z / 4.3) - 0.5);
    notes.at(wx, wz);
    const u = (wx - start.min) / step - 0.5;
    const v = (wz - start.min) / step - 0.5;
    const i = Math.floor(u);
    const j = Math.floor(v);
    // Deep inside a region every cell about is its own.
    const here = near(i, j);
    if (isLone(i, j, here)) return { ids: [here], shares: [1] };
    const ids: number[] = [];
    const shares: number[] = [];
    for (let q = -1; q <= 2; q++) {
      for (let p = -1; p <= 2; p++) {
        const id = near(i + p, j + q);
        const share = Math.max(0, 2.1 - Math.hypot(i + p - u, j + q - v));
        const at = ids.indexOf(id);
        if (at < 0) {
          ids.push(id);
          shares.push(share);
        } else {
          shares[at] = (shares[at] as number) + share;
        }
      }
    }
    return { ids, shares };
  };
  /** How much of each palette a place has by the regions right about it. */
  const byRegion = (x: number, z: number): ((name: string) => number) => {
    const { ids, shares } = sharesAt(x, z);
    const all = totalOf(shares);
    return (name) => {
      let share = 0;
      for (const [k, id] of ids.entries()) {
        if (palettes[id] === name) share += (shares[k] as number) / all;
      }
      return share;
    };
  };
  const paletteSharesAt = (x: number, z: number): PaletteShares => {
    const nearby = byRegion(x, z);
    const beyond = Math.hypot(x - clamp(x, min, -min), z - clamp(z, min, -min));
    sheet.aim(x, z);
    const away = sheet.read(toHouses) + beyond;
    const open = smooth(25, 85, away);
    if (open === 0) {
      return rasters
        .map(({ name }): readonly [string, number] => [name, nearby(name)])
        .filter(([, share]) => share > 0);
    }
    const out = smooth(60, 220, away);
    const sway = 90 + Math.min(150, beyond);
    const bend = (k: number): number =>
      sway * (noise(x / 130 + o, z / 130 + k) - 0.5) +
      26 * (noise(x / 31 + k, z / 31 + o) - 0.5);
    sheet.aim(x + bend(0), z + bend(40));
    // Mere traces of a palette are left out.
    const seen = rasters.map(({ name, wide, broad }) =>
      Math.max(
        0,
        open * lerp(sheet.read(wide), sheet.read(broad), out) +
          (1 - open) * nearby(name) -
          0.02,
      ),
    );
    const all = totalOf(seen);
    return rasters
      .map(({ name }, k): readonly [string, number] => [
        name,
        (seen[k] as number) / all,
      ])
      .filter(([, share]) => share > 0);
  };
  return {
    shares: paletteSharesAt,
    at: (x, z): Between => {
      const { ids, shares } = sharesAt(x, z);
      const of = (k: number): number => shares[k] as number;
      let a = 0;
      let b = -1;
      for (let k = 1; k < ids.length; k++) {
        if (of(k) > of(a)) {
          b = a;
          a = k;
        } else if (b < 0 || of(k) > of(b)) b = k;
      }
      const first = ids[a] as number;
      return b < 0
        ? { a: first, b: first, share: 0 }
        : { a: first, b: ids[b] as number, share: of(b) / (of(a) + of(b)) };
    },
    palettes: (x, z): PaletteMix => {
      const [first, second] = paletteSharesAt(x, z)
        .filter(([, share]) => share > 0)
        .toSorted((p, q) => q[1] - p[1]);
      if (first === undefined) throw new Error(`No palette at ${x}, ${z}`);
      if (second === undefined) return { a: first[0], b: first[0], weight: 0 };
      return {
        a: first[0],
        b: second[0],
        weight: second[1] / (first[1] + second[1]),
      };
    },
  };
}
