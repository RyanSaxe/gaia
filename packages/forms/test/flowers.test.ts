import { type FlowersAsked, type Form, Parts, flowers } from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import { SLOW, WEIGHTS, numbersOf, rootsOf, shownIn } from "./plants.ts";

const PLANTINGS = [
  "border",
  "foxgloves",
  "spires",
  "lilies",
  "irises",
  "poppies",
  "lavender",
  "daisies",
  "bluebells",
  "meadow",
] as const;

const built = (
  asked: Pick<FlowersAsked, "planting" | "weight" | "age">,
  parts = new Parts(),
): Form => flowers({ ...asked, mood: "cool", rand: streamOf("a bed") }, parts);

describe("flower beds", () => {
  it(
    "are the same whenever they are planted, whoever used the parts before",
    () => {
      const asked = { planting: "spires", weight: 2, age: 3 } as const;
      const parts = new Parts();
      built({ ...asked, planting: "meadow" }, parts);
      const own = new Parts();
      expect(numbersOf(built(asked, parts))).toEqual(
        numbersOf(built(asked, own)),
      );
      for (const [id, marks] of own.all) {
        expect(parts.all.get(id)).toEqual(marks);
      }
    },
    SLOW,
  );

  it.each(PLANTINGS)(
    "grow with what they mean and lie on their ground: %s",
    (planting) => {
      const sizes = WEIGHTS.map((weight) => {
        const bed = built({ planting, weight, age: 0 });
        for (const [x, y, z] of rootsOf(bed)) {
          expect(y).toBeGreaterThan(-0.2);
          expect(y).toBeLessThan(bed.height * 1.5);
          // Seedlings run out into the lawn at both ends.
          expect(Math.hypot(x, z)).toBeLessThan(bed.radius * 2 + 1.5);
        }
        return bed.radius;
      });
      expect(sizes).toEqual(sizes.toSorted((a, b) => a - b));
    },
    SLOW,
  );

  it.each(PLANTINGS)(
    "lose their flowers when nobody comes: %s",
    (planting) => {
      const [kept, ruined] = ([0, 4] as const).map((age) =>
        built({ planting, weight: 3, age }),
      ) as [Form, Form];
      expect(shownIn(ruined, "bloom")).toBeLessThan(shownIn(kept, "bloom"));
    },
    SLOW,
  );
});
