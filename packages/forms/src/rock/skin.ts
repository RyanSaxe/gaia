// The painted body of a stone. Moss is part of the same skin: it swells over the
// stone and its color melts into the rock, and where it is only beginning it
// stains the stone green.

import {
  type Vec3,
  cross,
  clamp,
  fbm3,
  length,
  lerp,
  noise,
  smooth,
  sub,
  unit,
} from "@gaia/numbers";
import { type Mesh, vertexOf } from "../mesh.ts";
import { MOSS, type Mantle, mantled } from "./moss.ts";
import { netOf } from "./net.ts";
import { depth } from "./stone.ts";
import { type Face, type Known, shut, valued, worn } from "./worn.ts";

export interface Skin {
  readonly of: Known;
  /** Every vertex on the stone, and its value, openness and share of stone, second stone, moss and grass. */
  readonly mesh: Mesh;
  readonly tone: readonly number[];
  readonly ao: readonly number[];
  readonly share: readonly number[];
  /** The stones close by. */
  readonly near: readonly Known[];
  /** How deep inside the mantle each point lies, below zero on bare stone. */
  readonly moss: Float32Array;
  /** Square meters that moss covers above ground. */
  readonly mossy: number;
  /** How far above or below its plane's value the skin is at each point. */
  readonly less: Float32Array;
  /** How open each point is, 0 shut in to 1. */
  readonly open: Float32Array;
  /** Square meters of each triangle. */
  readonly areas: Float32Array;
}

/** How deep a point lies inside another stone, less what that stone may have lost to wear, so nothing is left out that could be seen. */
const depthIn = (near: readonly Known[], p: Vec3): number =>
  near.reduce(
    (most, { s, at, r }) =>
      length(sub(p, at)) < r ? Math.max(most, depth(s, p, 0) - 0.1 * r) : most,
    -1e9,
  );

/** One vertex of a skin. */
interface Point {
  readonly p: Vec3;
  readonly n: Vec3;
  readonly tone: number;
  readonly ao: number;
  readonly moss: number;
  readonly less: number;
  readonly open: number;
  readonly share: readonly [number, number, number, number];
  /** Whether it lies in the earth or in another stone, where nobody sees it. */
  readonly isGone: boolean;
}

interface Painting {
  /** How long a side of a triangle may be, in meters. */
  readonly step: number;
  readonly tone: number;
  readonly mantle: Mantle;
  /** Meters it is painted below the ground, for land that falls away. */
  readonly deep: number;
}

/** Paints the skin of one stone, point by point. */
class Painter {
  readonly #k: Known;
  readonly #near: readonly Known[];
  readonly #painting: Painting;
  /** Meters about a point within which others shut it in. */
  readonly #reach: number;
  /** The height of its highest point. */
  readonly #high: number;
  readonly #o: number;
  /** How fine its slow changes are. A small stone has them closer together. */
  readonly #c: number;

  constructor(
    k: Known,
    near: readonly Known[],
    reach: number,
    high: number,
    painting: Painting,
  ) {
    this.#k = k;
    this.#near = near;
    this.#reach = reach;
    this.#high = high;
    this.#painting = painting;
    this.#o = k.s.key;
    this.#c = 1 / (0.35 + k.r);
  }

