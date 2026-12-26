// A small land for tests: a meadow with a lake at its left edge. Its left half is done
// first. A house stands in each half, and the name of the village over the left one.

import type { MapThing } from "../../easel/first/map.ts";
import { LAND, type LandLayer, lookOf } from "./fine.ts";
import { canvasOf } from "./plan.ts";
import type { ReadyMap } from "./ready.ts";

export const GRID = { width: 320, height: 180 };
export const CANVAS = canvasOf(GRID);
export const COUNT = GRID.width * GRID.height;

const thing = (is: MapThing["is"], x: number, when: number): MapThing => ({
  id: `${is} at ${x}`,
  is,
  x,
  y: 0.6,
  meter: 0.012,
  turn: 0,
  dark: [0.6, 0.2, 0.15],
  light: [0.9, 0.85, 0.7],
  when,
});
export function mapOf(): ReadyMap {
  const isWater = (i: number): boolean => i % GRID.width < 40;
  const isLeft = (i: number): boolean => i % GRID.width < GRID.width / 2;
  const colors = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    colors.set(isWater(i) ? [0.2, 0.5, 0.8] : [0.4, 0.65, 0.3], i * 3);
  }
  const look = (name: LandLayer): ReturnType<typeof lookOf> =>
    lookOf(colors, GRID, LAND[name]);
  return {
    ...GRID,
    eye: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, lens: 1 },
    light: { right: -0.7, far: 0.7, long: 1 },
    colors,
    looks: {
      ground: look("ground"),
      land: look("land"),
      shapes: look("shapes"),
    },
    when: Float32Array.from({ length: COUNT }, (_, i) =>
      isLeft(i) ? 0.3 : 0.8,
    ),
    water: Uint8Array.from({ length: COUNT }, (_, i) => (isWater(i) ? 1 : 0)),
    things: [thing("home", 0.3, 0.3), thing("home", 0.8, 0.8)],
    large: ["home at 0.3", "home at 0.8"],
    lines: [
      {
        is: "way",
        points: [
          [0.3, 0.7],
          [0.5, 0.75],
          [0.8, 0.7],
        ],
        width: 0.01,
        color: [0.8, 0.75, 0.5],
        when: 0.8,
      },
    ],
    names: [
      { id: "a", text: "tools", x: 0.3, y: 0.3, size: 0.03, seed: 1 },
    ].map((name) => ({ ...name, ground: 0.5, when: 0.4 })),
  };
}
