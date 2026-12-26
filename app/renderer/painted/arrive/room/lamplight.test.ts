import { describe, expect, it } from "vitest";
import { lightAt } from "./hours.ts";
import { lamplightIn } from "./lamplight.ts";

/** A lantern whose light is the same wherever it reaches. */
const EVEN = {
  width: 46,
  height: 35,
  data: new Uint8Array(46 * 35 * 4).fill(150),
};
const [NIGHT, NOON] = [23, 12];

describe("the light on the painter's canvas", () => {
  it("is that of the hour by day", () => {
    const { onCanvas } = lamplightIn("wide", EVEN, NOON);
    for (const [k, own] of lightAt(NOON).entries()) {
      expect(onCanvas[k as 0 | 1 | 2]).toBeCloseTo(own, 2);
    }
  });

  it.each(["wide", "even", "tall"] as const)(
    "is brighter and warmer than the night in the %s room",
    (form) => {
      const [red, green, blue] = lamplightIn(form, EVEN, NIGHT).onCanvas;
      expect(red).toBeGreaterThan(green);
      expect(green).toBeGreaterThan(blue);
      expect(red).toBeGreaterThan(lightAt(NIGHT)[0]);
    },
  );
});
