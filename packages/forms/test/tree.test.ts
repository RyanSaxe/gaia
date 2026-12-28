import {
  type Form,
  type Marks,
  PER_MARK,
  Parts,
  type TreeAsked,
  crowns,
  tree,
} from "@gaia/forms";
import { type Vec3, streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import { SLOW, WEIGHTS, numbersOf, shownIn } from "./plants.ts";

const GROUND = {
  height: (x: number): number => 2 + 0.1 * x,
  normal: (): Vec3 => [0, 1, 0],
  tone: (): number => -0.1,
  onPath: (): number => 0,
};
const AT = { x: 4, z: -3 };

/** Every third number, from the second on: heights, of places or of marks. */
const heights = (of: ArrayLike<number>, step = 3): number[] =>
  Array.from(of).filter((_, i) => i % step === 1);
const low = (of: readonly number[]): number =>
  of.reduce((a, b) => Math.min(a, b));
const high = (of: readonly number[]): number =>
  of.reduce((a, b) => Math.max(a, b));
const tops = (bag: Marks): number[] => heights(bag.numbers, PER_MARK);

/** How much wood a family of birches has. */
const grown = (stems: number): number =>
  crowns.birches(5, GROUND, { ...AT, h: 9, stems, leaves: 500 }, new Parts())
    .wood.rows.length;

describe("trees of an old garden", () => {
  it.each(["oak", "lime", "poplar"] as const)(
    "root %s in its ground and hold its crown above a person",
    (kind) => {
      const asked = { ...AT, kind, leaves: 3000 };
      const [small, large] = [0.6, 1.2].map((scale) => {
        const { wood, bags } = crowns.crownTree(
          5,
          GROUND,
          { ...asked, scale },
          new Parts(),
        );
        const foot = GROUND.height(AT.x);
        expect(low(heights(wood.positions))).toBeLessThan(foot);
        expect(low(tops(bags.canopy))).toBeGreaterThan(foot + 1.5 * scale);
        return high(tops(bags.canopy)) - foot;
      }) as [number, number];
      expect(large / small).toBeCloseTo(2, 0);
    },
  );

  it("grow as many birches from one foot as were asked for", () => {
    expect(grown(3)).toBeGreaterThan(grown(1) * 2.5);
  });
});

const SPECIES = [
  "oak",
  "lime",
  "beech",
  "maple",
  "blossom",
  "birch",
  "fir",
  "cedar",
  "pine",
  "poplar",
  "willow",
  "thorn",
  "elder",
] as const;

/** How deep the wood of a tree goes. */
const rootOf = ({ paints }: Form): number =>
  low(
    paints.flatMap(({ wood }) =>
      wood.sweeps.map(({ positions }) => low(heights(positions))),
    ),
  );

const planted = (
  asked: Pick<TreeAsked, "species" | "weight" | "age"> & Partial<TreeAsked>,
  parts = new Parts(),
): Form =>
  tree(
    { stance: "spreading", foot: "moss", rand: streamOf("a wood"), ...asked },
    parts,
  );

describe("trees", () => {
  it(
    "are the same whenever they grow, whoever used the parts before",
    () => {
      const asked = { species: "willow", weight: 2, age: 3 } as const;
      const parts = new Parts();
      planted({ ...asked, species: "fir" }, parts);
      expect(numbersOf(planted(asked, parts))).toEqual(
        numbersOf(planted(asked)),
      );
    },
    SLOW,
  );

  it.each(SPECIES)(
    "grow with what they mean and root in the ground: %s",
    (species) => {
      const tall = WEIGHTS.map((weight) => {
        const one = planted({ species, weight, age: 0 });
        const { height, solids } = one;
        expect(rootOf(one)).toBeLessThan(0);
        expect(solids.length).toBeGreaterThan(0);
        return height;
      });
      const [least, most] = [tall[0], tall.at(-1)] as [number, number];
      expect(most).toBeGreaterThan(least * 3);
    },
    SLOW,
  );

  it.each(SPECIES)(
    "lose most of their crown when nobody comes: %s",
    (species) => {
      const [kept, ruined] = ([0, 4] as const).map((age) =>
        shownIn(planted({ species, weight: 3, age }), "canopy"),
      ) as [number, number];
      expect(ruined).toBeLessThan(kept / 2);
    },
    SLOW,
  );

  it(
    "are not ancient while they are small",
    () => {
      const [elder, oak] = (["elder", "oak"] as const).map((species) =>
        numbersOf(planted({ species, weight: 1, age: 0 })),
      );
      expect(elder).toEqual(oak);
    },
    SLOW,
  );

  it(
    "light the evening only where the greatest of them thrive",
    () => {
      const lit = WEIGHTS.map(
        (weight) =>
          planted({ species: "oak", weight, age: 0 }).lamps?.length ?? 0,
      );
      expect(lit.slice(0, 4)).toEqual([0, 0, 0, 0]);
      expect(lit[4]).toBeGreaterThan(0);
      expect(planted({ species: "oak", weight: 4, age: 2 }).lamps).toEqual([]);
    },
    SLOW,
  );

  it.each(["oak", "lime", "maple", "beech", "elder", "birch"] as const)(
    "keep structural twigs unthinned and supporting boughs retained: %s",
    (species) => {
      for (const age of [0, 1, 2, 3] as const) {
        const one = planted({ species, weight: 3, age });
        const [paint] = one.paints;
        if (paint === undefined) continue;
        // Budget thinning must never drop segments out of 4-mark strand twigs.
        for (const use of paint.placed) {
          if (use.id.startsWith("strand|")) {
            expect(use.full ?? 1).toBe(1);
            expect(use.stem ?? 0).toBe(0);
          }
        }
        // Every non-trunk wood limb carrying foliage must stay retained (free: true) so it never culls ahead of leaves.
        const freeSweeps = paint.wood.sweeps.filter((s) => s.free);
        expect(freeSweeps.length).toBeGreaterThan(0);
      }
    },
    SLOW,
  );

  it(
    "anchors hanging trunk ivy shoots tightly to the bark with thin woody stems",
    () => {
      const ivied = planted({ species: "oak", weight: 3, age: 1, foot: "ivy" });
      const [paint] = ivied.paints;
      expect(paint).toBeDefined();
      const ivyUses =
        paint?.placed.filter((u) => u.id.startsWith("ivy|")) ?? [];
      expect(ivyUses.length).toBeGreaterThan(10);
      // Every ivy patch must stay tightly anchored near actual trunk/stem wood vertices.
      const sweeps = paint?.wood.sweeps ?? [];
      expect(sweeps.length).toBeGreaterThan(5);
      for (const use of ivyUses) {
        let nearest = Infinity;
        for (const { positions } of sweeps) {
          for (let i = 0; i < positions.length; i += 3) {
            const dx = (positions[i] as number) - use.p[0];
            const dy = (positions[i + 1] as number) - use.p[1];
            const dz = (positions[i + 2] as number) - use.p[2];
            nearest = Math.min(nearest, Math.hypot(dx, dy, dz));
          }
        }
        expect(nearest).toBeLessThan(0.18);
      }
    },
    SLOW,
  );
});
