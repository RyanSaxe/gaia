import { describe, expect, it } from "vitest";
import {
  type Foot,
  type Furniture,
  LEVEL,
  type Plank,
  furniture,
} from "../furniture.ts";
import { AT_EASEL, bladeCorners, grassAt } from "./grass.ts";
import { darknessOf, lampLight, lanternOf, nearLamp } from "./lamp.ts";
import {
  PER_CORNER,
  type Screen,
  flatCorners,
  plankCorners,
} from "./screen.ts";
import {
  frameOf,
  raised,
  smallGrass,
  smallShadows,
  stakesOf,
} from "./small.ts";

const LENS = Math.tan((17 * Math.PI) / 180);
const screen: Screen = { width: 1600, height: 1000, lens: LENS };
const standing = (isWet: boolean): Furniture =>
  furniture({
    window: { width: 800, height: 500, lens: LENS },
    ground: { ...LEVEL, isWet: () => isWet },
    form: 1.6,
    small: 1.6,
  });
const [dry, wet] = [standing(false), standing(true)];
const smallOf = ({ small }: Furniture): NonNullable<Furniture["small"]> => {
  if (small === undefined) throw new Error("Nothing leans there.");
  return small;
};

/** The numbers at one place of every corner. */
const everyNth = (corners: Float32Array, nth: number): number[] =>
  Array.from(
    { length: corners.length / PER_CORNER },
    (_, i) => corners[i * PER_CORNER + nth] as number,
  );

const plank = (from: Plank["from"], to: Plank["to"]): Plank => ({
  from,
  to,
  half: 0.02,
  grain: 1,
  stands: false,
});

describe("the wood of the easel", () => {
  it("is light on its upper side, whichever end comes first", () => {
    const [a, b] = [
      [-0.3, 0, 0],
      [0.3, 0.05, 0],
    ] as const;
    for (const corners of [
      plankCorners([plank(a, b)], screen),
      plankCorners([plank(b, a)], screen),
    ]) {
      const heights = everyNth(corners, 1);
      const sides = everyNth(corners, 3);
      const mean = (isUpper: boolean): number => {
        const own = heights.filter(
          (_, i) => (sides[i] as number) > 0 === isUpper,
        );
        return own.reduce((sum, y) => sum + y, 0) / own.length;
      };
      expect(mean(true)).toBeGreaterThan(mean(false));
    }
  });

  it("isn't drawn where it lies behind the eye", () => {
    const behind = plank([0, 0, -3], [0, 0.1, -3]);
    expect(plankCorners([behind], screen)).toHaveLength(0);
  });
});

describe("the grass at the easel", () => {
  const blades = grassAt(dry.feet, AT_EASEL);

  it("stands at the feet, and is the same each time", () => {
    expect(blades.length).toBeGreaterThan(30);
    expect(grassAt(dry.feet, AT_EASEL)).toEqual(blades);
    for (const { root } of blades) {
      const near = dry.feet.map(({ at }: Foot) => Math.abs(at[0] - root[0]));
      expect(Math.min(...near)).toBeLessThan(0.15);
    }
  });

  it("doesn't grow in water, where the small picture stands on stakes", () => {
    expect(grassAt(wet.feet, AT_EASEL)).toEqual([]);
    expect(smallGrass(smallOf(wet))).toEqual([]);
    expect(stakesOf(smallOf(wet))).toHaveLength(2);
    expect(smallShadows(smallOf(wet)).every(({ isWet }) => isWet)).toBe(true);
    expect(smallGrass(smallOf(dry)).length).toBeGreaterThan(20);
    expect(stakesOf(smallOf(dry))).toEqual([]);
  });

  it("takes its color from the land right behind it", () => {
    const corners = bladeCorners(blades, screen);
    for (const nth of [5, 6]) {
      const at = everyNth(corners, nth);
      expect(Math.min(...at)).toBeGreaterThan(0);
      expect(Math.max(...at)).toBeLessThan(1);
    }
  });
});

describe("the small picture", () => {
  it("comes up toward whoever points at it, with its frame", () => {
    const { corners } = smallOf(dry);
    const up = raised(corners, 0.1);
    up.forEach(([, y, z], i) => {
      expect(y).toBeCloseTo((corners[i]?.[1] as number) + 0.1, 10);
      expect(z).toBeLessThan(corners[i]?.[2] as number);
    });
    expect(frameOf(up)).toHaveLength(4);
  });

  it("keeps the distance of each corner, for a true perspective", () => {
    const far = everyNth(flatCorners(smallOf(dry).corners, screen), 3);
    // It leans back, so its upper corners are farther off than the lower ones.
    expect(new Set(far.map((d) => d.toFixed(4))).size).toBeGreaterThan(1);
  });
});

describe("the lantern", () => {
  it("is dark by day, and lights the wood at night", () => {
    const night = [0.2, 0.25, 0.4] as const;
    expect(darknessOf([1, 1, 1])).toBe(0);
    expect(lampLight([1, 1, 1])).toEqual([0, 0, 0]);
    expect(nearLamp([1, 1, 1])).toEqual([1, 1, 1]);
    expect(darknessOf(night)).toBe(1);
    const [r, , b] = nearLamp(night);
    expect(r).toBeGreaterThan(2 * night[0]);
    expect(r).toBeGreaterThan(b);
  });

  it("hangs before the picture, over its middle", () => {
    for (const { from, to } of lanternOf(dry.hung)) {
      expect((from[0] + to[0]) / 2).toBeCloseTo(dry.hung.x, 10);
      expect(to[2]).toBeLessThan(0);
      expect(to[1]).toBeGreaterThan(dry.hung.top - 0.1);
    }
  });
});
