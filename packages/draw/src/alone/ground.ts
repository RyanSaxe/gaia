// The ground round a thing that stands alone. Nobody sees it: it only hides what is
// built into the land, such as the foot of a wall on a slope.

import { Program } from "../gl/program.ts";
import { VERSION } from "../light/text/index.ts";
import type { Drawn, Frame } from "../view/frame.ts";
import type { Box } from "./opening.ts";

type Gl = WebGL2RenderingContext;

const TEXT = {
  label: "the ground that hides",
  vertex: `${VERSION}
uniform mat4 uViewProj;
layout(location = 0) in vec3 aAt;
void main() {
  gl_Position = uViewProj*vec4(aAt, 1.);
}
`,
  fragment: `${VERSION}
void main() {}
`,
};

export type HeightAt = (x: number, z: number) => number;

/** Meters between two heights, and past the thing. */
const STEP = 1;
const PAST = 3;

/** The ground under a box, two triangles for each square. */
function squaresUnder({ low, high }: Box, heightAt: HeightAt): Float32Array {
  const [x0, z0] = [low[0] - PAST, low[2] - PAST];
  const wide = Math.ceil((high[0] + PAST - x0) / STEP);
  const deep = Math.ceil((high[2] + PAST - z0) / STEP);
  const heights = new Float32Array((wide + 1) * (deep + 1));
  for (let k = 0; k < heights.length; k++) {
    const i = k % (wide + 1);
    const j = Math.floor(k / (wide + 1));
    heights[k] = heightAt(x0 + i * STEP, z0 + j * STEP);
  }
  const made = new Float32Array(wide * deep * 18);
  let at = 0;
  for (let j = 0; j < deep; j++) {
    for (let i = 0; i < wide; i++) {
      for (const [a, b] of CORNERS) {
        const height = heights[(j + b) * (wide + 1) + i + a] as number;
        made.set([x0 + (i + a) * STEP, height, z0 + (j + b) * STEP], at);
        at += 3;
      }
    }
  }
  return made;
}
const CORNERS = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;

export class Ground implements Drawn {
  readonly programs: readonly [Program];
  readonly #gl: Gl;
  readonly #heightAt: HeightAt;
  readonly #vao: WebGLVertexArrayObject;
  readonly #buffer: WebGLBuffer;
  #corners = 0;

  constructor(gl: Gl, heightAt: HeightAt) {
    this.#gl = gl;
    this.#heightAt = heightAt;
    this.programs = [new Program(gl, TEXT)];
    this.#buffer = gl.createBuffer();
    this.#vao = gl.createVertexArray();
    gl.bindVertexArray(this.#vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  /** Takes the ground under a box, in the place of the last. */
  lie(under: Box): void {
    const gl = this.#gl;
    const squares = squaresUnder(under, this.#heightAt);
    this.#corners = squares.length / 3;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferData(gl.ARRAY_BUFFER, squares, gl.STREAM_DRAW);
  }

  draw({ values }: Frame): void {
    const gl = this.#gl;
    this.programs[0].use(values);
    gl.bindVertexArray(this.#vao);
    gl.colorMask(false, false, false, false);
    gl.drawArrays(gl.TRIANGLES, 0, this.#corners);
    gl.colorMask(true, true, true, true);
    gl.bindVertexArray(null);
  }

  drop(): void {
    this.#gl.deleteBuffer(this.#buffer);
    this.#gl.deleteVertexArray(this.#vao);
    this.programs[0].drop();
  }
}
