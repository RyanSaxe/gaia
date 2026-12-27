import { describe, expect, it } from "vitest";
import { contrast } from "../arrive/room/words.ts";
import { colorOnWall } from "./lettering.ts";

/** The wall in full light. */
const WALL = [237, 230, 193] as const;
const rgbOf = (hex: string): [number, number, number] => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) =>
    Number.parseInt(hex.slice(i, i + 2), 16),
  );
  return [r, g, b];
};

describe("a name on the wall", () => {
  it.each([
    ["in the sun", [1, 1, 0.98]],
    ["in the shade by day", [0.66, 0.66, 0.7]],
    ["in the evening", [0.7, 0.6, 0.55]],
    ["beside the lantern", [0.75, 0.66, 0.5]],
    ["far from the lantern", [0.4, 0.4, 0.45]],
    ["in the dark", [0.25, 0.28, 0.34]],
  ] as const)("can be read %s", (_, light) => {
    const [r, g, b] = WALL;
    const wall = [r * light[0], g * light[1], b * light[2]] as const;
    const name = rgbOf(colorOnWall(light));
    expect(contrast(name, wall)).toBeGreaterThan(3);
  });
});
