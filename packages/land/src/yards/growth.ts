// What grows by itself in a yard and round it: the bushes that tie its edges down and
// stand outside it, and the brambles and nettles that neglect lets in.

import { type Stream, clamp } from "@gaia/numbers";
import type { Point } from "@gaia/plan";
import type { Edges, OpenRun } from "./edges.ts";
import { type Outline, isInside } from "./outline.ts";
import type { Site } from "./site.ts";
import { type Growth, type Spot, rimAt, toPath } from "./yard.ts";

/** A yard as far as it is planned: its outline, its path and its edges. */
export interface Laid {
  readonly site: Site;
  readonly outline: Outline;
  readonly path: readonly Point[] | undefined;
  readonly edges: Edges;
}

/** A round place that something has. */
interface Taken {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

/** Something that looks for a place inside the yard. */
interface Asked {
  readonly of: Growth;
  readonly r: number;
  /** Between which angles from the front it may stand. */
  readonly zone: readonly [number, number];
  /** 0 at the walls to 1 at the rim. */
  readonly rimward: number;
  readonly size: number;
}

export class Growing {
  readonly spots: Spot[] = [];
  readonly taken: Taken[] = [];
  readonly #laid: Laid;
  readonly #rand: Stream;

  constructor(laid: Laid) {
    this.#laid = laid;
    this.#rand = laid.site.rand.fork("things");
  }

  #seed(): number {
    return Math.floor(this.#rand.next() * 1e6);
  }

  /** Whether a gate that opens would strike it. */
  #isSwing(x: number, z: number, r: number): boolean {
    const { gate } = this.#laid.edges;
    if (gate === undefined) return false;
    return Math.hypot(x - gate.x, z - gate.z) < r + 1.35;
  }

