// The surfaces of a thing or a piece on the chip. All shapes that read one list of
// corners share a vertex array: their indices lie behind each other in one buffer, so
// that those a pass of depth alone draws together are neighbors and become one draw.

import type {
  Ball,
  Motion,
  Pool,
  Shape,
  Shapes,
  TileSurface,
} from "@gaia/pieces";
import { STAND_BYTES } from "../view/stand.ts";
import { AT } from "./text/index.ts";

type Gl = WebGL2RenderingContext;

const UP_AXIS = [0, 1, 0] as const;

export interface EncodedMotion {
  readonly kind: number;
  readonly pivot: readonly number[];
  readonly axis: readonly number[];
  readonly params: readonly [number, number, number, number];
}

/** Encodes a `Motion` into its GPU uniform values (`uMotionKind`, `uMotionPivot`, `uMotionAxis`, `uMotionParams`). */
export function encodeMotion(motion: Motion): EncodedMotion {
  const phase = motion.phase ?? 0;
  if (motion.kind === "spin") {
    return {
      kind: 1,
      pivot: motion.pivot,
      axis: motion.axis,
      params: [motion.speed, 0, 0, phase],
    };
  }
  if (motion.kind === "bob") {
    return {
      kind: 2,
      pivot: motion.pivot,
      axis: UP_AXIS,
      params: [motion.speed ?? 1.35, motion.amp, motion.roll ?? 0.045, phase],
    };
  }
  return {
    kind: 3,
    pivot: motion.pivot,
    axis: motion.axis,
    params: [motion.speed ?? 1.2, motion.amp, 0, phase],
  };
}

const sameList = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

function sameMotion(a: Motion | undefined, b: Motion | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  const ea = encodeMotion(a);
  const eb = encodeMotion(b);
  return (
    ea.kind === eb.kind &&
    sameList(ea.pivot, eb.pivot) &&
    sameList(ea.axis, eb.axis) &&
    sameList(ea.params, eb.params)
  );
}

/** A stretch of indices. */
export interface Run {
  readonly vao: WebGLVertexArrayObject;
  readonly mode: GLenum;
  readonly type: GLenum;
  /** In bytes. */
  readonly first: number;
  readonly count: number;
  /** What it lies in. Stretches that were joined don't tell. */
  readonly ball?: Ball;
  /** Optional local-space GPU rigid motion shared by every corner in this run. */
  readonly motion?: Motion;
}

export interface HeldShape extends Run {
  readonly ball: Ball;
  readonly patch: number;
  readonly rough: number;
  readonly second: number;
  /** Four ramps that its corners mix. */
  readonly rows?: readonly number[];
  /** Four numbers for each style of a draw that holds several, as the shader takes them. */
  readonly styles?: readonly number[];
  readonly palette: readonly [first: number, second: number, share: number];
}

/** One complete shape of the thing. */
interface Level {
  /** How far it strays from what was painted, in meters. */
  readonly error: number;
  readonly shapes: readonly HeldShape[];
  /** The same with nothing said but its form. */
  readonly runs: readonly Run[];
}

export interface HeldShapes {
  /** The coarsest comes first. */
  readonly levels: readonly Level[];
  /** What throws a shadow. */
  readonly casting: readonly Run[];
  readonly bytes: number;
  drop(): void;
}

/** What a vertex array takes the numbers from that are the same for all its corners. Such an attribute goes on after so many things, so never. */
const ONCE = 0x3f_ff_ff_ff;
const FLOAT = 4;
/** Wood whose corners were put together for afar strays so far, though its shape doesn't say so. */
const AFAR = 0.14;
/** Paint that lies in no country. */
const NOWHERE = [0, 0, 0] as const;

const strayOf = ({ error, range }: Shape): number =>
  error ?? (range === "afar" ? AFAR : 0);

/** How the numbers of an attribute lie in a buffer, in bytes. */
interface Layout {
  readonly stride: number;
  readonly from: number;
  /** Whether its whole numbers stand for shares of 1. */
  readonly isShare?: boolean;
}

/** Makes buffers and vertex arrays, and gives them back together. */
class Making {
  readonly #gl: Gl;
  readonly #buffers: WebGLBuffer[] = [];
  readonly #arrays: WebGLVertexArrayObject[] = [];
  bytes = 0;

  constructor(gl: Gl) {
    this.#gl = gl;
  }

  array(): WebGLVertexArrayObject {
    const vao = this.#gl.createVertexArray();
    this.#arrays.push(vao);
    this.#gl.bindVertexArray(vao);
    return vao;
  }

  /** Leaves the new buffer bound. */
  buffer(target: GLenum, data: ArrayBufferView): WebGLBuffer {
    const gl = this.#gl;
    const buffer = gl.createBuffer();
    this.#buffers.push(buffer);
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    this.bytes += data.byteLength;
    return buffer;
  }

  /** Tells the bound vertex array where the bound buffer has an attribute. */
  attribute(at: number, size: number, type: GLenum, layout: Layout): void {
    const { stride, from, isShare = false } = layout;
    this.#gl.enableVertexAttribArray(at);
    this.#gl.vertexAttribPointer(at, size, type, isShare, stride, from);
  }

