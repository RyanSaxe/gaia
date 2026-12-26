// A line to write on, a brush mark where the first letter goes, and a looking glass,
// drawn in chalk.

import { drawsFrom } from "@gaia/numbers";
import type { Context } from "./sheet.ts";

const CHALK = "239,231,212";
const AMBER = "245,204,115";
/** How often the chalk goes over a line. */
const LAYERS = 7;

interface Drawn {
  /** Where the line is, from 0 to 1, in hundredths of the picture. */
  readonly at: (t: number) => readonly [x: number, y: number];
  readonly wide: number;
  readonly color: string;
}
const LINES: readonly Drawn[] = [
  {
    at: (t) => [-37 + 50 * t, 13 + 0.7 * Math.sin(t * 5)],
    wide: 1.5,
    color: CHALK,
  },
  {
    at: (t) => [-35 + 0.4 * Math.sin(t * 3), 8.5 - 19 * t],
    wide: 2.1,
    color: AMBER,
  },
  {
    at: (t) => [
      25 + 11.5 * Math.cos(t * 6.6 - 2),
      -6 + 11.5 * Math.sin(t * 6.6 - 2),
    ],
    wide: 2.2,
    color: CHALK,
  },
  { at: (t) => [33.6 + 11 * t, 2.8 + 12 * t], wide: 3.4, color: CHALK },
];

/** `unit` is a hundredth of the picture in pixels, and its middle is at `x`, `y`. */
export function drawGlass(
  g: Context,
  unit: number,
  [x, y]: readonly [number, number],
): void {
  const draw = drawsFrom(11);
  const off = (by: number): number => (draw() - 0.5) * by * unit;
  g.lineCap = "round";
  for (const { at, wide, color } of LINES) {
    for (let layer = 0; layer < LAYERS; layer++) {
      g.strokeStyle = `rgba(${color},${0.2 + draw() * 0.16})`;
      g.lineWidth = wide * unit * (0.45 + draw() * 0.5);
      const [left, top] = [x + off(wide * 0.7), y + off(wide * 0.7)];
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const [u, v] = at(i / 40);
        g.lineTo(u * unit + left + off(0.35), v * unit + top + off(0.35));
      }
      g.stroke();
    }
  }
}
