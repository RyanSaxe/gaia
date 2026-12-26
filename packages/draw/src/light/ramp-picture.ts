// The ramps of all countries at one hour, as the picture that every color comes from.

import {
  COUNTRIES,
  type Country,
  RAMPS,
  STATES,
  STEPS,
  TABLE_BYTES,
  writeRamps,
} from "@gaia/palettes";
import { UNITS } from "../gl/units.ts";
import { smoothly, textureOn } from "./texture.ts";

/** A country is renewed at once when it shows an hour so much off, and else when its turn comes. Hours that near differ by less than a step of any color. */
const STALE = 1 / 120;

/** A country's tables, one for each of `STATES`, and the clock they show. */
interface Shown {
  readonly tables: readonly Uint8Array[];
  clock: number;
}

const apart = (a: number, b: number): number => {
  const off = Math.abs(a - b) % 24;
  return Math.min(off, 24 - off);
};

export class RampPicture {
  readonly #gl: WebGL2RenderingContext;
  readonly #picture: WebGLTexture;
  readonly #shown: readonly Shown[];
  #turn = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.#gl = gl;
    const target = gl.TEXTURE_3D;
    this.#picture = textureOn(gl, UNITS.uPalettes, target, smoothly(gl));
    const layers = COUNTRIES.length * STATES.length;
    gl.texStorage3D(target, 1, gl.RGBA8, STEPS, RAMPS.length, layers);
    this.#shown = COUNTRIES.map(() => ({
      tables: STATES.map(() => new Uint8Array(TABLE_BYTES)),
      clock: Infinity,
    }));
  }

  /** Shows an hour. While it moves on slowly one country after another is renewed, one for each picture, unless the hour has to be `isExact`. */
  show(clock: number, isExact: boolean): void {
    this.#turn = (this.#turn + 1) % COUNTRIES.length;
    for (const [i, country] of COUNTRIES.entries()) {
      const { clock: had } = this.#shown[i] as Shown;
      const isStale = !(apart(had, clock) <= STALE);
      const isDue = isExact || i === this.#turn;
      if (isStale || (isDue && had !== clock)) {
        this.#renew(i, country, clock);
      }
    }
  }

  #renew(number: number, country: Country, clock: number): void {
    const gl = this.#gl;
    const shown = this.#shown[number] as Shown;
    shown.clock = clock;
    gl.activeTexture(gl.TEXTURE0 + UNITS.uPalettes);
    for (const [k, state] of STATES.entries()) {
      const table = shown.tables[k] as Uint8Array;
      if (!writeRamps(table, country, state, clock)) continue;
      gl.texSubImage3D(
        gl.TEXTURE_3D,
        0,
        0,
        0,
        STATES.length * number + k,
        STEPS,
        RAMPS.length,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        table,
      );
    }
  }

  /** Lays it where shaders look for it, in the place of any other. */
  bind(): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0 + UNITS.uPalettes);
    gl.bindTexture(gl.TEXTURE_3D, this.#picture);
  }

  /** The green table of a country as it is shown. */
  tableOf(country: Country): Uint8Array {
    const { tables } = this.#shown[COUNTRIES.indexOf(country)] as Shown;
    return tables[0] as Uint8Array;
  }

  drop(): void {
    this.#gl.deleteTexture(this.#picture);
  }
}
