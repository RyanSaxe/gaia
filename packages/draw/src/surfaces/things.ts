// Builds, drawn at each of their stands: walls, roofs, stones, and the wood of trees.

import type { Shapes } from "@gaia/pieces";
import { Program } from "../gl/program.ts";
import type { Frame, Slice } from "../view/frame.ts";
import type { Group } from "../view/seen.ts";
import { Painter, Told, tellMotion } from "./painter.ts";
import {
  type HeldShapes,
  type Run,
  holdShapes,
  levelFor,
  pointAtStands,
} from "./shapes.ts";
import { AT, depthText } from "./text/index.ts";

type Gl = WebGL2RenderingContext;

/** The surfaces of a build. */
export interface Thing {
  readonly look: Shapes;
  readonly radius: number;
  /** The height up to which it leans with its slope, if it does not do so as a whole. */
  readonly drape?: number;
}

/** A height that nothing reaches. */
export const AS_A_WHOLE = 1000;

interface Held {
  readonly shapes: HeldShapes;
  readonly radius: number;
  readonly drape: number;
}

/** CSS pixels that a surface may stray from what was painted. */
const STRAY = 2;
/** A thing smaller than so many CSS pixels is not drawn. */
const LEAST = 2;
/** What hides others is larger: two cells of the picture of depths at least, and so many meters from its middle. */
const HIDING = { least: 18, radius: 2.2 } as const;

/** Meters to the nearest of a group, and how many CSS pixels wide its largest is there. */
function sizeOf(
  { camera }: Frame,
  { nearest, largest }: Group,
  { radius }: Held,
): { readonly away: number; readonly wide: number; readonly stray: number } {
  const pixels = camera.pixels / camera.lens.fine;
  const reach = radius * largest;
  const away = Math.max(1, nearest - reach - 2);
  return {
    away,
    wide: (2 * reach * pixels) / away,
    stray: (STRAY * away) / pixels / largest,
  };
}

export class Things {
  readonly #gl: Gl;
  readonly #held = new Map<string, Held>();
  readonly #painter: Painter;
  readonly #depth: Program;
  readonly #depthTold: Told;

  constructor(gl: Gl) {
    this.#gl = gl;
    this.#painter = new Painter(gl, "thing", ["given"]);
    this.#depth = new Program(gl, depthText("thing"));
    this.#depthTold = new Told(this.#depth);
  }

  get programs(): readonly Program[] {
    return [...this.#painter.programs, this.#depth];
  }

  get parting(): readonly Program[] {
    return this.#painter.parting;
  }

  hold(build: string, { look, radius, drape = AS_A_WHOLE }: Thing): number {
    const shapes = holdShapes(this.#gl, look, { hasStands: true });
    this.#held.set(build, { shapes, radius, drape });
    return shapes.bytes;
  }

  release(build: string): void {
    this.#held.get(build)?.shapes.drop();
    this.#held.delete(build);
  }

  draw(frame: Frame): void {
    const gl = this.#gl;
    const { near, far, buffer } = frame.seen;
    gl.vertexAttrib1f(AT.flex, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    this.#painter.begin();
    for (const group of near) this.#draw(frame, group);
    for (const group of far) {
      // A cell has the wood of its trees.
      if (group.kind !== "tree") this.#draw(frame, group);
    }
  }

  #draw(frame: Frame, group: Group): void {
    const held = this.#held.get(group.build);
    if (!held) return;
    const { away, wide, stray } = sizeOf(frame, group, held);
    if (wide < LEAST) return;
    const { drape } = held;
    const { values, shaded, isOfParts } = frame;
    const drawing = { values, isShaded: away < shaded, isOfParts };
    this.#drawRuns(levelFor(held.shapes, stray)?.shapes ?? [], group, (shape) =>
      this.#painter.prepare(shape, drawing, { drape }),
    );
  }

  /** Draws stretches at all stands of a group. */
  #drawRuns<Any extends Run>(
    runs: readonly Any[],
    { first, count }: Group,
    prepare: (run: Any) => void = () => {},
  ): void {
    const gl = this.#gl;
    let bound: WebGLVertexArrayObject | undefined;
    for (const run of runs) {
      prepare(run);
      if (run.vao !== bound) {
        bound = run.vao;
        gl.bindVertexArray(bound);
        pointAtStands(gl, first);
      }
      gl.drawElementsInstanced(run.mode, run.count, run.type, run.first, count);
    }
  }

  hide(frame: Frame): void {
    this.#drawDepth(frame, (group, held) => {
      const { wide, stray } = sizeOf(frame, group, held);
      const isLarge =
        held.radius * group.largest >= HIDING.radius && wide >= HIDING.least;
      return isLarge ? (levelFor(held.shapes, stray)?.runs ?? []) : [];
    });
  }

  cast(slice: Slice): void {
    this.#drawDepth(slice, (_, { shapes }) => shapes.casting);
  }

  #drawDepth(
    { seen: { near, buffer }, values }: Frame | Slice,
    runsOf: (group: Group, held: Held) => readonly Run[],
  ): void {
    const gl = this.#gl;
    gl.vertexAttrib1f(AT.flex, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    this.#depth.use(values);
    for (const group of near) {
      const held = this.#held.get(group.build);
      if (!held) continue;
      this.#depthTold.number("uDrape", held.drape);
      this.#drawRuns(runsOf(group, held), group, (run) =>
        tellMotion(this.#depthTold, run.motion),
      );
    }
  }

  drop(): void {
    for (const build of this.#held.keys()) this.release(build);
    const all = [...this.programs, ...this.parting];
    for (const program of all) program.drop();
  }
}
