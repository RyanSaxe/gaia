// Puts together what each spot of a picture is a part of and how it faces. One film
// tells it of the surfaces, pixel by pixel. Another, with a dye for each paint
// (`light/dyes.ts`), tells where marks lie: leaves on a wall, and what stands free.

import { dyeIn } from "../light/dyes.ts";
import { numberOf, partOfDye } from "../surfaces/parts.ts";

/** Films as bytes, four for each pixel, row by row from the lower left. */
export interface PartFilms {
  /** The number of its part, and how it faces. */
  readonly surfaces: Uint8Array;
  /** The dyes of its marks. */
  readonly marks: Uint8Array;
}

const LEAVES = numberOf("leaves");
const GROUND = numberOf("ground");
/** Up. */
const NO_FACE = [128, 255, 128] as const;

/** Counts how many pixels of one spot say the same. */
class Votes {
  readonly #counts = new Uint8Array(16);
  /** The first pixel of each part, and one more than its number. */
  readonly #first = new Uint32Array(16);

  clear(): void {
    this.#counts.fill(0);
    this.#first.fill(0);
  }

  add(part: number, pixel: number): void {
    this.#counts[part] = (this.#counts[part] as number) + 1;
    this.#first[part] ||= pixel + 1;
  }

  /** What most of them say. Where two are even, it is the one with the lower number. */
  get most(): number {
    return this.#counts.indexOf(Math.max(...this.#counts));
  }

  /** A pixel that says so. */
  firstOf(part: number): number {
    return (this.#first[part] as number) - 1;
  }
}

/** Four bytes for each spot, row by row from the upper left: its number in `PARTS`, and how it faces, each from -1 to 1 as 0 to 255. A spot is `fine` pixels wide and high. Nothing is mixed. */
export function facesOf(
  { surfaces, marks }: PartFilms,
  { width, height }: { readonly width: number; readonly height: number },
  fine: number,
): Uint8Array {
  const faces = new Uint8Array(width * height * 4);
  const [parts, built] = [new Votes(), new Votes()];
  const long = width * fine;
  for (let spot = 0; spot < width * height; spot++) {
    const x = (spot % width) * fine;
    const y = (height - 1 - Math.floor(spot / width)) * fine;
    parts.clear();
    built.clear();
    for (let k = 0; k < fine * fine; k++) {
      const pixel = (y + Math.floor(k / fine)) * long + x + (k % fine);
      const own = surfaces[pixel * 4] as number;
      if (own > 0) built.add(own, pixel);
      parts.add(partAt(own, marks, pixel), pixel);
    }
    const part = parts.most;
    if (part === 0) continue;
    faces[spot * 4] = part;
    const at = built.firstOf(built.firstOf(part) < 0 ? built.most : part);
    if (at < 0) faces.set(NO_FACE, spot * 4 + 1);
    else faces.set(surfaces.subarray(at * 4 + 1, at * 4 + 4), spot * 4 + 1);
  }
  return faces;
}

/** Leaves count wherever they lie but for the grass on a lawn. Of other marks only those that lie on no surface do. */
function partAt(own: number, marks: Uint8Array, pixel: number): number {
  const [red = 0, green = 0, blue = 0] = marks.subarray(pixel * 4);
  const mark = partOfDye(dyeIn(red / 255, green / 255, blue / 255));
  if (mark === LEAVES) return own === GROUND ? GROUND : LEAVES;
  return own || mark;
}
