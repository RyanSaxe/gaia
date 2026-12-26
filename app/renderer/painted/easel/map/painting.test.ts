import type { Plan } from "@gaia/plan";
import { expect, it } from "vitest";
import { type Eye, projection } from "./eye.ts";
import { type Scene, type Views, paintMap } from "./painting.ts";
import type { Pixels } from "./pixels.ts";

const [WIDTH, HEIGHT] = [320, 180];
const eye: Eye = { x: 0, y: 90, z: 90, yaw: 0, pitch: -0.78, lens: 0.7 };
const see = projection(eye, WIDTH / HEIGHT);
type Color = readonly [number, number, number];
const GRASS: Color = [96, 150, 84];
const ROOF: Color = [176, 96, 70];

const pixelAt = (x: number, y: number, z: number): [number, number] => {
  const { u, v } = see(x, y, z);
  return [Math.floor(u * WIDTH), Math.floor(v * HEIGHT)];
};
const [roofX, roofY] = pixelAt(0, 4, 0);
/** A meadow with a red roof in the middle, and some light and dark in it as in every picture. */
function view(): Pixels {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255);
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    const [x, y] = [i % WIDTH, Math.floor(i / WIDTH)];
    const isRoof = Math.abs(x - roofX) < 6 && Math.abs(y - roofY) < 5;
    const swell = 1 + 0.25 * Math.sin(x / 9) * Math.cos(y / 7);
    data.set(isRoof ? ROOF : GRASS.map((c) => c * swell), i * 4);
  }
  return { width: WIDTH, height: HEIGHT, data };
}
const views = (): Views => ({ full: view(), bare: view() });
const scene: Scene = {
  eye,
  placed: [{ kind: "home", x: 0, z: 0, scale: 1 }] as unknown as Plan["placed"],
  crowns: [],
  sun: [-0.5, 0.6, 0.6],
  height: () => 0,
  dryness: () => 0,
  isWet: () => false,
};
const painted = (changed: Partial<Scene>): Pixels => {
  const { full, bare } = views();
  paintMap({ full, bare }, { ...scene, ...changed });
  return full;
};
const colorAt = (
  { data, width }: Pixels,
  [x, y]: readonly [number, number],
): Color => {
  const at = (y * width + x) * 4;
  return [data[at], data[at + 1], data[at + 2]] as unknown as Color;
};

it("lays the shade of a wood on the meadow, and none on a roof in it", () => {
  const wood = Array.from({ length: 49 }, (_, i) => ({
    x: ((i % 7) - 3) * 6,
    z: (Math.floor(i / 7) - 3) * 6,
    radius: 6,
    tall: 8,
  }));
  const [open, wooded] = [painted({}), painted({ crowns: wood })];
  const floor = pixelAt(14, 0, 4);
  const greenOf = (picture: Pixels): number => colorAt(picture, floor)[1];
  expect(greenOf(wooded)).toBeLessThan(0.85 * greenOf(open));
  const before = colorAt(open, [roofX, roofY]);
  const after = colorAt(wooded, [roofX, roofY]);
  expect(after[0]).toBeGreaterThan(0.95 * before[0]);
});

it("shows where the land is dry", () => {
  const picture = painted({ dryness: (x) => (x > 20 ? 0.5 : 0) });
  const [dry, fresh] = [
    colorAt(picture, pixelAt(35, 0, 0)),
    colorAt(picture, pixelAt(-35, 0, 0)),
  ];
  expect(dry[0] / dry[1]).toBeGreaterThan(1.2 * (fresh[0] / fresh[1]));
});
