import { describe, expect, it } from "vitest";
import { type Shine, type Shines, lightOn } from "./light.ts";

const evenly = (
  width: number,
  height: number,
  value: number,
): Shine & { data: Uint8Array } => ({
  width,
  height,
  data: new Uint8Array(width * height * 4).fill(value),
});
/** A lantern that lights only what is close to it: one bright spot in the middle of its shelf. */
function lantern(): Shines["lantern"] {
  const lamp = evenly(46, 35, 0);
  for (let row = 24; row < 30; row++) {
    for (let column = 17; column < 23; column++) {
      lamp.data.fill(200, (row * 46 + column) * 4, (row * 46 + column) * 4 + 3);
    }
  }
  return lamp;
}
const SHINES: Shines = { window: evenly(52, 39, 180), lantern: lantern() };
const at = (light: ArrayLike<number>, x: number, y: number): number[] => {
  const spot = Math.floor((3.8 - y) * 10) * 52 + Math.floor((x + 2.6) * 10);
  return [0, 1, 2].map((k) => light[spot * 4 + k] as number);
};

describe("the light on the wall", () => {
  it("has nothing of the lantern by day", () => {
    const light = lightOn("wall", SHINES, { hour: 12, lantern: -0.6 });
    expect(at(light, -0.6, 0.9)).toEqual([180, 180, 180]);
  });

  it("is warm round the lantern at night, wherever that stands", () => {
    for (const x of [-0.6, 1.1]) {
      const light = lightOn("wall", SHINES, { hour: 0, lantern: x });
      const [red = 0, , blue = 0] = at(light, x, 0.9);
      const [away = 0, , cold = 0] = at(light, x > 0 ? -2.4 : 2.4, 3);
      expect(red).toBeGreaterThan(blue);
      expect(red).toBeGreaterThan(2 * away);
      expect(cold).toBeGreaterThan(away);
    }
  });

  it("leaves a painting in the shade brighter than the wall behind it", () => {
    const light = { hour: 12, lantern: 0 };
    const [wall = 0] = at(lightOn("wall", SHINES, light), 2, 2);
    const [own = 0] = at(lightOn("picture", SHINES, light), 2, 2);
    expect(own).toBeGreaterThan(wall + 20);
  });
});
