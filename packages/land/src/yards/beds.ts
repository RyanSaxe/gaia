// Where flowers are planted in a yard: down both sides of its path, two plants deep,
// a little way out of the gate, along the inside of the fence, and in drifts that have
// seeded themselves beyond it.

import type { Stream } from "@gaia/numbers";
import type { Point } from "@gaia/plan";
import type { OpenRun } from "./edges.ts";
import type { Growing, Laid } from "./growth.ts";
import { isInside } from "./outline.ts";
import { type Plant, toPath } from "./yard.ts";

/** A place that may be planted. */
interface Asked extends Omit<Plant, "seed"> {
  /** Meters it keeps inside the edge, and off the path. */
  readonly m: number;
  readonly clear: number;
}

class Beds {
  readonly plants: Plant[] = [];
  readonly #laid: Laid;
  readonly #taken: Growing["taken"];
  readonly #rand: Stream;

  constructor(laid: Laid, { taken }: Growing) {
    this.#laid = laid;
    this.#taken = taken;
    this.#rand = laid.site.rand.fork("beds");
  }

  #plant({ m, clear, ...plant }: Asked): void {
    const { site, outline } = this.#laid;
    const { x, z, by } = plant;
    const isIn =
      by === "outside"
        ? site.about.toWay(x, z) > 0.45
        : isInside(site, outline, x, z, m);
    if (!isIn || site.shape.covers(x, z, 0.75)) return;
    if (site.isWet(x, z)) return;
    if (toPath(this.#laid.path, x, z) < clear) return;
    if (site.isBeside(x, z, 0.3, true)) return;
    const off = (q: { readonly x: number; readonly z: number }): number =>
      Math.hypot(q.x - x, q.z - z);
    if (this.#taken.some((q) => off(q) < q.r + 0.25)) return;
    if (this.plants.some((q) => off(q) < 0.7)) return;
    this.plants.push({ ...plant, seed: Math.floor(this.#rand.next() * 1e6) });
  }

  alongPath(path: readonly Point[]): void {
    const { site, outline, edges } = this.#laid;
    const { gate } = edges;
    const rand = this.#rand;
    const starts = [rand.range(0, 9), rand.range(9, 18)] as const;
    let run = 0;
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1] as Point;
      const [bx, bz] = path[i] as Point;
      const long = Math.hypot(bx - ax, bz - az) || 1;
      const on: Point = [(bx - ax) / long, (bz - az) / long];
      const side: Point = [-(bz - az) / long, (bx - ax) / long];
      run += long;
      if (run < 1.1) continue;
      const isIn = isInside(site, outline, bx, bz, 0.3);
      const past = gate ? Math.hypot(bx - gate.x, bz - gate.z) : 99;
      if (!isIn && past > 1.7) continue;
      for (const e of [-1, 1] as const) {
        const start = starts[e > 0 ? 1 : 0] + run / 2.1;
        this.#beside([bx, bz], on, [side[0] * e, side[1] * e], start, isIn);
      }
    }
  }

  /** The plants at one side of one place on the path. */
  #beside(
    [x, z]: Point,
    on: Point,
    side: Point,
    start: number,
    isIn: boolean,
  ): void {
    const rand = this.#rand;
    const rows = isIn
      ? ([
          [0.95, 0],
          [1.75, 0.8],
        ] as const)
      : ([[1.05, 0.1]] as const);
    for (const [out, back] of rows) {
      if (rand.next() < (back > 0 ? 0.12 : 0.06)) continue;
      const w = out + rand.range(-0.12, 0.16);
      const g = rand.range(-0.2, 0.2);
      this.#plant({
        x: x + side[0] * w + on[0] * g,
        z: z + side[1] * w + on[1] * g,
        back,
        company: Math.floor(start) * 2 + (back > 0.5 ? 1 : 0),
        by: isIn ? "path" : "outside",
        m: 0.35,
        clear: 0.8,
      });
    }
  }

  alongRun({ of, front, points }: OpenRun): void {
    const { site } = this.#laid;
    const { p, isHome } = site;
    const rand = this.#rand;
    const phase = rand.range(0, 40);
    const full = front ? 0.74 : 0.42;
    const k0 = rand.range(0, 90);
    const thick = of === "hedge" ? 0.35 : 0;
    const isBare = (i: number): boolean =>
      i % 2 === 1 ||
      0.5 + 0.5 * Math.sin(i * 0.21 + k0) > full ||
      (front && !isHome && i % 4 > 0);
    for (const [i, [x, z]] of points.entries()) {
      if (isBare(i)) continue;
      const d = Math.hypot(x - p.x, z - p.z);
      const inward: Point = [(p.x - x) / d, (p.z - z) / d];
      const k = 0.72 + 0.2 * rand.next();
      // Seeds jump the fence, and nobody minds. Along the sides a drift lies on one side of the edge and then on the other.
      const isOut = Math.sin(i * 0.33 + k0 * 1.7) > (front ? -0.4 : 0.05);
      const at = { x, z, inward, drift: i + phase };
      if (isOut && !front) {
        this.#outside(at, thick);
        continue;
      }
      if (isOut) this.#before(at, thick);
      this.#within(at, k + thick);
    }
  }

  /** A drift outside a side of the yard. */
  #outside({ x, z, inward, drift }: Along, thick: number): void {
    const rand = this.#rand;
    for (const [out, back] of [
      [0.45, 0.8],
      [1.15, 0.15],
    ] as const) {
      if (back <= 0.5 && rand.next() >= 0.6) continue;
      const w = out + thick + 0.25 * rand.next();
      this.#plant({
        x: x - inward[0] * w,
        z: z - inward[1] * w,
        back,
        company: 90 + Math.floor(drift / 5) * 2 + (back > 0.5 ? 1 : 0),
        by: "outside",
        m: 0,
        clear: 0.95,
      });
    }
  }

  /** One plant that has seeded itself before the front. */
  #before({ x, z, inward, drift }: Along, thick: number): void {
    const rand = this.#rand;
    this.#plant({
      x: x - inward[0] * (0.45 + thick + 0.35 * rand.next()),
      z: z - inward[1] * (0.45 + thick + 0.35 * rand.next()),
      back: rand.next() < 0.45 ? 0.8 : 0.1,
      company: 90 + Math.floor(drift / 6),
      by: "outside",
      m: 0,
      clear: 0.95,
    });
  }

  /** The bed along the inside of an edge. */
  #within({ x, z, inward, drift }: Along, k: number): void {
    const rand = this.#rand;
    for (const [out, back] of [
      [k, 0.8],
      [k + 0.72, 0.15],
    ] as const) {
      if (back <= 0.5 && rand.next() >= 0.6) continue;
      this.#plant({
        x: x + inward[0] * out,
        z: z + inward[1] * out,
        back,
        company: 50 + Math.floor(drift / 5) * 2 + (back > 0.5 ? 1 : 0),
        by: "edge",
        m: 0.35,
        clear: 0.85,
      });
    }
  }
}

/** A place on an edge: the way in from it, and how far along its drifts it is. */
interface Along {
  readonly x: number;
  readonly z: number;
  readonly inward: Point;
  readonly drift: number;
}

/** Every plant of a yard's beds. */
export function bedsOf(laid: Laid, growing: Growing): readonly Plant[] {
  const beds = new Beds(laid, growing);
  if (laid.path !== undefined) beds.alongPath(laid.path);
  for (const run of laid.edges.runs) beds.alongRun(run);
  return beds.plants;
}
