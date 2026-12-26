// The words in the start room that are painted before one sees them: the names below
// the paintings, what stands on the bare canvas, and what stands on the slate.

import type { Light } from "../arrive/room/hours.ts";
import { contrast } from "../arrive/room/words.ts";
import { AMBER, stroke } from "../board/chalk.ts";
import { contextOf, density, sheetOf } from "../board/sheet.ts";
import type { PaintSlate } from "../board/slate.ts";
import { INK, type Inked, inked } from "../board/words.ts";
import { type Framed, nameUnder } from "./walls.ts";

/** The words on the canvas are in coal. */
export const ON_CANVAS = "#4b453d";

/** Those on the wall are in the color of a wet brush, and chalk where that is too dark to be read. */
const WET: Light = [59, 70, 64];
const CHALK: Light = [222, 214, 192];
/** The wall in full light. */
const WALL: Light = [237, 230, 193];
/** How far a wet brush stands out where it is easy to read. */
const READABLE = 4.2;
/** The color of words on a part of the wall, with the light that falls there. */
export function colorOnWall(light: Light): string {
  const lit = (color: Light): Light => [
    color[0] * light[0],
    color[1] * light[1],
    color[2] * light[2],
  ];
  const wet = lit(WET);
  const own = contrast(wet, lit(WALL)) >= READABLE ? wet : CHALK;
  const hex = own.map((v) => Math.round(v).toString(16).padStart(2, "0"));
  return `#${hex.join("")}`;
}

/** Meters of wall that a name may take beside its painting. */
const BESIDE = 0.1;
/** The name of a painting. A long one is written smaller, and one that is too long even so ends in dots. */
export function nameFor(
  name: string,
  own: Framed,
  { fine, color, seed }: { fine: number; color: string; seed: number },
): Inked {
  const size = nameUnder(own).size * fine;
  const most = (own.width + 2 * own.frame + BESIDE) * fine;
  const look = { color, seed };
  const whole = inked(name, { ...look, size });
  if (whole.width <= most) return whole;
  const least = 0.7;
  const share = Math.max(least, most / whole.width);
  const letters = Math.floor((name.length * most) / (whole.width * share)) - 2;
  const text = share > least ? name : `${name.slice(0, letters)}..`;
  // The drawing takes its size as that of the others, so a smaller one says that it has theirs.
  return { ...inked(text, { ...look, size: size * share }), size };
}

/** One stroke of the brush under a word, for whoever chooses with the keyboard. */
export function markUnder(width: number, color: string): HTMLCanvasElement {
  const { canvas, g } = sheetOf(width, 8, density());
  const points = Array.from(
    { length: 20 },
    (_, i) => [4 + (i / 19) * (width - 8), 4 + Math.sin(i / 3) * 0.5] as const,
  );
  stroke(g, points, { wide: 2.6, color, seed: 6, press: 0.9 });
  return canvas;
}

const AT_REST = "github.com/";
/** What stands on the slate as long as nobody writes: how an address begins, the mark of who writes next, and a line. */
export function slateFor(
  paint: PaintSlate,
  { width, height }: Framed,
  fine: number,
): HTMLCanvasElement {
  const [wide, high] = [Math.round(width * fine), Math.round(height * fine)];
  const slate = paint(wide, high);
  const g = contextOf(slate);
  const size = 0.115 * high;
  const [left, line] = [0.085 * wide, 0.56 * high];
  const word = inked(AT_REST, { size, color: INK, seed: 9 });
  g.drawImage(word.canvas, left - word.x, line - word.y);
  const caret = left + word.width + 0.42 * size;
  const down = Array.from(
    { length: 9 },
    (_, i) => line - (1.5 - i * 0.21) * size,
  );
  stroke(
    g,
    down.map((y) => [caret, y] as const),
    {
      wide: Math.max(2, 0.14 * size),
      color: AMBER,
      seed: 4,
      press: 1,
    },
  );
  const along = Array.from(
    { length: 24 },
    (_, i) => left + (i / 23) * 0.83 * wide,
  );
  stroke(
    g,
    along.map((x) => [x, line + 0.8 * size] as const),
    {
      wide: Math.max(1.2, 0.075 * size),
      color: INK,
      seed: 3,
      press: 0.6,
    },
  );
  return slate;
}
