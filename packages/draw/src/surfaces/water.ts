// The sheet of a water on the chip.

import type { WaterSheet } from "@gaia/pieces";
import { AT } from "./text/index.ts";

type Gl = WebGL2RenderingContext;

export interface HeldSheet {
  readonly vao: WebGLVertexArrayObject;
  readonly type: GLenum;
  readonly count: number;
  readonly palette: number;
  readonly bytes: number;
  drop(): void;
}

export function holdSheet(gl: Gl, sheet: WaterSheet): HeldSheet {
  const { positions, depth, falling, flow, bank, index, palette } = sheet;
  const lists = [
    [AT.place, 3, positions],
    [AT.tone, 1, depth],
    [AT.mix, 1, falling],
    [AT.flow, 2, flow],
    [AT.bank, 3, bank],
  ] as const;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = lists.map(([at, size, list]) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, list, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
    return buffer;
  });
  const indices = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {
    vao,
    type: index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT,
    count: index.length,
    palette,
    bytes: lists.reduce((n, [, , l]) => n + l.byteLength, index.byteLength),
    drop: (): void => {
      gl.deleteVertexArray(vao);
      for (const buffer of [...buffers, indices]) gl.deleteBuffer(buffer);
    },
  };
}
