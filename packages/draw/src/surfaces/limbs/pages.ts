// The words of all limbs in a few large pictures, so that many builds are one draw.
// A build takes whole rows.

import { OWN } from "../../gl/units.ts";
import { WIDTH } from "./measure.ts";

type Gl = WebGL2RenderingContext;

const ROWS = 4096;
/** Programs find pictures of their own there, and bind them before they draw. */
const [SPARE] = OWN;
/** Numbers of 32 bits in a row. */
const PER_ROW = WIDTH * 2;

interface Gap {
  readonly row: number;
  readonly rows: number;
}

interface Page {
  readonly texture: WebGLTexture;
  /** From the top down. No two touch. */
  gaps: readonly Gap[];
}

export interface Place extends Gap {
  readonly page: number;
}

/** The gaps with one more, joined with those beside it. */
function widened(gaps: readonly Gap[], freed: Gap): readonly Gap[] {
  const all = [...gaps, { row: freed.row, rows: freed.rows }];
  const made: Gap[] = [];
  for (const gap of all.toSorted((a, b) => a.row - b.row)) {
    const last = made.at(-1);
    if (last && last.row + last.rows === gap.row) {
      made[made.length - 1] = { row: last.row, rows: last.rows + gap.rows };
    } else made.push(gap);
  }
  return made;
}

export class Pages {
  readonly #gl: Gl;
  readonly #pages: Page[] = [];

  constructor(gl: Gl) {
    this.#gl = gl;
  }

  textureOf(page: number): WebGLTexture {
    return (this.#pages[page] as Page).texture;
  }

  #open(): Page {
    const gl = this.#gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32UI, WIDTH, ROWS);
    for (const how of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
      gl.texParameteri(gl.TEXTURE_2D, how, gl.NEAREST);
    }
    const page = { texture, gaps: [{ row: 0, rows: ROWS }] };
    this.#pages.push(page);
    return page;
  }

  #room(rows: number): Place {
    if (rows > ROWS) throw new Error("The limbs of a build fill no page.");
    const fits = ({ gaps }: Page): boolean =>
      gaps.some((gap) => gap.rows >= rows);
    const page = this.#pages.find(fits) ?? this.#open();
    const { row } = page.gaps.find((gap) => gap.rows >= rows) as Gap;
    page.gaps = page.gaps.flatMap((gap) => {
      if (gap.row !== row) return [gap];
      const left = gap.rows - rows;
      return left > 0 ? [{ row: row + rows, rows: left }] : [];
    });
    return { page: this.#pages.indexOf(page), row, rows };
  }

  /** Writes some lists one after another, from the start of a row on. */
  put(lists: readonly ArrayLike<number>[]): Place {
    const gl = this.#gl;
    const length = lists.reduce((sum, list) => sum + list.length, 0);
    const rows = Math.ceil(length / PER_ROW);
    const data = new Uint32Array(rows * PER_ROW);
    let at = 0;
    for (const list of lists) {
      data.set(list, at);
      at += list.length;
    }
    gl.activeTexture(gl.TEXTURE0 + SPARE);
    const place = this.#room(rows);
    gl.bindTexture(gl.TEXTURE_2D, this.textureOf(place.page));
    const { row } = place;
    const [format, type] = [gl.RG_INTEGER, gl.UNSIGNED_INT];
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, WIDTH, rows, format, type, data);
    return place;
  }

  release({ page, row, rows }: Place): void {
    const own = this.#pages[page] as Page;
    own.gaps = widened(own.gaps, { row, rows });
  }

  drop(): void {
    for (const { texture } of this.#pages) this.#gl.deleteTexture(texture);
    this.#pages.length = 0;
  }
}

/** Where a row begins, in texels. */
export const texelOf = ({ row }: Gap): number => row * WIDTH;
/** The bytes that a place takes. */
export const bytesOf = ({ rows }: Gap): number => rows * PER_ROW * 4;
