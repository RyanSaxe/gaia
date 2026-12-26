// The light of lamps. One picture holds a plan of the land, whose squares name the
// lamps that reach them, and under it the lamps themselves. The lamps of a home lie
// together, so four to a square are enough.

import type { Lamp } from "@gaia/forms";
import { add, clamp, scale, turnY } from "@gaia/numbers";
import type { Stand } from "@gaia/pieces";
import { UNITS } from "../gl/units.ts";
import { bare, textureOn } from "./texture.ts";

/** A lamp where it stands in the world, and how far its light reaches. */
export type StandingLamp = readonly [
  x: number,
  y: number,
  z: number,
  reach: number,
];

/** How far a lamp reaches that doesn't say, in meters. */
const REACH = 5;

/** The lamps of a thing where they are when it stands somewhere. */
export const lampsAt = (
  lamps: readonly Lamp[],
  stand: Pick<Stand, "at" | "scale" | "yaw">,
): StandingLamp[] =>
  lamps.map(({ at, reach = REACH }) => [
    ...add(scale(turnY(at, stand.yaw), stand.scale), stand.at),
    reach * stand.scale,
  ]);

/** Meters along the side of a square, unless the land is so wide that the plan would grow too large. */
const SQUARE = 4;
const MOST = 1024;
const IN_SQUARE = 4;

/** What the shader needs to find a square: how many there are each way, and how wide they are in meters. With none no lamp is lit. */
export type LampPlan = readonly [squares: number, width: number];

interface Plan {
  readonly n: number;
  readonly step: number;
  /** For each square the numbers of its lamps, counted from 1, the one that shines strongest into it first. */
  readonly names: Float32Array;
}

function planOf(lamps: readonly StandingLamp[], size: number): Plan {
  const n = Math.min(MOST, Math.ceil(size / SQUARE));
  const step = size / n;
  const half = size / 2;
  const squareOf = (v: number): number =>
    clamp(Math.floor((v + half) / step), 0, n - 1);
  const reaching = new Map<number, { left: number; name: number }[]>();
  for (const [index, [x, , z, reach]] of lamps.entries()) {
    for (let j = squareOf(z - reach); j <= squareOf(z + reach); j++) {
      for (let i = squareOf(x - reach); i <= squareOf(x + reach); i++) {
        const [u, v] = [(i + 0.5) * step - half, (j + 0.5) * step - half];
        const left = reach - Math.hypot(u - x, v - z);
        // Its light may still reach a corner of the square, if not the middle.
        if (left <= -0.71 * step) continue;
        const square = j * n + i;
        const there = reaching.get(square) ?? [];
        there.push({ left, name: index + 1 });
        reaching.set(square, there);
      }
    }
  }
  const names = new Float32Array(n * n * IN_SQUARE);
  for (const [square, there] of reaching) {
    const strongest = there.toSorted((a, b) => b.left - a.left);
    for (const [i, { name }] of strongest.slice(0, IN_SQUARE).entries()) {
      names[square * IN_SQUARE + i] = name;
    }
  }
  return { n, step, names };
}

/** When a lamp is lit in the course of dusk, 0 to 1. Every one has its own moment. */
const momentOf = ([x, , z]: StandingLamp): number =>
  Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;

export class Lamps {
  readonly #gl: WebGL2RenderingContext;
  readonly #lamps: readonly StandingLamp[];
  readonly #plan: LampPlan;
  readonly #picture: WebGLTexture;
  /** The rows of the picture that hold the lamps, as many pixels to a row as the plan is wide. */
  readonly #rows: Float32Array;
  #lit = 0;

  /** `size` is how many meters the land measures each way. */
  constructor(
    gl: WebGL2RenderingContext,
    lamps: readonly StandingLamp[],
    size: number,
  ) {
    const { n, step, names } = planOf(lamps, size);
    const rows = Math.ceil(lamps.length / n);
    this.#gl = gl;
    this.#lamps = lamps;
    this.#plan = [n, step];
    this.#rows = new Float32Array(rows * n * 4);
    this.#picture = textureOn(gl, UNITS.uLamps, gl.TEXTURE_2D, bare(gl));
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, n, n + rows);
    const plan = [0, 0, 0, n, n] as const;
    gl.texSubImage2D(gl.TEXTURE_2D, ...plan, gl.RGBA, gl.FLOAT, names);
  }

  /** Has so many of them lit, 0 to 1. */
  light(lit: number): LampPlan {
    const [, step] = this.#plan;
    if (lit <= 0 || this.#lamps.length === 0) return [0, step];
    if (lit !== this.#lit) this.#write(lit);
    return this.#plan;
  }

  #write(lit: number): void {
    const gl = this.#gl;
    const [n] = this.#plan;
    for (const [i, lamp] of this.#lamps.entries()) {
      const [x, y, z, reach] = lamp;
      const share = clamp((lit - 0.1 - momentOf(lamp) * 0.6) / 0.3);
      this.#rows.set([x, y, z, reach * share], i * 4);
    }
    gl.activeTexture(gl.TEXTURE0 + UNITS.uLamps);
    const under = [0, 0, n, n, this.#rows.length / 4 / n] as const;
    gl.texSubImage2D(gl.TEXTURE_2D, ...under, gl.RGBA, gl.FLOAT, this.#rows);
    this.#lit = lit;
  }

  drop(): void {
    this.#gl.deleteTexture(this.#picture);
  }
}
