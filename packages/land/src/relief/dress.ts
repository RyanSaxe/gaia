// What the brush lays on rock: dry strokes along its beds, moss that has run down,
// blades on every ledge, creepers where turf hangs, and what grows where rock and
// turf meet.

import {
  type Look,
  MARK,
  R,
  blades,
  WORN,
  layOn,
  normalized,
  spread,
} from "@gaia/forms";
import {
  type Vec3,
  add,
  along,
  dot,
  lerp,
  noise,
  oneOf,
  scale,
  smooth,
} from "@gaia/numbers";
import { type Standing, bramble } from "./bushes.ts";
import type { Land } from "./land.ts";
import type { Point, Rock } from "./rock.ts";
import { type Draw, SUNWARD, boulder } from "./stones.ts";

const LEAVES = 44;
/** A patch of creeper that reaches a meter from its middle. */
const CREEPER: Look = {
  key: "relief/creeper",
  count: LEAVES,
  variants: 16,
  bag: "leaves",
  paintIt: (marks, draw, ao): void => {
    for (const [x, z] of spread(LEAVES, draw)) {
      const lump = noise(x * 2.6 + 9, z * 2.6 + 4);
      const w = lerp(0.8, 1.3, draw());
      const thin = Math.hypot(x, z) > 0.75 ? 0.75 : 1;
      marks.add({
        p: [x, 0.05 + 0.12 * lump, z],
        n: normalized([0.5 * (draw() - 0.5), 1, 0.5 * (draw() - 0.5)]),
        dir: [0.7 * (draw() - 0.5), 0.1, 1],
        w: w * 1.35 * thin,
        h: w * thin,
        mark: oneOf([MARK.birch, MARK.leaves, MARK.ragged], draw),
        row: draw() < 0.6 ? R.leaf : R.moss,
        tone: 0.01 + 0.26 * (lump - 0.5) + 0.06 * (draw() - 0.5),
        ao: ao * (0.7 + 0.3 * lump),
        face: 0.35,
        seed: draw(),
        flex: 0.004,
      });
    }
  },
};

/** The three numbers of point `k`. */
export const threeOf = (of: ArrayLike<number>, k: number): Vec3 => [
  of[k * 3] as number,
  of[k * 3 + 1] as number,
  of[k * 3 + 2] as number,
];

/** Keeps touches from crowding: each place has room for one within `far` meters. */
function room(far: number): (p: Vec3) => boolean {
  const taken = new Set<number>();
  return (p) => {
    const [a, b, c] = p.map((v) => Math.floor(v / far) + 2 ** 15) as [
      number,
      number,
      number,
    ];
    const key = (a * 2 ** 16 + b) * 2 ** 16 + c;
    if (taken.has(key)) return false;
    taken.add(key);
    return true;
  };
}

/** One triangle of the rock while it is painted. */
interface Patch {
  /** Its first corner, by which all of it is judged. */
  readonly k: number;
  readonly e: Point;
  readonly area: number;
  /** The way the stone itself lies, whichever way its light leans. */
  readonly flat: Vec3;
  /** The way its bed runs. */
  readonly bed: Vec3;
  /** A chance place on it, and the way it is lit there. */
  readonly spot: () => { readonly p: Vec3; readonly n: Vec3 };
  /** So many for each square meter, and the rest of one by chance. */
  readonly many: (per: number) => number;
}

