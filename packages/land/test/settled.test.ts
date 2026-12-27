import { careFrom, landOf, measured, settledOf } from "@gaia/land";
import { NO_NOTES, type Plan } from "@gaia/plan";
import { describe, expect, it } from "vitest";
import { grownBy, planOf } from "./world.ts";

/** Laying out a world and its ground takes some seconds, and many times that on a busy machine. */
const SLOW = 120_000;

/** Places about the middle of the land. */
const MIDDLE = Array.from({ length: 25 }, (_, k): [number, number] => [
  (k % 5) * 13 - 30,
  Math.floor(k / 5) * 13 - 28,
]);

/** All that a house asks of the ground under it, to the last digit. */
function askedOf(
  plan: Plan,
  held: ReturnType<typeof measured>,
): (x: number, z: number) => string {
  const land = landOf(plan, held);
  const { quality, dryness } = careFrom(plan, held.care, NO_NOTES);
  return (x, z) =>
    [
      land.height(x, z),
      quality(x, z),
      dryness(x, z),
      ...land.paletteSharesAt(x, z).flat(),
    ].join();
}

describe("the ground of a land from before", () => {
  const first = planOf(60);
  const ground = measured(first);
  const wider = grownBy(60, 9);

  it(
    "stays the same to the last digit where the land has become wider, but not at its old rim",
    () => {
      expect(wider.size).toBeGreaterThan(first.size);
      const was = askedOf(first, ground);
      const now = askedOf(wider, measured(wider, settledOf(first, ground)));
      for (const [x, z] of MIDDLE) expect(now(x, z)).toBe(was(x, z));
      const rim = first.size / 2 - 3;
      expect(now(rim, rim)).not.toBe(was(rim, rim));
    },
    SLOW,
  );

  it(
    "is the same again when the same land is measured again",
    () => {
      const now = measured(wider, settledOf(first, ground));
      const again = measured(wider, settledOf(wider, now));
      expect(settledOf(wider, again)).toEqual(settledOf(wider, now));
    },
    SLOW,
  );
});
