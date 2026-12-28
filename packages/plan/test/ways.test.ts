import { CATALOG, type Point, compose } from "@gaia/plan";
import { describe, expect, it } from "vitest";
import { project } from "./project.ts";

/** Bilinearly samples the eased broad-relief height from the plan grid. */
function baseHeightAt(
  grid: {
    readonly n: number;
    readonly step: number;
    readonly min: number;
    readonly base: readonly number[];
  },
  x: number,
  z: number,
): number {
  const { n, step, min, base } = grid;
  const fx = Math.max(0, Math.min(n - 1.001, (x - min) / step - 0.5));
  const fz = Math.max(0, Math.min(n - 1.001, (z - min) / step - 0.5));
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const tx = fx - i;
  const tz = fz - j;
  const at = (a: number, b: number): number =>
    (base[b * n + a] as number) * 0.52;
  const top = at(i, j) * (1 - tx) + at(i + 1, j) * tx;
  const bot = at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx;
  return top * (1 - tz) + bot * tz;
}

/** Measures the steepest step gradient along a way over the broad relief. */
function maxWaySlope(
  points: readonly Point[],
  heightAt: (x: number, z: number) => number,
): number {
  let worst = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1] as Point;
    const [bx, bz] = points[i] as Point;
    const span = Math.hypot(bx - ax, bz - az);
    if (span < 0.25) continue;
    const slope = Math.abs(heightAt(bx, bz) - heightAt(ax, az)) / span;
    if (slope > worst) worst = slope;
  }
  return worst;
}

describe("ways cliff-grade routing", () => {
  it("routes lanes around steep relief gradients instead of cutting straight up them", () => {
    const paths = Array.from({ length: 48 }, (_, i) => {
      const folder = ["", "core/", "core/net/", "ui/", "ui/view/"][i % 5];
      return `${folder}m${i}.ts`;
    });
    const { plan } = compose(project(paths), CATALOG);
    expect(plan.ways.length).toBeGreaterThan(5);
    const heightAt = (x: number, z: number): number =>
      baseHeightAt(plan.ground.grid, x, z);
    const worst = Math.max(
      ...plan.ways.map((way) => maxWaySlope(way.points, heightAt)),
    );
    expect(worst).toBeLessThan(0.5);
  }, 60_000);
});
