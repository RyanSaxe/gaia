import { describe, expect, it } from "vitest";
import type { Squares } from "../../app/renderer/painted/checks.ts";
import {
  FLICKER,
  JUMP,
  SAME,
  difference,
  flickers,
  jumps,
  tonesOf,
} from "./judge.ts";

const SIZE = { columns: 8, rows: 5 } as const;
const grayed = (grays: readonly number[]): Squares => ({
  ...SIZE,
  colors: grays.flatMap((v) => [v, v, v]),
});
/** A picture whose squares have a gray each. */
const picture = (gray: (column: number, row: number) => number): Squares =>
  grayed(
    Array.from({ length: SIZE.columns * SIZE.rows }, (_, i) =>
      gray(i % SIZE.columns, Math.floor(i / SIZE.columns)),
    ),
  );
/** The same picture with one square darker. */
const without = (own: Squares, column: number, row: number): Squares => {
  const from = (row * SIZE.columns + column) * 3;
  const colors = own.colors.map((v, i) =>
    i >= from && i < from + 3 ? v - 25 : v,
  );
  return { ...own, colors };
};
/** Waves of light and dark that pass by, as edges do on a walk. */
const passing = (step: number): Squares =>
  picture((column, row) => 120 + 60 * Math.sin(column + row / 2 + step / 20));

const most = (pictures: readonly Squares[]): number =>
  Math.max(...jumps(pictures).map(({ by }) => by));
const flickering = (pictures: readonly Squares[]): number =>
  Math.max(...flickers(pictures).map(({ by }) => by));

describe("a walk's pictures", () => {
  const even = Array.from({ length: 30 }, (_, i) => passing(i));

  it("have no jump where everything passes by evenly", () => {
    expect(most(even)).toBeLessThan(JUMP);
    expect(flickering(even)).toBeLessThan(FLICKER);
  });

  it("tell in which step and where something vanished", () => {
    const pictures = even.map((own, step) =>
      step < 12 ? own : without(own, 5, 2),
    );
    const [worst] = jumps(pictures).toSorted((a, b) => b.by - a.by);
    expect(worst).toMatchObject({ at: 11, column: 5, row: 2 });
    expect(worst?.by).toBeGreaterThan(JUMP);
  });

  it("flicker where something is there or gone for one picture only", () => {
    const pictures = even.map((own, step) =>
      step === 20 ? without(own, 5, 2) : own,
    );
    expect(flickering(pictures)).toBeGreaterThan(FLICKER);
  });
});

describe("a picture", () => {
  it("is told from an empty and from a black one", () => {
    expect(tonesOf(passing(0))).toMatchObject({ black: 0 });
    expect(tonesOf(passing(0)).spread).toBeGreaterThan(20);
    expect(tonesOf(picture(() => 90)).spread).toBeCloseTo(0);
    expect(tonesOf(picture((column) => (column < 2 ? 0 : 90))).black).toBe(
      0.25,
    );
  });

  it("is the same as another one of its place, but for a little light", () => {
    const again = picture((column, row) => (column + row) * 10 + 1);
    const once = picture((column, row) => (column + row) * 10);
    expect(difference(once, again).by).toBeLessThan(SAME);
    const other = picture((column, row) =>
      column === 3 ? 0 : (column + row) * 10,
    );
    expect(difference(once, other)).toMatchObject({ column: 3, row: 3 });
  });
});
