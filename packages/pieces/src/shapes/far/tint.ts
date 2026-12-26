// Slim things seen from afar. What is far thinner than a pixel and lies close on
// something larger becomes a tint of that, as the eye would mix the two.

import { clamp } from "@gaia/numbers";
import { listIn } from "../../lists.ts";
import { crossOf } from "../triangle.ts";
import type { Body, Ramp } from "./body.ts";

/** Paint that lies over a corner: how much surface, in which ramp, at what height on it. */
export type Over = readonly [area: number, row: number, tone: number];

/** Values in shade and in light. */
const LIT = [0.35, 0.6] as const;
type Color = readonly [r: number, g: number, b: number];

const colorAt = ({ colors }: Ramp, tone: number): Color => {
  const q = clamp(tone) * 5;
  const i = Math.min(4, Math.floor(q));
  const [a, b] = [colors[i] as Color, colors[i + 1] as Color];
  const mixed = (k: 0 | 1 | 2): number => a[k] + (b[k] - a[k]) * (q - i);
  return [mixed(0), mixed(1), mixed(2)];
};

/** The tone on a ramp that comes nearest to what the eye sees when so much other paint lies on `area` of it. */
export function tintedTone(
  ramps: readonly (Ramp | undefined)[],
  row: number,
  tone: number,
  area: number,
  over: readonly Over[],
): number {
  const ramp = ramps[row];
  if (ramp === undefined) return tone;
  const known = over.flatMap(([size, other, own]) => {
    const color = ramps[other];
    return color === undefined ? [] : [{ size, color, own }];
  });
  const covered = known.reduce((sum, { size }) => sum + size, 0);
  // However much lies on it, it stays more than a third itself.
  const share = Math.min(covered, area * 0.6) / (covered || 1);
  const want = LIT.map((light) => {
    const sum = colorAt(ramp, light + tone).map((v) => v * area);
    for (const { size, color, own } of known) {
      const [on, under] = [
        colorAt(color, light + own),
        colorAt(ramp, light + tone),
      ];
      for (const k of [0, 1, 2] as const) {
        sum[k] = (sum[k] as number) + size * share * (on[k] - under[k]);
      }
    }
    return sum;
  });
  const offAt = (moved: number): number => {
    let off = 0;
    for (const [i, light] of LIT.entries()) {
      const color = colorAt(ramp, light + tone + moved);
      for (const k of [0, 1, 2] as const) {
        off += (color[k] - ((want[i] as number[])[k] as number) / area) ** 2;
      }
    }
    return off;
  };
  let [best, least] = [tone, 1e99];
  const far = ramp.glows ? 0.2 : 0.4;
  for (let moved = -far; moved <= far; moved += 0.02) {
    const off = offAt(moved);
    if (off >= least - 1e-6) continue;
    least = off;
    best = tone + moved;
  }
  return best;
}

/** What lies under a place: a triangle, the shares of its corners there, the way it faces, and its area. */
interface Under {
  readonly triangle: number;
  readonly shares: readonly [number, number, number];
  readonly n: readonly [number, number, number];
  readonly area: number;
}

/** Finds the triangles near a place. */
class Ground {
  readonly #body: Body;
  readonly #side: number;
  readonly #cells = new Map<number, number[]>();

  constructor(body: Body) {
    this.#body = body;
    this.#side = Math.max(0.3, body.how.size * 2);
  }

