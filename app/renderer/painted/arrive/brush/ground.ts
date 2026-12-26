// The thin warm tone that was rubbed over the canvas the day before, uneven, in the
// light of the room.

import { PRIMED } from "../hand/canvas.ts";
import type { Point } from "../hand/lines.ts";
import type { Grid } from "../hand/raster.ts";
import type { Color, Stroke } from "../hand/stroke.ts";

const TINTED = 0.55;
const POINTS = 7;

export function* groundOf(
  { width, height }: Grid,
  { unit, tint, draw }: { unit: number; tint: Color; draw: () => number },
): Generator<Stroke> {
  const near = (spread: number): Color => {
    const of = (v: number, k: 0 | 1 | 2): number =>
      v * (1 + (draw() - 0.5) * spread) * tint[k] ** TINTED;
    return [of(PRIMED[0], 0), of(PRIMED[1], 1), of(PRIMED[2], 2)];
  };
  for (let y = -20 * unit; y < height + 60 * unit; y += 88 * unit) {
    for (let x = -80 * unit; x < width;) {
      const left = x;
      const length = (420 + 480 * draw()) * unit;
      const slope = (draw() - 0.5) * 0.12;
      const phase = 6 * draw();
      const way = Array.from({ length: POINTS }, (_, i): Point => {
        const far = (length * i) / (POINTS - 1);
        const sway = Math.sin(i / 2 + phase) * 14 * unit;
        return [left + far, y + sway + far * slope];
      });
      yield {
        tool: "brush",
        way,
        width: 150 * unit,
        from: near(0.06),
        to: near(0.05),
        isFlat: true,
        seed: 90 * draw(),
        dip: 0,
        on: "air",
        load: 1.1,
        dry: 0.35,
        pick: 0.3,
        body: 0.05,
        wet: 0.25,
      };
      x += length * 0.72;
    }
  }
}