/** Paints the rock of one surface. */
class Dressing {
  readonly #site: Standing;
  readonly #draw: Draw;
  readonly #rock: Rock;
  readonly #rand: {
    readonly next: Draw;
    readonly range: (a: number, b: number) => number;
  };

  constructor(site: Standing, draw: Draw, rock: Rock) {
    this.#site = site;
    this.#draw = draw;
    this.#rock = rock;
    this.#rand = { next: draw, range: (a, b): number => lerp(a, b, draw()) };
  }

  #patch(t: number): Patch {
    const { index, positions, normals, points } = this.#rock;
    const draw = this.#draw;
    const corners = [index[t], index[t + 1], index[t + 2]] as [
      number,
      number,
      number,
    ];
    const [k] = corners;
    const [a, b, c] = corners.map((v) => threeOf(positions, v)) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    const [na, nb, nc] = corners.map((v) => threeOf(normals, v)) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const out: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const area = Math.hypot(...out) / 2;
    const e = points[k] as Point;
    return {
      k,
      e,
      area,
      flat: normalized(out),
      bed: [e.oz, 0.06, -e.ox],
      many: (per): number => {
        const m = area * per;
        const whole = Math.trunc(m);
        return whole + (draw() < m - whole ? 1 : 0);
      },
      spot: (): { readonly p: Vec3; readonly n: Vec3 } => {
        let u = draw();
        let v = draw();
        if (u + v > 1) {
          u = 1 - u;
          v = 1 - v;
        }
        const q = 1 - u - v;
        const mixed = (x: Vec3, y: Vec3, z: Vec3): Vec3 =>
          along(along(scale(x, q), y, u), z, v);
        return { p: mixed(a, b, c), n: normalized(mixed(na, nb, nc)) };
      },
    };
  }

  /** Light wears along the edges that stand out, in a thin line that breaks and starts again. Edges that lie end to end share one touch. */
  wearEdges(): void {
    const { positions, normals, points, edges, turf, tone } = this.#rock;
    const { fine, canvas } = this.#site;
    const draw = this.#draw;
    const [far, broad] = fine === 0 ? [0.8, 0.34] : [1.5, 0.5];
    const hasRoom = room(far);
    const reach = (k: number): number => {
      const { ox, oz } = points[k] as Point;
      const [x, , z] = threeOf(positions, k);
      return x * ox + z * oz;
    };
    const isOuter = (a: number, c: number): boolean =>
      (points[a] as Point).stand > 0.5 && reach(a) > reach(c);
    for (const [a, b, c, d] of edges) {
      const [k, l] = isOuter(a, c) ? [a, b] : [c, d];
      const p = threeOf(positions, k);
      const q = threeOf(positions, l);
      const way: Vec3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const n = threeOf(normals, k);
      const isPlain =
        Math.hypot(...way) < 0.12 ||
        (points[k] as Point).stand < 0.5 ||
        (turf[k] as number) > 0.4;
      if (isPlain) continue;
      const isLit = draw() < 0.35 + 0.6 * smooth(-0.1, 0.6, dot(n, SUNWARD));
      if (!isLit || !hasRoom(p)) continue;
      const wide = Math.min(0.75, 0.3 + 0.5 * draw());
      const size = broad * (0.7 + 0.6 * draw());
      layOn(
        canvas,
        WORN,
        {
          p: [
            (p[0] + q[0]) / 2 + n[0] * 0.02,
            (p[1] + q[1]) / 2 + n[1] * 0.02,
            (p[2] + q[2]) / 2 + n[2] * 0.02,
          ],
          n,
          wide,
          size,
          ao: 1,
          tone: (tone[k] as number) + 0.035,
          full: 0.45,
          row: R.stone,
        },
        { rand: this.#rand, way, stray: 0.05 },
      );
    }
  }

  paint(): void {
    const { index, points, turf } = this.#rock;
    for (let t = 0; t < index.length; t += 3) {
      const k = index[t] as number;
      const { stand, riser } = points[k] as Point;
      if (stand < 0.25 || riser > 0) continue;
      const patch = this.#patch(t);
      if ((turf[k] as number) < 0.5) this.#strokes(patch);
      if ((turf[k] as number) > 0.35) this.#ledgeBlades(patch);
      this.#creepers(patch);
    }
  }

  /** Quiet, cohesive gouache brushwork: calm unbroken rock faces with draped moss caps on shelves and zero splinter dashes. */
  #strokes(patch: Patch): void {
    this.#planes(patch);
    this.#moss(patch);
  }

  /** Broad value-close gouache limestone strata strokes laid cleanly along horizontal beds. */
  #planes({ k, bed, spot, many }: Patch): void {
    const { fine, canvas } = this.#site;
    const { tone, ao } = this.#rock;
    const draw = this.#draw;
    for (let q = many([0.28, 0.16, 0.06][fine] as number); q > 0; q--) {
      const { p, n } = spot();
      const s = 0.28 + 0.36 * draw();
      const isLitShelf = n[1] > 0.45 && draw() < 0.55;
      canvas.paint.bags.stains.add({
        p,
        n,
        dir: bed,
        w: s * 1.45,
        h: s * (0.22 + 0.16 * draw()),
        mark: oneOf([MARK.dab, MARK.blot3], draw),
        row: isLitShelf ? R.bone : R.stone,
        tone:
          (tone[k] as number) + (isLitShelf ? 0.035 : 0.025 * (draw() - 0.5)),
        ao: ao[k] as number,
        face: 0,
        lift: 0.008,
        seed: draw(),
      });
    }
  }

  /** Cohesive draped moss cushions strictly on true sky-facing horizontal stone shelf tops (n.y >= 0.56) and upper crest lips — zero mid-face blotches. */
  #moss({ k, e, spot, many }: Patch): void {
    const { fine, canvas } = this.#site;
    const { tone, ao, moss } = this.#rock;
    const draw = this.#draw;
    const mossy = moss[k] as number;
    if (mossy <= 0.45) return;
    const per = ([2.4, 1.2, 0.35][fine] as number) * mossy;
    for (let q = many(per); q > 0; q--) {
      const { p, n } = spot();
      const isShelf = n[1] >= 0.56;
      const isCrest = e.down <= 0.85 && n[1] >= 0.32;
      if (!isShelf && !isCrest) continue;
      const s = 0.28 + 0.32 * draw();
      canvas.paint.bags.stains.add({
        p,
        n,
        dir: [e.oz, 0.05, -e.ox],
        w: s * 1.15,
        h: s * 0.72,
        mark: oneOf([MARK.clump, MARK.blot], draw),
        row: R.moss,
        tone: (tone[k] as number) - 0.015 + 0.04 * (draw() - 0.48),
        ao: ao[k] as number,
        face: 0,
        lift: 0.012,
        seed: draw(),
      });
    }
  }

  /** Blades stand where it lies level. */
  #ledgeBlades({ k, spot, many }: Patch): void {
    const { fine, canvas } = this.#site;
    const draw = this.#draw;
    const per =
      ([1.5, 0.7, 0.2][fine] as number) *
      Math.min(1, this.#rock.turf[k] as number);
    for (let q = many(per); q > 0; q--) {
      const { p, n } = spot();
      if (n[1] <= 0.55) continue;
      blades(canvas, draw, p, {
        sprigs: 3 + draw(),
        wide: 0.2 * (1 + 0.5 * fine),
        tall:
          (0.13 + 0.2 * draw()) *
          (0.6 + noise(p[0] / 1.3, p[2] / 1.3)) *
          (1 + 0.35 * fine),
        dry: 0.1,
      });
    }
  }

  /** Creepers and small leaves hang in the same tongues as the turf, thick within and thinning to single leaves. */
  #creepers({ k, e, spot, many }: Patch): void {
    const { fine, canvas } = this.#site;
    const draw = this.#draw;
    const cover = this.#rock.hang[k] as number;
    if (cover <= 0.08 || (this.#rock.normals[k * 3 + 1] as number) >= 0.75) {
      return;
    }
    const per = ([3.4, 2, 0.7][fine] as number) * cover * e.kind.green;
    for (let q = many(per); q > 0; q--) {
      const { p, n } = spot();
      const lump = noise(p[0] / 1.2 + 11, p[2] / 1.2 + p[1] / 1.9);
      if (lump + 0.5 * cover < 0.62) continue;
      layOn(
        canvas,
        CREEPER,
        {
          p: along(p, n, 0.03),
          n,
          wide: 0.34 + 0.3 * draw(),
          size: ([0.075, 0.1, 0.17][fine] as number) * (0.8 + 0.4 * draw()),
          ao: 1,
          tone: 0,
          full: ([0.95, 0.75, 0.4][fine] as number) * (0.55 + 0.45 * cover),
          row: R.leaf,
        },
        { rand: this.#rand, way: [e.oz, 0, -e.ox], stray: 0.4 },
      );
    }
  }
}