  point(face: Face): Point {
    const { p, n } = face;
    const { deep, tone, mantle } = this.#painting;
    const o = this.#o;
    const reach = this.#reach;
    if (p[1] < -deep || depthIn(this.#near, p) > 0.04) {
      return {
        p,
        n,
        tone,
        ao: 0.5,
        moss: -1,
        less: 0,
        open: 0.1,
        share: [1, 0, 0, 0],
        isGone: true,
      };
    }
    const before: Vec3 = [
      p[0] + n[0] * reach * 0.6,
      p[1] + n[1] * reach * 0.6,
      p[2] + n[2] * reach * 0.6,
    ];
    const joint = shut(before, this.#near, reach);
    const earth = smooth(reach * 1.1, -reach * 0.5, p[1]);
    const e = mantled(mantle, this.#k, p, n, joint);
    const m = smooth(-0.02, 0.03, e);
    const lift =
      mantle.plump *
      smooth(-0.02, 0.16, e) *
      (this.#k.r < 0.45 ? 0.4 : 1) *
      (0.7 + 0.6 * noise(p[0] * 9 + o, p[2] * 9 + p[1] * 7));
    const less = this.#bareness(face, { joint, earth, e, m });
    const bare = valued(n, face.sun + less, face.shade + less * 0.6);
    const soft = this.#softness(p, n, e, joint);
    const moss = valued(n, MOSS.sun + soft, MOSS.shade + soft * 0.6);
    return {
      p: [
        p[0] + n[0] * lift,
        p[1] + n[1] * lift + lift * 0.3,
        p[2] + n[2] * lift,
      ],
      n,
      tone: lerp(bare.tone, moss.tone, m),
      ao: lerp(bare.ao, moss.ao, m),
      moss: e,
      less: lerp(less, soft, m),
      open: (1 - 0.8 * joint) * (1 - 0.35 * earth),
      share: this.#shareOf(p, m, face.top),
      isGone: false,
    };
  }

  /** Bare stone keeps the one value of its plane, and only drifts a little within it. A joint and the foot are deeper, and so is the thin shade where moss hangs over. */
  #bareness(
    { p, n }: Face,
    {
      joint,
      earth,
      e,
      m,
    }: {
      readonly joint: number;
      readonly earth: number;
      readonly e: number;
      readonly m: number;
    },
  ): number {
    const c = this.#c;
    const drift =
      fbm3(p[0] * 1.3 * c + this.#o, p[1] * 1.3 * c + 5, p[2] * 1.3 * c, 2) -
      0.5;
    const hem = smooth(-0.13, -0.01, e) * (1 - m) * smooth(0.9, 0.4, n[1]);
    return (
      this.#painting.tone +
      0.16 * drift -
      0.04 * earth -
      0.2 * joint * joint -
      0.07 * hem
    );
  }

  /** How far the value of moss lies above or below its own. */
  #softness(p: Vec3, n: Vec3, e: number, joint: number): number {
    const o = this.#o;
    const nap =
      (fbm3(p[0] * 2.4 + o, p[1] * 2.4, p[2] * 2.4, 2) - 0.5) * 0.18 +
      (noise(p[0] * 11 + o, p[2] * 11 + p[1] * 9) - 0.5) * 0.05;
    return nap + 0.05 * smooth(0, 0.12, e) + 0.1 * (n[1] - 0.6) - 0.12 * joint;
  }

  /** How much of each ramp shows. Sides are damp and take the green of what grows round them, so a stone in shade belongs to its meadow. */
  #shareOf(
    p: Vec3,
    m: number,
    top: number,
  ): readonly [number, number, number, number] {
    const o = this.#o;
    const c = this.#c;
    const mottled = fbm3(
      p[0] * 1.2 * c + o * 2,
      p[1] * 1.6 * c,
      p[2] * 1.2 * c,
      2,
    );
    const other = smooth(0.4, 0.62, mottled) * 0.3 + 0.1 + 0.6 * (1 - top);
    const green = smooth(0.35, 0.65, noise(p[0] * 1.6 + o, p[2] * 1.6 + p[1]));
    const damp = smooth(0.6, 0.05, p[1] / Math.max(0.2, this.#high));
    const wet = fbm3(p[0] * 1.8 * c + o, p[1] * 0.9 * c + 3, p[2] * 1.8 * c, 2);
    const stain =
      0.4 *
      (1 - m) *
      (1 - 0.8 * top) *
      (0.1 + 0.2 * damp * smooth(0.36, 0.6, wet));
    return [
      (1 - m) * (1 - other) * (1 - stain),
      (1 - m) * other * (1 - stain),
      m * (1 - 0.6 * green) + stain,
      m * 0.6 * green,
    ];
  }
}

function areaAt(p: readonly number[], corners: readonly number[]): number {
  const [i, j, l] = corners.map((v) => vertexOf(p, v)) as [Vec3, Vec3, Vec3];
  return length(cross(sub(j, i), sub(l, i))) / 2;
}

/** The painted skin of one stone among others. */
export function skinOf(
  k: Known,
  all: readonly Known[],
  painting: Painting,
): Skin {
  const { at, r } = k;
  const reach = clamp(r * 0.35, 0.05, 0.3);
  const near = all.filter(
    (o) => o !== k && length(sub(o.at, at)) < o.r + r + reach,
  );
  const net = netOf(k, painting.step);
  const high = Math.max(...net.points.map((p) => p[1]));
  const painter = new Painter(k, near, reach, high, painting);
  const face = worn(k);
  const points = net.points.map((v) => painter.point(face(unit(sub(v, at)))));
  const positions = points.flatMap(({ p }) => p);

  const index: number[] = [];
  const areas: number[] = [];
  let mossy = 0;
  for (let t = 0; t < net.index.length; t += 3) {
    const corners = net.index.slice(t, t + 3);
    if (corners.every((i) => points[i]?.isGone)) continue;
    const area = areaAt(positions, corners);
    index.push(...corners);
    areas.push(area);
    const { moss, p } = points[corners[0] as number] as Point;
    if (moss >= -0.03 && p[1] >= -0.05) mossy += area;
  }
  return {
    of: k,
    mesh: { positions, normals: points.flatMap(({ n }) => n), index },
    tone: points.map((q) => q.tone),
    ao: points.map((q) => q.ao),
    share: points.flatMap((q) => q.share),
    near,
    moss: Float32Array.from(points, (q) => q.moss),
    mossy,
    less: Float32Array.from(points, (q) => q.less),
    open: Float32Array.from(points, (q) => q.open),
    areas: Float32Array.from(areas),
  };
}

/** A place on the open skin. */
export interface Place {
  readonly p: Vec3;
  readonly n: Vec3;
  readonly moss: number;
  readonly open: number;
  /** How far the skin there lies above or below its proper value. */
  readonly less: number;
}

/** Visits places on the open skin, evenly spread, `per` to the square meter. */
export function onSkin(
  { mesh, moss, open, less, areas }: Skin,
  per: number,
  draw: () => number,
  visit: (place: Place) => void,
): void {
  // The page holds a skin in numbers of 32 bits, and the paint on it lies where that skin is.
  const positions = Float32Array.from(mesh.positions);
  const normals = Float32Array.from(mesh.normals);
  let due = draw();
  for (const [t, area] of areas.entries()) {
    due += area * per;
    const [i, j, k] = mesh.index.slice(t * 3, t * 3 + 3) as [
      number,
      number,
      number,
    ];
    for (; due >= 1; due--) {
      let x = draw();
      let y = draw();
      if (x + y > 1) {
        x = 1 - x;
        y = 1 - y;
      }
      const w = 1 - x - y;
      const at = (of: Float32Array, wide = 1, o = 0): number =>
        (of[i * wide + o] as number) * w +
        (of[j * wide + o] as number) * x +
        (of[k * wide + o] as number) * y;
      const high = at(positions, 3, 1);
      if (high < -0.12) continue;
      const n: Vec3 = [at(normals, 3), at(normals, 3, 1), at(normals, 3, 2)];
      const l = Math.hypot(...n) || 1;
      visit({
        p: [at(positions, 3), high, at(positions, 3, 2)],
        n: [n[0] / l, n[1] / l, n[2] / l],
        moss: at(moss),
        open: at(open),
        less: at(less),
      });
    }
  }
}
