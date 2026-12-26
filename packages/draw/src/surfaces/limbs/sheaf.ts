// The vertex arrays that all limbs are drawn with. They hold no corners, only which
// corners make a triangle: the same few quads over and over, a block for each instance's
// list. What an instance brings is its stand and where its list lies.

import { QUADS, type Quads } from "./lists.ts";

type Gl = WebGL2RenderingContext;

/** Numbers for each instance: a stand 8, its list 3, and up to which height it leans. */
export const PER_LIMBED = 12;
const BYTES = PER_LIMBED * 4;
/** Blocks for which there are indices from the beginning. */
const LEAST = 1024;
const CORNERS = 6;

interface Sheaf {
  readonly vao: WebGLVertexArrayObject;
  readonly indices: WebGLBuffer;
  blocks: number;
}

/** Two corners a step along a strip of quads, and no quad from one block to the next. */
function quadIndex(blocks: number, quads: Quads): Uint32Array {
  const index = new Uint32Array(blocks * quads * CORNERS);
  for (let q = 0; q < blocks * quads; q++) {
    const v = q * 2 + Math.trunc(q / quads) * 2;
    index.set([v, v + 2, v + 1, v + 2, v + 3, v + 1], q * CORNERS);
  }
  return index;
}

export class Sheaves {
  readonly #gl: Gl;
  readonly #sheaves: ReadonlyMap<Quads, Sheaf>;

  constructor(gl: Gl) {
    this.#gl = gl;
    this.#sheaves = new Map(
      QUADS.map((quads) => {
        const [vao, indices] = [gl.createVertexArray(), gl.createBuffer()];
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
        for (const at of [6, 7, 8, 9]) {
          gl.enableVertexAttribArray(at);
          gl.vertexAttribDivisor(at, 1);
        }
        return [quads, { vao, indices, blocks: 0 }];
      }),
    );
    gl.bindVertexArray(null);
  }

  /** Makes sure that so many blocks can be drawn at once. */
  reach(quads: Quads, blocks: number): void {
    const sheaf = this.#sheaves.get(quads) as Sheaf;
    if (blocks <= sheaf.blocks) return;
    sheaf.blocks = Math.max(blocks, LEAST);
    const gl = this.#gl;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sheaf.indices);
    const index = quadIndex(sheaf.blocks, quads);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  }

  /** Draws some instances of the bound buffer. */
  draw(
    quads: Quads,
    blocks: number,
    { first, count }: { readonly first: number; readonly count: number },
  ): void {
    const gl = this.#gl;
    const at = first * BYTES;
    gl.bindVertexArray((this.#sheaves.get(quads) as Sheaf).vao);
    gl.vertexAttribPointer(6, 4, gl.FLOAT, false, BYTES, at);
    gl.vertexAttribPointer(7, 4, gl.FLOAT, false, BYTES, at + 16);
    gl.vertexAttribIPointer(8, 3, gl.UNSIGNED_INT, BYTES, at + 32);
    gl.vertexAttribPointer(9, 1, gl.FLOAT, false, BYTES, at + 44);
    const corners = blocks * quads * CORNERS;
    gl.drawElementsInstanced(gl.TRIANGLES, corners, gl.UNSIGNED_INT, 0, count);
  }

  drop(): void {
    for (const { vao, indices } of this.#sheaves.values()) {
      this.#gl.deleteVertexArray(vao);
      this.#gl.deleteBuffer(indices);
    }
  }
}