export function dress(site: Standing, draw: Draw, rock: Rock): void {
  const dressing = new Dressing(site, draw, rock);
  dressing.wearEdges();
  dressing.paint();
}

/** Whether grass grows at a place: not on a way nor under water. */
export const isGreen = (land: Land, x: number, z: number): boolean =>
  land.worn(x, z) < 0.15 && land.damp(x, z) < 0.96;

/** Where rock and turf meet: long grass, a bush here and there and small stones, right on the line where the one goes into the other, so it is never seen bare. */
export function skirt(site: Standing, draw: Draw, rock: Rock): void {
  const { positions, index, points } = rock;
  const { fine, land } = site;
  if (fine > 1) return;
  const heights = new Map<number, number>();
  const isUnder = (k: number): boolean => {
    let over = heights.get(k);
    if (over === undefined) {
      const [x, y, z] = threeOf(positions, k);
      heights.set(k, (over = y - land.height(x, z)));
    }
    return over < 0;
  };
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t], index[t + 1], index[t + 2]] as [
      number,
      number,
      number,
    ];
    const e = points[corners[0]] as Point;
    if (e.up > 3 && e.down > 1) continue;
    const under = corners.filter(isUnder).length;
    if (under === 0 || under > 2) continue;
    const p = threeOf(positions, corners[0]);
    const q = threeOf(positions, corners[1]);
    const x = (p[0] + q[0]) / 2;
    const z = (p[2] + q[2]) / 2;
    if (isGreen(land, x, z)) grownAt(site, draw, e, x, z);
  }
}