  static #key(x: number, y: number, z: number): number {
    return (x + 512) * 1_048_576 + (y + 512) * 1024 + (z + 512);
  }

  /** Files a triangle in every cell that its box touches. */
  add(t: number): void {
    const { places } = this.#body;
    const three = this.#body.three(t);
    const ends = [0, 1, 2].map((a) => {
      const at = three.map((p) => places[p * 3 + a] as number);
      const cell = (v: number): number => Math.floor(v / this.#side);
      return [cell(Math.min(...at)), cell(Math.max(...at))] as const;
    });
    const [ex, ey, ez] = ends as [
      readonly [number, number],
      readonly [number, number],
      readonly [number, number],
    ];
    for (let x = ex[0]; x <= ex[1]; x++) {
      for (let y = ey[0]; y <= ey[1]; y++) {
        for (let z = ez[0]; z <= ez[1]; z++) {
          const key = Ground.#key(x, y, z);
          listIn(this.#cells, key).push(t);
        }
      }
    }
  }

  /** The triangles in the cell of a place and those round it, each once. */
  #about(place: readonly number[]): ReadonlySet<number> {
    const [x, y, z] = place.map((v) => Math.floor(v / this.#side)) as [
      number,
      number,
      number,
    ];
    const about = new Set<number>();
    for (let k = 0; k < 27; k++) {
      const [i, j] = [Math.trunc(k / 9), Math.trunc(k / 3) % 3];
      const key = Ground.#key(x + i - 1, y + j - 1, z + (k % 3) - 1);
      for (const t of this.#cells.get(key) ?? []) about.add(t);
    }
    return about;
  }

  /** The nearest triangle that has a place right above or below its own surface. */
  under(place: readonly [number, number, number]): Under | undefined {
    let near = this.#body.how.size * 1.3;
    let best: Under | undefined;
    for (const t of this.#about(place)) {
      const found = this.#over(t, place, near);
      if (found === undefined) continue;
      near = found.off;
      best = found;
    }
    return best;
  }

  #over(
    t: number,
    [x, y, z]: readonly [number, number, number],
    near: number,
  ): (Under & { readonly off: number }) | undefined {
    const V = this.#body.places;
    const at = (i: number): number => V[i] as number;
    const n = [0, 0, 0];
    const [a, b, c] = this.#body.three(t);
    const l = crossOf(V, a, b, c, n) || 1;
    const [nx, ny, nz] = n as [number, number, number];
    const d =
      ((x - at(a * 3)) * nx +
        (y - at(a * 3 + 1)) * ny +
        (z - at(a * 3 + 2)) * nz) /
      l;
    if (Math.abs(d) >= near) return undefined;
    const px = x - (d * nx) / l;
    const py = y - (d * ny) / l;
    const pz = z - (d * nz) / l;
    /** The share of the corner across from the side between two others. */
    const share = (p: number, q: number): number => {
      const [u, v] = [p * 3, q * 3];
      const [ux, uy, uz] = [at(u) - px, at(u + 1) - py, at(u + 2) - pz];
      const [vx, vy, vz] = [at(v) - px, at(v + 1) - py, at(v + 2) - pz];
      const sum =
        (uy * vz - uz * vy) * nx +
        (uz * vx - ux * vz) * ny +
        (ux * vy - uy * vx) * nz;
      return sum / l / l;
    };
    const [first, second] = [share(b, c), share(c, a)];
    const third = 1 - first - second;
    if (Math.min(first, second, third) < -0.05) return undefined;
    return {
      triangle: t,
      shares: [first, second, third],
      n: [nx / l, ny / l, nz / l],
      area: l / 2,
      off: Math.abs(d),
    };
  }
}

/** Files what is broad enough to lie on, and gives the triangles of each slim piece. */
function sorted(body: Body, ground: Ground): readonly (readonly number[])[] {
  const slim = new Map<number, number[]>();
  for (let t = 0; t < body.count; t++) {
    if (!body.stays(t)) continue;
    const piece = body.pieceAt(body.point(t, 0));
    const isBroad = body.widthOf(piece) >= body.how.size * 0.45;
    if (isBroad && !body.isSmall(piece)) {
      ground.add(t);
      continue;
    }
    listIn(slim, piece).push(t);
  }
  return [...slim.values()];
}

/** What lies under each triangle of a slim piece, or nothing where some of it lies on nothing, or on something so large that the tint would spread far beyond the place. */
function underAll(
  body: Body,
  ground: Ground,
  list: readonly number[],
): readonly Under[] | undefined {
  const { how, places } = body;
  const all: Under[] = [];
  for (const t of list) {
    const points = body.three(t);
    const middle = (a: number): number => {
      const [p, q, r] = points.map((v) => places[v * 3 + a] as number);
      return ((p as number) + (q as number) + (r as number)) / 3;
    };
    const under = ground.under([middle(0), middle(1), middle(2)]);
    if (under === undefined || under.area > 144 * how.size * how.size) {
      return undefined;
    }
    all.push(under);
  }
  return all;
}

type Tint = readonly [corner: number, over: Over];

/** The paint that one slim triangle leaves on the corners of what is under it. Seen on its edge it leaves none. */
function tintFrom(
  body: Body,
  t: number,
  { triangle, shares, n }: Under,
): Tint[] {
  const own = [0, 0, 0];
  const l = body.cross(t, own);
  const [x, y, z] = own as [number, number, number];
  if (Math.abs(x * n[0] + y * n[1] + z * n[2]) < 0.6 * l) return [];
  let tone = 0;
  for (let k = 0; k < 3; k++) {
    tone += (body.corners.tone[body.corner(t, k)] as number) / 3;
  }
  return shares.map((share, k): Tint => {
    const area = (Math.max(0, share) * l) / 2;
    return [body.corner(triangle, k), [area, body.rowOf(t), tone]];
  });
}

/** Turns slim pieces into paint on what they lie on, by the corners there. */
export function tintsOf(body: Body): readonly Tint[] {
  const ground = new Ground(body);
  return sorted(body, ground).flatMap((list) => {
    const on = underAll(body, ground, list);
    if (on === undefined) return [];
    for (const t of list) body.lose(t);
    return list.flatMap((t, i) => tintFrom(body, t, on[i] as Under));
  });
}
