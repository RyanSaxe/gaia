import { Paint, Parts } from "@gaia/forms";
import {
  type NamedParts,
  type Placements,
  extended,
  factsOf,
  packLibrary,
  packPlacements,
  numbered,
  Growing,
  renumbered,
} from "@gaia/pieces";
import { expect, it } from "vitest";

/** How many leaves in a row each part has. */
const LEAVES = { twig: 16, fern: 3, reed: 40, moss: 7 } as const;
type Name = keyof typeof LEAVES;

/** A world that uses each of these parts once, in this order. */
function worldOf(...names: readonly Name[]): {
  readonly parts: NamedParts;
  readonly placements: Placements;
} {
  const painted = new Parts();
  const paint = new Paint(painted);
  for (const [x, name] of names.entries()) {
    paint.part(
      name,
      0,
      (marks) => {
        for (let i = 0; i < LEAVES[name]; i++) {
          const p = [i, 0, 0] as const;
          marks.add({ p, n: [0, 1, 0], w: 0.4, mark: 2, row: 3 });
        }
      },
      { bag: "leaves", p: [x, 0, 0], turn: 0, size: 1 },
    );
  }
  const factsFor = ({
    id,
  }: {
    readonly id: string;
  }): ReturnType<typeof factsOf> => factsOf(painted.all.get(id) ?? []);
  const placements = packPlacements(paint.placed, factsFor, "thing");
  if (placements === undefined) throw new Error("Nothing was painted.");
  const { marks, heads } = packLibrary(painted.all);
  const library = new Growing();
  for (const [id, numbers] of painted.all) library.add(id, numbers);
  return {
    parts: { ids: [...painted.all.keys()], marks, heads },
    placements: numbered(placements, library),
  };
}

/** What the chip finds under a number: the head without its first mark, and the marks. */
function drawnBy({ marks, heads }: NamedParts, number: number): number[][] {
  const [x, y, z, first = 0, ...rest] = heads.subarray(
    number * 12,
    number * 12 + 12,
  );
  const [, , , levels = 0, , leaves = 0] = rest;
  const count = (4 ** levels - 1) / 3 + leaves;
  const own = marks.subarray(first * 4, (first + count) * 4);
  return [[x, y, z, ...rest] as number[], Array.from(own)];
}

const partsIn = ({ words, count }: Placements): number[] =>
  Array.from({ length: count }, (_, i) => (words[i * 6 + 1] as number) >>> 16);

it("a second world finds its parts behind those of the first, which stay in place", () => {
  const first = worldOf("twig", "fern");
  const second = worldOf("reed", "fern", "moss");
  const { parts, numbers } = extended(first.parts, second.parts);
  expect(parts.ids).toEqual(["twig|0", "fern|0", "reed|0", "moss|0"]);
  for (const number of [0, 1]) {
    expect(drawnBy(parts, number)).toEqual(drawnBy(first.parts, number));
  }
  const uses = partsIn(renumbered(second.placements, numbers));
  expect(new Set(uses.map((number) => parts.ids[number]))).toEqual(
    new Set(["fern|0", "moss|0", "reed|0"]),
  );
  for (const [i, number] of uses.entries()) {
    const own = partsIn(second.placements)[i] as number;
    expect(drawnBy(parts, number)).toEqual(drawnBy(second.parts, own));
  }
});
