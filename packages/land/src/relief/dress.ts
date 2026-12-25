// What the brush lays on rock: dry strokes along its beds, moss that has run down,
// blades on every ledge, creepers where turf hangs, and what grows where rock and
// turf meet.

import {
  type Look,
  MARK,
  R,
  blades,
  DRY,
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
          tone: (tone[k] as number) + 0.07,
          full: 0.6,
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

  /** Strokes lie on the stone itself, or their ends would stand out like splinters. */
  #strokes(patch: Patch): void {
    const { fine } = this.#site;
    if (fine < 2 && patch.e.mass > 0.3) this.#dry(patch);
    this.#planes(patch);
    if (fine < 2) this.#dragged(patch);
    this.#moss(patch);
  }

  /** Companies of broad dry strokes along the bed, in the plane's own value, as on every stone of this world. Only a broad ledge carries them, or some would hang over its edge. */
  #dry({ k, flat, bed, spot, many }: Patch): void {
    const { fine, canvas } = this.#site;
    const { tone, ao } = this.#rock;
    const draw = this.#draw;
    for (let q = many(fine === 0 ? 0.42 : 0.2); q > 0; q--) {
      const { p } = spot();
      layOn(
        canvas,
        DRY,
        {
          p: along(p, flat, 0.015),
          n: flat,
          wide: 0.5 + 0.4 * draw(),
          size: (fine === 0 ? 0.2 : 0.3) * (0.7 + 0.7 * draw()),
          ao: ao[k] as number,
          tone: (tone[k] as number) - 0.045 + 0.04 * (draw() - 0.5),
          full: 0.3 + 0.45 * draw(),
          row: R.stone,
        },
        { rand: this.#rand, way: bed, stray: 0.25 },
      );
    }
  }

  /** Broad planes of a second value, laid the way the bed runs. */
  #planes({ k, e, flat, bed, spot, many }: Patch): void {
    const { fine, canvas } = this.#site;
    const { tone, ao } = this.#rock;
    const draw = this.#draw;
    for (let q = many([0.6, 0.35, 0.15][fine] as number); q > 0; q--) {
      const { p } = spot();
      const s = 0.2 + 0.4 * draw();
      canvas.paint.bags.stains.add({
        p,
        n: flat,
        dir: draw() < 0.7 ? bed : [0.3 * e.oz, -1, -0.3 * e.ox],
        w: s,
        h: s * (0.28 + 0.25 * draw()),
        mark: oneOf([MARK.flat, MARK.dab, MARK.ragged], draw),
        row: draw() < 0.45 * e.ledge ? R.soil : R.stone,
        tone: (tone[k] as number) + 0.09 * (draw() - 0.55),
        ao: ao[k] as number,
        face: 0,
        lift: 0.015,
        seed: draw(),
      });
    }
  }

  /** The brush is dry, and drags along the bed in companies with quiet stone between them. */
  #dragged({ k, flat, bed, spot, many }: Patch): void {
    const { fine, canvas } = this.#site;
    const { tone, ao } = this.#rock;
    const draw = this.#draw;
    for (let q = many(fine === 0 ? 1.4 : 0.5); q > 0; q--) {
      const { p } = spot();
      if (noise(p[0] / 0.9 + 3, p[1] / 0.35 + p[2] / 0.9) < 0.54) continue;
      const s = 0.1 + 0.26 * draw();
      canvas.paint.bags.solids.add({
        p,
        n: flat,
        dir: [bed[0], bed[1] + 0.25 * (draw() - 0.5), bed[2]],
        w: s,
        h: s * (0.1 + 0.14 * draw()),
        mark: oneOf([MARK.streak, MARK.flat, MARK.ragged], draw),
        row: R.stone,
        tone: (tone[k] as number) - 0.05 + 0.04 * (draw() - 0.5),
        ao: ao[k] as number,
        face: 0,
        lift: 0.012,
        seed: draw(),
      });
    }
  }

  /** Moss lies in broad worn dabs that run down from the ledges. */
  #moss({ k, e, flat, spot, many }: Patch): void {
    const { fine, canvas } = this.#site;
    const { tone, ao, moss } = this.#rock;
    const draw = this.#draw;
    const mossy = moss[k] as number;
    if (mossy <= 0.25) return;
    const per = ([3.4, 1.5, 0.4][fine] as number) * mossy;
    for (let q = many(per); q > 0; q--) {
      const { p } = spot();
      const s = 0.18 + 0.26 * draw();
      canvas.paint.bags.stains.add({
        p,
        n: flat,
        dir: [0.5 * e.oz * (draw() - 0.5), -1, -0.5 * e.ox * (draw() - 0.5)],
        w: s,
        h: s * 0.6,
        mark: oneOf([MARK.ragged, MARK.clump, MARK.flat], draw),
        row: draw() < 0.7 ? R.moss : R.lichen,
        tone: (tone[k] as number) - 0.02 + 0.07 * (draw() - 0.5),
        ao: ao[k] as number,
        face: 0,
        lift: 0.018,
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
      if (n[1] <= 0.45) continue;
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

/** What grows on that line at one place. */
function grownAt(
  site: Standing,
  draw: Draw,
  { up, ox, oz }: Point,
  x: number,
  z: number,
): void {
  const { canvas, land, fine } = site;
  const u = 0.5 * draw() * draw();
  const v = (draw() - 0.5) * 0.5;
  const bx = x + ox * u + oz * v;
  const bz = z + oz * u - ox * v;
  if (draw() < 0.8) {
    blades(canvas, draw, [bx, land.height(bx, bz), bz], {
      sprigs: 2 + 2 * draw(),
      wide: 0.22,
      tall: (0.18 + 0.4 * draw()) * (0.4 + 1.1 * noise(x / 1.3, z / 1.3)),
      dry: 0.12,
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
