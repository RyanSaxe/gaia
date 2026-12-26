import {
  BAGS,
  type Block,
  type Form,
  type Growth,
  type HomeAsked,
  type HomePlan,
  Parts,
  type Post,
  TRADITIONS,
  type Weight,
  home,
  planHome,
} from "@gaia/forms";
import { streamOf, totalOf } from "@gaia/numbers";
import { beforeAll, describe, expect, it } from "vitest";

const GROWTHS = [
  "gathered",
  "strung",
  "elbow",
  "climbed",
] as const satisfies readonly Growth[];
const WEIGHTS = [0, 1, 2, 3, 4] as const satisfies readonly Weight[];
const WAYS = Object.values(TRADITIONS).flatMap((tradition) =>
  GROWTHS.map((growth) => ({ tradition, growth })),
);

const plansOf = (seed: string): HomePlan[] =>
  WAYS.flatMap(({ tradition, growth }) =>
    WEIGHTS.map((weight) =>
      planHome(streamOf(seed), weight, growth, tradition),
    ),
  );

const isIndoors = ({ volumes }: HomePlan, x: number, z: number): boolean =>
  volumes.some((v) => v.covers(x, z));

/** The ground a home covers, in square meters. */
const groundOf = (plan: HomePlan): number => {
  const steps = Array.from({ length: 80 }, (_, i) => i - 39.5);
  const covered = steps.map(
    (x) => steps.filter((z) => isIndoors(plan, x, z)).length,
  );
  return totalOf(covered);
};

describe("plans of homes", () => {
  it("open their door to the garden, under their porch", () => {
    for (const plan of ["one", "two", "three"].flatMap(plansOf)) {
      const { door, porch } = plan;
      expect(isIndoors(plan, door.x, door.z - 0.2)).toBe(true);
      expect(isIndoors(plan, door.x, door.z + 0.6)).toBe(false);
      if (porch === undefined) continue;
      expect(door.x).toBeGreaterThan(porch.x0);
      expect(door.x).toBeLessThan(porch.x1);
      expect(porch.front).toBeGreaterThan(door.z);
    }
  });

  it("cover more ground the more a home weighs", () => {
    for (const { tradition, growth } of WAYS) {
      const grounds = WEIGHTS.map((weight) =>
        groundOf(planHome(streamOf("a home"), weight, growth, tradition)),
      );
      expect([...new Set(grounds)].toSorted((a, b) => a - b)).toEqual(grounds);
    }
  });

  it("are the same whenever they are drawn", () => {
    expect(plansOf("a home")).toEqual(plansOf("a home"));
    expect(plansOf("another")).not.toEqual(plansOf("a home"));
  });
});

/** A whole home takes a second, and many times that on a busy machine. */
const SLOW = 120_000;

type Asked = Omit<HomeAsked, "rand">;
const COTTAGE = {
  tradition: "thatch",
  growth: "gathered",
  climber: "roses",
  weight: 1,
  age: 1,
} as const satisfies Asked;

const built = (asked: Asked, seed: string, parts = new Parts()): Form =>
  home({ ...asked, rand: streamOf(seed) }, parts);

/** All numbers a home is painted with. */
const numbersOf = ({ paints }: Form): unknown =>
  paints.map(({ bags, built: planks, wood, washes, placed }) => [
    BAGS.map((name) => bags[name].numbers),
    planks.positions,
    wood.positions,
    washes,
    placed,
  ]);

/** The lowest its walls go. */
const footOf = ({ paints }: Form): number =>
  paints
    .flatMap(({ washes }) => washes)
    .flatMap(({ mesh }) =>
      Array.from(mesh.positions).filter((_, i) => i % 3 === 1),
    )
    .reduce((a, b) => Math.min(a, b));

/** Whether a walker is stopped at a place on the ground. */
const isBlocked = (
  solids: readonly (Post | Block)[],
  x: number,
  z: number,
): boolean =>
  solids.some((solid) => {
    const [dx, dz] = [x - solid.at[0], z - solid.at[2]];
    if ("radius" in solid) return Math.hypot(dx, dz) < solid.radius;
    if (solid.at[1] + solid.half[1] < 1) return false;
    const [sin, cos] = [Math.sin(solid.turn), Math.cos(solid.turn)];
    const isAcross = Math.abs(dx * cos - dz * sin) < solid.half[0];
    return isAcross && Math.abs(dx * sin + dz * cos) < solid.half[2];
  });

/** Whether a walker gets from the front of a home four meters in. */
const isWayIn = ({ solids, front }: Form): boolean => {
  const [x, , z] = front?.at ?? [0, 0, 0];
  const steps = Array.from({ length: 40 }, (_, i) => z - i / 10);
  return !steps.some((step) => isBlocked(solids, x, step));
};

describe("homes", () => {
  let whole: Form;
  beforeAll(() => {
    whole = built(COTTAGE, "a home");
  }, SLOW);

  it(
    "are the same whenever they are built, whoever used the parts before",
    () => {
      const parts = new Parts();
      built({ ...COTTAGE, tradition: "slate" }, "another", parts);
      const again = numbersOf(built(COTTAGE, "a home", parts));
      expect(again).toEqual(numbersOf(whole));
      expect(again).not.toEqual(numbersOf(built(COTTAGE, "a second home")));
    },
    SLOW,
  );

  it(
    "leave the way to their door free, and grow with what they mean",
    () => {
      const { radius: least } = built({ ...COTTAGE, weight: 0 }, "a home");
      for (const tradition of ["halftimber", "villa"] as const) {
        const { front, solids, radius } = built(
          { ...COTTAGE, tradition, weight: 2 },
          "a home",
        );
        const [x, , z] = front?.at ?? [0, 0, 0];
        expect(isBlocked(solids, x, z)).toBe(false);
        expect(radius).toBeGreaterThan(least);
      }
    },
    SLOW,
  );

  it(
    "reach down to the land where it falls away",
    () => {
      const falls = { height: (x: number): number => -0.7 * Math.abs(x) };
      const sloped = footOf(built({ ...COTTAGE, land: falls }, "a home"));
      expect(sloped).toBeLessThan(footOf(whole) - 0.5);
    },
    SLOW,
  );

  it(
    "paint no mark of endless size, even where a climber has a stem without a leaf",
    () => {
      const falls = { height: (x: number): number => -0.7 * Math.abs(x) };
      const { paints } = built(
        {
          tradition: "shingle",
          growth: "strung",
          climber: "wisteria",
          weight: 0,
          age: 1,
          land: falls,
        },
        "another",
      );
      const bags = paints.flatMap((paint) => Object.values(paint.bags));
      const numbers = bags.flatMap((bag) => bag.numbers);
      expect(numbers.every(Number.isFinite)).toBe(true);
    },
    SLOW,
  );

  it(
    "go dark and stand open once they are ruins",
    () => {
      const ruin = built({ ...COTTAGE, age: 4 }, "a home");
      expect(whole.lamps).not.toEqual([]);
      expect(ruin.lamps).toEqual([]);
      expect(isWayIn(whole)).toBe(false);
      expect(isWayIn(ruin)).toBe(true);
    },
    SLOW,
  );
});
