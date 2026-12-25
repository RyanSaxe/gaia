import {
  BAGS,
  type Form,
  Parts,
  type Block,
  type Post,
  type RockAsked,
  rock,
} from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

/** A few of the largest rocks take seconds, and many times that on a busy machine. */
const SLOW = 120_000;

type Asked = Omit<RockAsked, "rand">;
const FORMS = [
  "boulders",
  "slabs",
  "mossy",
  "wall",
  "standing",
  "cairn",
  "steps",
] as const;

const built = (asked: Asked, seed: string, parts = new Parts()): Form =>
  rock({ ...asked, rand: streamOf(seed) }, parts);

/** All numbers a form is painted with. */
const numbersOf = ({ paints }: Form): unknown => [
  paints.map(({ bags, washes, placed }) => [
    BAGS.map((name) => bags[name].numbers),
    washes,
    placed,
  ]),
];

/** How far down and up the surfaces of a form go. */
function spanOf({ paints }: Form): readonly [low: number, high: number] {
  const heights = paints
    .flatMap(({ washes }) => washes)
    .flatMap(({ mesh }) =>
      Array.from(mesh.positions).filter((_, i) => i % 3 === 1),
    );
  const low = heights.reduce((a, b) => Math.min(a, b));
  return [low, heights.reduce((a, b) => Math.max(a, b))];
}

/** How far the middle of a solid thing lies from the middle of its form, less its own width. */
const outOf = (solid: Post | Block): number => {
  const { at } = solid;
  const wide = "radius" in solid ? solid.radius : Math.max(...solid.half);
  return Math.hypot(at[0], at[2]) - wide;
};

describe("rocks", () => {
  it(
    "are the same whenever they are built, whoever used the parts before",
    () => {
      const asked = {
        form: "boulders",
        stone: "gray",
        weight: 2,
        age: 3,
      } as const;
      const parts = new Parts();
      built({ ...asked, form: "wall" }, "another", parts);
      const again = built(asked, "a stone", parts);
      const first = built(asked, "a stone");
      expect(numbersOf(again)).toEqual(numbersOf(first));
      expect(numbersOf(built(asked, "a second stone"))).not.toEqual(
        numbersOf(first),
      );
    },
    SLOW,
  );

  it.each(FORMS)(
    "stand on their own ground and grow with what they mean: %s",
    (form) => {
      const sizes = ([0, 1, 2] as const).map((weight) => {
        const asked = { form, stone: "cool", weight, age: 2 } as const;
        const rocks = built(asked, form);
        const { radius, height, solids } = rocks;
        const [low, high] = spanOf(rocks);
        expect(low).toBeLessThan(0);
        expect(high).toBeLessThan(height + 0.3);
        expect(Math.max(0, ...solids.map(outOf))).toBeLessThan(radius);
        return radius;
      });
      expect(sizes.toSorted((a, b) => a - b)).toEqual(sizes);
    },
    SLOW,
  );
});
