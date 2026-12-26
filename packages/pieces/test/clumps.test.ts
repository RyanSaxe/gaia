import { Paint, Parts, type Placed } from "@gaia/forms";
import { type Vec3, drawsFrom } from "@gaia/numbers";
import {
  type Clumps,
  type PackedPart,
  type PartFacts,
  clumpsOf,
  joined,
  marksOf,
  outside,
  packLibrary,
  packPlacements,
  packSet,
} from "@gaia/pieces";
import { describe, expect, it } from "vitest";

const MARK = 0.1;

/** A crown of sprays strewn through a ball six meters wide, six leaves each. */
function crown(): {
  readonly parts: Parts;
  readonly placed: readonly Placed[];
} {
  const parts = new Parts();
  const paint = new Paint(parts);
  const draw = drawsFrom(3);
  for (let i = 0; i < 4000; i++) {
    const p: Vec3 = [draw() * 6 - 3, draw() * 6 - 3, draw() * 6 - 3];
    if (Math.hypot(...p) > 3) continue;
    paint.part(
      "spray",
      i % 3,
      (marks, next) => {
        for (let k = 0; k < 6; k++) {
          const at: Vec3 = [next() - 0.5, next() * 0.3, next() - 0.5];
          marks.add({ p: at, n: [0, 1, 0], w: 0.2, mark: 2, row: 3 + (k % 2) });
        }
      },
      { bag: "canopy", p, turn: draw() * 6, size: 1.5 },
    );
  }
  return { parts, placed: paint.placed };
}

const factsOf = ({ shrink, ...part }: PackedPart): PartFacts => ({
  ...part,
  radius: part.radius * shrink,
  blade: part.blade * shrink,
  shrink,
});

function clumped(): { readonly clumps: Clumps; readonly marks: number } {
  const { parts, placed } = crown();
  const library = packLibrary(parts.all);
  const uses = packPlacements(
    placed,
    ({ id }) => factsOf(library.parts.get(id) as PackedPart),
    "far",
    new Map([...library.parts].map(([id, { number }]) => [id, number])),
  );
  if (uses === undefined) throw new Error("The crown has no sprays.");
  const all = marksOf(uses, library, MARK);
  const seen = outside(all, MARK, false);
  const count = (list: typeof all): number =>
    list.reduce((n, { marks }) => n + marks.length / 20, 0);
  expect(count(seen)).toBeLessThan(count(all) * 0.8);
  return { clumps: clumpsOf(seen, MARK, "crown"), marks: count(seen) };
}

const packedFor = (from: Clumps): number => packSet(from).marks.length;

describe("the clumps of a crown", () => {
  const { clumps, marks } = clumped();

  it("hold up to 64 marks each and keep the crown's outline", () => {
    expect(clumps.list.length).toBeLessThan(marks / 8);
    const reach = clumps.list.map(
      ({ clump }) => Math.hypot(...clump.middle) + clump.size,
    );
    expect(Math.max(...reach)).toBeGreaterThan(3);
    expect(Math.max(...reach)).toBeLessThan(6);
  });

  it("become fewer and lighter the farther a cell is seen from", () => {
    const [near, far] = [0.2, 0.8].map((shown) => joined(clumps, shown, true));
    const lists = [clumps, near as Clumps, far as Clumps];
    const sizes = lists.map(packedFor);
    expect(sizes).toEqual(sizes.toSorted((a, b) => b - a));
    expect(sizes[2]).toBeLessThan((sizes[0] as number) / 2);
    expect(lists[2]?.list.length).toBeLessThan(clumps.list.length);
  });
});
