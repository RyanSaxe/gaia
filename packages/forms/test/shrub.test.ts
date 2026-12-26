import { type Form, Parts, type ShrubAsked, shrub } from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import { SLOW, WEIGHTS, numbersOf, rootsOf, shownIn } from "./plants.ts";

const FORMS = [
  "cottage",
  "hydrangea",
  "rose",
  "lilac",
  "berry",
  "broom",
  "fern",
  "bramble",
  "juniper",
  "topiary",
] as const;

const built = (
  asked: Pick<ShrubAsked, "form" | "weight" | "age">,
  parts = new Parts(),
): Form =>
  shrub({ ...asked, bloom: "warm", rand: streamOf("a garden") }, parts);

describe("shrubs", () => {
  it(
    "are the same whenever they are built, whoever used the parts before",
    () => {
      const asked = { form: "cottage", weight: 2, age: 2 } as const;
      const parts = new Parts();
      built({ ...asked, form: "bramble" }, parts);
      expect(numbersOf(built(asked, parts))).toEqual(numbersOf(built(asked)));
    },
    SLOW,
  );

  it.each(FORMS)(
    "grow with what they mean and keep to their ground: %s",
    (form) => {
      const sizes = WEIGHTS.map((weight) => {
        const plant = built({ form, weight, age: 1 });
        const { radius, height, solids } = plant;
        for (const [x, y, z] of rootsOf(plant)) {
          expect(y).toBeGreaterThan(-0.3);
          expect(y).toBeLessThan(height * 1.4 + 0.3);
          // Guests and shade may stand a little outside.
          expect(Math.hypot(x, z)).toBeLessThan(radius * 1.6 + 0.8);
        }
        for (const { at } of solids) {
          expect(Math.hypot(at[0], at[2])).toBeLessThan(radius);
        }
        return radius;
      });
      expect(sizes).toEqual(sizes.toSorted((a, b) => a - b));
    },
    SLOW,
  );

  it("lose their flowers when nobody comes, and grass moves in", () => {
    const [kept, ruined] = ([0, 4] as const).map((age) =>
      built({ form: "hydrangea", weight: 3, age }),
    ) as [Form, Form];
    expect(shownIn(ruined, "bloom")).toBeLessThan(shownIn(kept, "bloom") / 2);
    expect(shownIn(ruined, "grass")).toBeGreaterThan(shownIn(kept, "grass"));
  });

  it("keep to their budget by leaving out leaves", () => {
    for (const form of FORMS) {
      const [paint] = built({ form, weight: 0, age: 0 }).paints;
      expect(paint?.marks).toBeLessThanOrEqual(2000);
    }
  });
});