/** What grows on the rock-earth seam at one place: lush feathered grass collars and mossy cushions. */
function grownAt(
  site: Standing,
  draw: Draw,
  { up, ox, oz }: Point,
  x: number,
  z: number,
): void {
  const { canvas, land, fine } = site;
  const collarCount = fine === 0 ? 4 : 2;
  for (let c = 0; c < collarCount; c++) {
    const u = 0.72 * draw() * draw();
    const v = (draw() - 0.5) * 0.85;
    const bx = x + ox * u + oz * v;
    const bz = z + oz * u - ox * v;
    blades(canvas, draw, [bx, land.height(bx, bz), bz], {
      sprigs: 3 + 2 * draw(),
      wide: 0.28,
      tall: (0.22 + 0.44 * draw()) * (0.5 + 1.0 * noise(x / 1.3, z / 1.3)),
      dry: 0.06,
    });
  }
  if (up > 1.5 && land.wild.gap(x, z) < 0.1) return;
  const company = noise(x / 2.9 + 9, z / 2.9);
  const more = fine === 0 ? 1 : 1.8;
  if (draw() < 0.035 * more * smooth(0.56, 0.7, company)) {
    const wide = 0.4 + 0.5 * draw();
    bramble(site, draw, {
      at: add([x, land.height(x, z), z], [ox * 0.15, -0.05, oz * 0.15]),
      wide,
      high: wide * (0.6 + 0.4 * draw()),
    });
  } else if (draw() < 0.05 * more * smooth(0.55, 0.35, company)) {
    const size = 0.16 + 0.34 * draw() * draw();
    boulder(site, draw, {
      x: x + ox * size * 0.7,
      z: z + oz * size * 0.7,
      size,
      tone: -0.1,
      row: R.stone,
    });
  }
}