  readonly drop = (): void => {
    for (const vao of this.#arrays) this.#gl.deleteVertexArray(vao);
    for (const buffer of this.#buffers) this.#gl.deleteBuffer(buffer);
  };
}

/** A list of corners in a vertex array. */
function bindPool(
  gl: Gl,
  making: Making,
  pool: Pool,
  buffers: { readonly corners: WebGLBuffer; readonly box: WebGLBuffer },
): void {
  const { stride, hasShare, hasPalettes, hasFlex } = pool;
  const palettesAt = hasShare ? 16 : 12;
  const flexAt = hasPalettes ? palettesAt + 4 : palettesAt;
  const byte = (
    at: number,
    size: number,
    from: number,
    isShare: boolean,
  ): void =>
    making.attribute(at, size, gl.UNSIGNED_BYTE, { stride, from, isShare });
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.corners);
  making.attribute(AT.place, 3, gl.UNSIGNED_SHORT, { stride, from: 0 });
  making.attribute(AT.way, 4, gl.BYTE, { stride, from: 4, isShare: true });
  byte(AT.paint, 4, 8, true);
  if (hasShare) byte(AT.share, 4, 12, true);
  if (hasPalettes) byte(AT.palettes, 3, palettesAt, false);
  if (hasFlex) byte(AT.flex, 1, flexAt, true);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.box);
  for (const [i, at] of [AT.fit, AT.range].entries()) {
    const from = i * 4 * FLOAT;
    making.attribute(at, 4, gl.FLOAT, { stride: 8 * FLOAT, from });
    gl.vertexAttribDivisor(at, ONCE);
  }
}

const boxOf = ({ low, step, up, tone }: Pool): Float32Array =>
  Float32Array.of(...low, step, tone.low, 1, up / step, tone.span);

/** The place of a shape in the buffer that it shares. */
interface Laid {
  readonly shape: Shape;
  readonly first: number;
}

/** Lays the indices of shapes behind each other: first by how they run, then by how far they stray, and those that throw no shadow last. */
function laidOut(shapes: readonly Shape[]): {
  readonly index: Uint16Array | Uint32Array;
  readonly laid: readonly Laid[];
} {
  const order = shapes.toSorted(
    (a, b) =>
      Number(a.isStrip) - Number(b.isStrip) ||
      strayOf(a) - strayOf(b) ||
      Number(b.style.cast) - Number(a.style.cast),
  );
  // Strips are parted by the largest number that an index can be.
  const strips = order.filter(({ isStrip }) => isStrip).length;
  const length = order.reduce(
    (sum, { index }) => sum + index.length,
    Math.max(0, strips - 1),
  );
  const isShort = order[0]?.index instanceof Uint16Array;
  const index = isShort ? new Uint16Array(length) : new Uint32Array(length);
  let at = 0;
  const laid = order.map((shape, i) => {
    if (shape.isStrip && order[i - 1]?.isStrip) {
      index[at++] = isShort ? 0xff_ff : 0xff_ff_ff_ff;
    }
    const first = at * index.BYTES_PER_ELEMENT;
    index.set(shape.index, at);
    at += shape.index.length;
    return { shape, first };
  });
  return { index, laid };
}

/** Stretches that lie behind each other in one buffer, as one. */
function joined(gl: Gl, runs: readonly Run[]): readonly Run[] {
  const made: Run[] = [];
  for (const run of runs.toSorted((a, b) => a.first - b.first)) {
    const size = run.type === gl.UNSIGNED_SHORT ? 2 : 4;
    const cut = run.mode === gl.TRIANGLE_STRIP ? size : 0;
    const i = made.findLastIndex(
      ({ vao, mode, motion }) =>
        vao === run.vao && mode === run.mode && sameMotion(motion, run.motion),
    );
    const last = made[i];
    if (last && last.first + last.count * size + cut === run.first) {
      const count = (run.first - last.first) / size + run.count;
      const { ball: _ball, ...rest } = last;
      made[i] = { ...rest, count };
    } else {
      const { vao, mode, type, first, count, ball, motion } = run;
      made.push({
        vao,
        mode,
        type,
        first,
        count,
        ...(ball && { ball }),
        ...(motion && { motion }),
      });
    }
  }
  return made;
}

function levelsOf(
  gl: Gl,
  held: readonly (readonly [error: number, shape: HeldShape])[],
): readonly Level[] {
  const errors = new Set(held.map(([error]) => error));
  return [...errors]
    .toSorted((a, b) => b - a)
    .map((error) => {
      const shapes = held.flatMap(([own, shape]) =>
        own === error ? [shape] : [],
      );
      return { error, shapes, runs: joined(gl, shapes) };
    });
}

/** The coarsest level that strays no farther than `allowed`, or the finest. */
export const levelFor = (
  { levels }: HeldShapes,
  allowed: number,
): Level | undefined =>
  levels.find(({ error }) => error <= allowed) ?? levels.at(-1);