  #isTaken(x: number, z: number, r: number): boolean {
    return this.taken.some((q) => Math.hypot(q.x - x, q.z - z) <= q.r + r);
  }

  #isFree(x: number, z: number, r: number): boolean {
    const { site, outline } = this.#laid;
    return (
      !this.#isSwing(x, z, r) &&
      isInside(site, outline, x, z, r * 0.8 + 0.5) &&
      !site.shape.covers(x, z, r + 0.35) &&
      toPath(this.#laid.path, x, z) > r + 0.55 &&
      !site.isBeside(x, z, r * 0.75, true) &&
      !this.#isTaken(x, z, r) &&
      site.about.toWay(x, z) > r + 0.2
    );
  }

  /** Puts something in the first free place of forty inside the yard. */
  #inside({ of, r, zone, rimward, size }: Asked): void {
    const { site, outline } = this.#laid;
    const { wall, rim, isLeft } = outline;
    const rand = this.#rand;
    const [low, high] = zone;
    for (let i = 0; i < 40; i++) {
      const w = low + (high - low) * rand.next();
      const a = (isLeft ? -w : w) * (rand.next() < 0.75 ? 1 : -1);
      const [dx, dz] = site.wayAt(a);
      const from = rimAt(wall, a) + r;
      const to = rimAt(rim, a) - r * 0.8 - 0.5;
      const t = from + (to - from) * clamp(rimward + rand.range(-0.35, 0.35));
      const x = site.p.x + dx * t;
      const z = site.p.z + dz * t;
      rand.next();
      if (to <= from || !this.#isFree(x, z, r)) continue;
      this.taken.push({ x, z, r });
      rand.next();
      this.spots.push({ of, x, z, size, seed: this.#seed() });
      return;
    }
  }

  /** Whether something stands clear out there, of a way and a path, of walls and of every edge. */
  #isClear(x: number, z: number, r: number): boolean {
    const { site, edges } = this.#laid;
    if (site.isClosed(x, z) || this.#isSwing(x, z, r)) return false;
    if (site.shape.covers(x, z, r + 0.5)) return false;
    if (toPath(this.#laid.path, x, z) < r + 0.7) return false;
    if (site.about.toWay(x, z) < r + 0.35) return false;
    if (site.isBeside(x, z, r + 0.2, true)) return false;
    const isNear = ({ points }: OpenRun): boolean =>
      points.some((e) => Math.hypot(e[0] - x, e[1] - z) < r + 0.25);
    const isBeside = (q: Taken): boolean =>
      Math.hypot(q.x - x, q.z - z) < q.r + r + 0.3;
    return !this.taken.some(isBeside) && !edges.runs.some(isNear);
  }

  /** Puts a bush one to four meters outside the edge, because the garden does not stop there. Says whether it found a place. */
  #outside(r: number, size: number): boolean {
    const { site, outline } = this.#laid;
    const rand = this.#rand;
    for (let i = 0; i < 24; i++) {
      const a = rand.range(-2.3, 2.3);
      const t = rimAt(outline.rim, a) + rand.range(0.9, 4);
      const [dx, dz] = site.wayAt(a);
      const x = site.p.x + dx * t;
      const z = site.p.z + dz * t;
      if (!this.#isClear(x, z, r)) continue;
      this.taken.push({ x, z, r });
      rand.next();
      this.spots.push({ of: "bush", x, z, size, seed: this.#seed() });
      return true;
    }
    return false;
  }

  /** Whether an end of a run is held by the gate or by the next run, or is the side of a gap. */
  #isHeld(run: OpenRun, [x, z]: Point): boolean {
    const { gate, runs, torn } = this.#laid.edges;
    if (gate && Math.hypot(x - gate.x, z - gate.z) < gate.half + 0.5) {
      return true;
    }
    const isNext = (o: OpenRun): boolean =>
      o !== run &&
      [o.points.at(0) as Point, o.points.at(-1) as Point].some(
        (q) => Math.hypot(q[0] - x, q[1] - z) < 0.3,
      );
    return runs.some(isNext) || torn.some((q) => q[0] === x && q[1] === z);
  }

  /** No edge stops in mid-lawn. It runs on to the house where that is near, and anywhere else a bush ties its end down. */
  tie(run: OpenRun, isLast: boolean): void {
    const { site } = this.#laid;
    const { p, shape } = site;
    const end = run.points.at(isLast ? -1 : 0) as Point;
    if (this.#isHeld(run, end)) return;
    const [x, z] = end;
    const long = Math.hypot(p.x - x, p.z - z);
    const ix = (p.x - x) / long;
    const iz = (p.z - z) / long;
    const isFree = (t: number): boolean =>
      !shape.covers(x + ix * t, z + iz * t, 0) &&
      toPath(this.#laid.path, x + ix * t, z + iz * t) > 0.8;
    let t = 0;
    while (t < 2 && isFree(t)) t += 0.15;
    const on: Point = [x + ix * t, z + iz * t];
    if (shape.covers(...on, 0.1)) {
      if (t <= 0.3) return;
      if (isLast) run.points.push(on);
      else run.points.unshift(on);
      return;
    }
    this.#tieDown(x + ix * 0.3, z + iz * 0.3);
  }

  #tieDown(x: number, z: number): void {
    const { site } = this.#laid;
    if (site.isBeside(x, z, 0.4, true)) return;
    if (toPath(this.#laid.path, x, z) < 1.05) return;
    if (site.about.toWay(x, z) < 0.45) return;
    if (this.taken.some((q) => Math.hypot(q.x - x, q.z - z) < 2.2)) return;
    this.taken.push({ x, z, r: 0.5 });
    const size = this.#rand.range(0.62, 0.8);
    this.spots.push({ of: "bush", x, z, size, seed: this.#seed() });
  }

  /** The bushes of a landmark, and a few loose ones about every yard. */
  bushes(): void {
    const { isHome, rank } = this.#laid.site;
    const rand = this.#rand;
    const inside = (
      r: number,
      zone: Asked["zone"],
      rimward: number,
      size: number,
    ): void => this.#inside({ of: "bush", r, zone, rimward, size });
    if (!isHome) {
      for (let i = 0; i < 1 + rank; i++) {
        inside(0.7, [0.5, 2.8], 0.85, rand.range(0.8, 1.3));
      }
    }
    const had = isHome ? this.spots.length : 0;
    const more = Math.max(1, 1 + (isHome ? rank : Math.min(1, rank)) - had);
    for (let i = 0; i < more; i++) {
      if (this.#outside(0.6, rand.range(0.75, 1.25))) continue;
      inside(0.55, [0.45, 2.9], 0.9, rand.range(0.75, 1.25));
    }
  }

  /** What comes in where nobody weeds. */
  weeds(care: number): void {
    const { isHome, rank } = this.#laid.site;
    const rand = this.#rand;
    const n = isHome ? rank : Math.min(1, rank);
    for (let i = 0; i < (care < 2 ? 3 + 2 * n : 2 + n); i++) {
      this.#inside({
        of: rand.next() < 0.55 ? "bramble" : "nettles",
        r: 0.6,
        zone: [0.2, 3],
        rimward: rand.next() < 0.6 ? 0.95 : 0.1,
        size: rand.range(0.8, 1.35),
      });
    }
  }
}

/** Everything that grows by itself in a yard. Runs are drawn out to where they end. */
export function growthOf(laid: Laid, care: number): Growing {
  const growing = new Growing(laid);
  for (const run of laid.edges.runs) {
    growing.tie(run, false);
    growing.tie(run, true);
  }
  growing.bushes();
  if (care < 3) growing.weeds(care);
  return growing;
}
