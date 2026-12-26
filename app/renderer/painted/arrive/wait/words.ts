// The name of a village, written with the brush once its landmark stands: first a
// little shade where the ground is pale, then letter after letter.

import { lerp, smooth } from "@gaia/numbers";
import { strokesOf } from "../../easel/letterer.ts";
import type { WrittenName } from "../../easel/map/names.ts";
import type { Point } from "../hand/lines.ts";
import type { Color, Stroke } from "../hand/stroke.ts";
import type { Tool } from "./things.ts";

const INK: Color = [0.965, 0.925, 0.8];
const SHADE: Color = [0.055, 0.157, 0.133];
/** How wide the brush is beside the height of an x, where it is pressed as usual. */
const WIDTH = 0.19;

export function* nameOf(name: WrittenName, tool: Tool): Generator<Stroke> {
  const { canvas, draw } = tool;
  const { strokes, width } = strokesOf(name.text, name.seed);
  if (strokes.length === 0) return;
  const size = name.size * canvas.height;
  const left = name.x * canvas.width - (width * size) / 2;
  const base = name.y * canvas.height;
  const dip = tool.dip();
  const usual = {
    tool: "brush",
    isFlat: false,
    dip,
    on: "house",
    pick: 0,
    load: 1.5,
  } as const;
  const pale = smooth(0.38, 0.58, name.ground);
  yield {
    ...usual,
    way: [
      [left, base - size * 0.5],
      [left + width * size, base - size * 0.5],
    ],
    width: size * 2.4,
    from: SHADE,
    to: SHADE,
    seed: draw() * 90,
    load: lerp(0.3, 0.6, pale),
    pick: lerp(0.93, 0.55, pale),
    dry: 0,
    body: 0,
    wet: 1.6,
  };
  for (const stroke of strokes) {
    const press = stroke.reduce((sum, [, , p]) => sum + p, 0) / stroke.length;
    const way = stroke
      .filter((_, i) => i % 3 === 0 || i === stroke.length - 1)
      .map(([x, y]): Point => [left + x * size, base - y * size]);
    yield {
      ...usual,
      way,
      width: size * WIDTH * press,
      from: INK,
      to: INK,
      seed: draw() * 90,
      dry: 0.18,
      body: 0.4,
      wet: 0,
    };
  }
}