const lookOf = ({
  style,
  styles,
  palette,
  ball,
  motion,
}: Pick<Shape, "ball" | "palette" | "style" | "styles"> & {
  readonly motion?: Motion;
}): Omit<HeldShape, Exclude<keyof Run, "ball" | "motion">> => ({
  ball,
  patch: style.patch,
  rough: style.rough,
  second: style.second,
  palette: palette ?? NOWHERE,
  ...(motion && { motion }),
  ...(style.rows && { rows: style.rows }),
  ...(styles && {
    styles: styles.flatMap(({ patch, rough, second, from }) => [
      patch,
      rough,
      second,
      from,
    ]),
  }),
});

/** Puts surfaces on the chip. Those of a thing are drawn at each of its stands. */
export function holdShapes(
  gl: Gl,
  { shapes, pools }: Shapes,
  { hasStands }: { readonly hasStands: boolean },
): HeldShapes {
  const making = new Making(gl);
  const held = new Map<Shape, HeldShape>();
  for (const [number, pool] of pools.entries()) {
    const own = shapes.filter((shape) => shape.pool === number);
    const corners = making.buffer(gl.ARRAY_BUFFER, pool.corners);
    const box = making.buffer(gl.ARRAY_BUFFER, boxOf(pool));
    for (const [Of, type] of [
      [Uint16Array, gl.UNSIGNED_SHORT],
      [Uint32Array, gl.UNSIGNED_INT],
    ] as const) {
      const alike = own.filter(({ index }) => index instanceof Of);
      if (alike.length === 0) continue;
      const vao = making.array();
      bindPool(gl, making, pool, { corners, box });
      if (hasStands) {
        for (const at of [AT.stand, AT.turn]) {
          gl.enableVertexAttribArray(at);
          gl.vertexAttribDivisor(at, 1);
        }
      }
      const { index, laid } = laidOut(alike);
      making.buffer(gl.ELEMENT_ARRAY_BUFFER, index);
      gl.bindVertexArray(null);
      for (const { shape, first } of laid) {
        held.set(shape, {
          vao,
          mode: shape.isStrip ? gl.TRIANGLE_STRIP : gl.TRIANGLES,
          type,
          first,
          count: shape.index.length,
          ...lookOf(shape),
        });
      }
    }
  }
  // Shapes are drawn in the order in which they were painted: where two faces lie exactly on each other, the later one is seen.
  const levels = levelsOf(
    gl,
    shapes.map((shape) => [strayOf(shape), held.get(shape) as HeldShape]),
  );
  // A tree that has wood for afar throws the shadow of that.
  const hasAfar = shapes.some(({ range }) => range === "afar");
  const { bytes, drop } = making;
  const cast = levelFor({ levels } as HeldShapes, hasAfar ? 1 : 0)?.error;
  const casting = shapes.flatMap((shape) =>
    shape.style.cast && strayOf(shape) === cast
      ? [held.get(shape) as HeldShape]
      : [],
  );
  return { levels, casting: joined(gl, casting), bytes, drop };
}

/** Puts the surfaces of a tile on the chip. Their corners are numbers in the world's own meters. */
export function holdTile(gl: Gl, surfaces: readonly TileSurface[]): HeldShapes {
  const making = new Making(gl);
  const held = surfaces.map((surface) => {
    const { corners, stride, index, mixes, isStrip } = surface;
    const vao = making.array();
    making.buffer(gl.ARRAY_BUFFER, corners);
    const layout = (from: number, isShare = false): Layout => ({
      stride,
      from,
      isShare,
    });
    making.attribute(AT.place, 3, gl.FLOAT, layout(0));
    making.attribute(AT.way, 4, gl.BYTE, layout(12, true));
    making.attribute(AT.paint, 4, gl.UNSIGNED_BYTE, layout(16, true));
    if (stride === 24) {
      making.attribute(AT.share, 4, gl.UNSIGNED_BYTE, layout(20, true));
    }
    if (mixes) {
      making.buffer(gl.ARRAY_BUFFER, mixes);
      making.attribute(AT.palettes, 3, gl.FLOAT, { stride: 0, from: 0 });
    }
    making.buffer(gl.ELEMENT_ARRAY_BUFFER, index);
    gl.bindVertexArray(null);
    const shape = {
      vao,
      mode: isStrip ? gl.TRIANGLE_STRIP : gl.TRIANGLES,
      type: index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT,
      first: 0,
      count: index.length,
      ...lookOf(surface),
    };
    return [surface.error, shape] as const;
  });
  const { bytes, drop } = making;
  return { levels: levelsOf(gl, held), casting: [], bytes, drop };
}

/** Points the bound vertex array at some stands of the bound buffer. */
export function pointAtStands(gl: Gl, first: number): void {
  for (const [i, at] of [AT.stand, AT.turn].entries()) {
    const from = first * STAND_BYTES + i * 4 * FLOAT;
    gl.vertexAttribPointer(at, 4, gl.FLOAT, false, STAND_BYTES, from);
  }
}
