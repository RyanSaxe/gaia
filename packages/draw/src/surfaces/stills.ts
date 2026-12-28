// What lies in the world's own meters and is drawn once: ground, ways, yards, water, the
// hills around, and the wood of cells.

import {
  type Ball,
  type Shapes,
  type TileSurface,
  type WaterSheet,
  ballOf,
} from "@gaia/pieces";
import type { Vec3 } from "@gaia/numbers";
import { Program } from "../gl/program.ts";
import { type Planes, isInside } from "../view/camera.ts";
import type { Frame, Slice } from "../view/frame.ts";
import type { Cell, Piece } from "../view/seen.ts";
import { Painter, shadowOn } from "./painter.ts";
import {
  type HeldShape,
  type HeldShapes,
  type Run,
  holdShapes,
  holdTile,
  levelFor,
} from "./shapes.ts";
import { AT, WATER_TEXT, depthText } from "./text/index.ts";
import { type HeldSheet, holdSheet } from "./water.ts";

type Gl = WebGL2RenderingContext;

/** What is drawn of a piece in the world's own meters. */
export interface Still {
  readonly shapes?: Shapes;
  readonly surfaces?: readonly TileSurface[];
  readonly sheet?: WaterSheet;
  /** What all of it lies in. Without one it is drawn in full wherever the eye is, as the hills around are. */
  readonly box?: { readonly low: Vec3; readonly high: Vec3 };
}

interface Held {
  readonly shapes: readonly HeldShapes[];
  /** Those shapes that lie where more than two countries meet. */
  readonly crowded: ReadonlySet<HeldShape>;
  readonly sheet: HeldSheet | undefined;
  readonly ball: Ball | undefined;
}

/** Whether more than two countries meet in a box of the land. */
export type IsCrowded = (low: Vec3, high: Vec3) => boolean;

/** Pixels of the film that a surface may stray from what was painted. */
const STRAY = 2;
/** What hides others may be coarser, by so many CSS pixels, and is asked for up to so many meters. */
const HIDING = { stray: 8, far: 420 } as const;

/** Meters that a ball is wider than what is in it. */
const SPARE = 2;

type Kinds = ReadonlySet<Piece["kind"]>;
/** Kinds that lie on the ground, whose colors go by the plan of the countries. */
const ON_PLAN: Kinds = new Set(["tile", "cover", "square", "woods", "hills"]);
/** Kinds that are large enough to hide others. */
const HIDES: Kinds = new Set(["square", "woods", "hills"]);

/** The name of a cell's wood. */
const cellName = ({ i, j }: Pick<Cell, "i" | "j">): string => `cell ${i},${j}`;

/** Meters from a place to the nearest that a ball may be. */
const awayFrom = ([x, y, z, r]: Ball, [ex, ey, ez]: Vec3): number =>
  Math.max(0.1, Math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2) - r);

const byName = (a: Piece, b: Piece): number =>
  a.name.localeCompare(b.name, "en", { numeric: true });

const isLast = ({ kind }: Piece): boolean =>
  kind === "water" || kind === "hills";

const isSeen = (planes: Planes, ball: Ball | undefined): boolean => {
  if (ball === undefined) return true;
  const [x, y, z, radius] = ball;
  return isInside(planes, x, y, z, radius);
};

export class Stills {
  readonly #gl: Gl;
  readonly #isCrowded: IsCrowded;
  readonly #held = new Map<string, Held>();
  readonly #painter: Painter;
  readonly #water: Program;
  readonly #depth: Program;

  constructor(gl: Gl, isCrowded: IsCrowded) {
    this.#gl = gl;
    this.#isCrowded = isCrowded;
    this.#painter = new Painter(gl, "land", ["given", "four"]);
    this.#water = new Program(gl, WATER_TEXT);
    this.#depth = new Program(gl, depthText("land"));
  }

  get programs(): readonly Program[] {
    return [...this.#painter.programs, this.#water, this.#depth];
  }

  get parting(): readonly Program[] {
    return this.#painter.parting;
  }

  hold(name: string, { shapes, surfaces, sheet, box }: Still): number {
    const gl = this.#gl;
    const own = [
      ...(shapes ? [holdShapes(gl, shapes, { hasStands: false })] : []),
      ...(surfaces ? [holdTile(gl, surfaces)] : []),
    ];
    const water = sheet && holdSheet(gl, sheet);
    const all = own.flatMap(({ levels }) => levels.flatMap((l) => l.shapes));
    const crowded = new Set(all.filter((shape) => this.#meets(shape)));
    this.#held.set(name, {
      shapes: own,
      crowded,
      sheet: water,
      ball: box && ballOf(box, SPARE),
    });
    return own.reduce((n, { bytes }) => n + bytes, water?.bytes ?? 0);
  }

  #meets({ ball: [x, y, z, r] }: HeldShape): boolean {
    return this.#isCrowded([x - r, y - r, z - r], [x + r, y + r, z + r]);
  }

  release(name: string): void {
    const held = this.#held.get(name);
    for (const shapes of held?.shapes ?? []) shapes.drop();
    held?.sheet?.drop();
    this.#held.delete(name);
  }

  draw(frame: Frame): void {
    const { shaded, seen } = frame;
    this.#gl.vertexAttrib1f(AT.flex, 0);
    this.#painter.begin();
    const drawPiece = ({ name, kind, edge }: Piece): void => {
      const held = this.#held.get(name);
      const isShaded = held?.ball === undefined || edge < shaded;
      if (held) this.#draw(frame, held, isShaded, ON_PLAN.has(kind));
    };
    const { pieces, cells } = seen;
    for (const piece of pieces) if (!isLast(piece)) drawPiece(piece);
    for (const cell of cells) {
      const wood = cell.isEarly ? undefined : this.#held.get(cellName(cell));
      if (wood) this.#draw(frame, wood, cell.edge < shaded, false);
    }
    // Where a brook runs into a lake two sheets lie on each other, and the later one is seen. So their order never goes by where the eye is.
    const waters = pieces.filter(({ kind }) => kind === "water");
    for (const piece of waters.toSorted(byName)) drawPiece(piece);
    for (const piece of pieces) if (piece.kind === "hills") drawPiece(piece);
  }

  #draw(
    frame: Frame,
    { shapes, crowded, sheet, ball }: Held,
    isShaded: boolean,
    isOnPlan: boolean,
  ): void {
    const gl = this.#gl;
    const { camera, from, planes, values, isOfParts } = frame;
    const allowed = ball ? (STRAY * awayFrom(ball, from)) / camera.pixels : 0;
    if (sheet) this.#drawSheet(frame, sheet, isShaded);
    for (const own of shapes) {
      for (const shape of levelFor(own, allowed)?.shapes ?? []) {
        if (!isSeen(planes, shape.ball)) continue;
        const countries = isOnPlan && crowded.has(shape) ? "four" : "given";
        const drawing = { values, isShaded, isOfParts };
        this.#painter.prepare(shape, drawing, { countries });
        gl.vertexAttrib3f(AT.palettes, ...shape.palette);
        this.#drawRun(shape);
      }
    }
  }

  #drawRun({ vao, mode, count, type, first }: Run): void {
    this.#gl.bindVertexArray(vao);
    this.#gl.drawElements(mode, count, type, first);
  }

  /** Water is a part of nothing. */
  #drawSheet(
    { values, isOfParts }: Frame,
    sheet: HeldSheet,
    isShaded: boolean,
  ): void {
    if (isOfParts) return;
    const gl = this.#gl;
    this.#painter.begin();
    this.#water.use(values);
    this.#water.set("uShadowOn", shadowOn(isShaded));
    this.#water.set("uPalette", sheet.palette);
    // Only where somebody walks are there rings.
    if (values["uRings"] === undefined) this.#water.set("uRings", 0);
    gl.bindVertexArray(sheet.vao);
    gl.drawElements(gl.TRIANGLES, sheet.count, sheet.type, 0);
  }

  hide(frame: Frame): void {
    this.#gl.vertexAttrib1f(AT.flex, 0);
    this.#depth.use(frame.values);
    for (const { name, kind } of frame.seen.pieces) {
      const held = HIDES.has(kind) ? this.#held.get(name) : undefined;
      if (held) this.#hide(frame, held);
    }
  }

  #hide({ camera, from, planes }: Frame, { shapes, ball }: Held): void {
    const pixels = camera.pixels / camera.lens.fine;
    const away = ball ? awayFrom(ball, from) : 0;
    if (away > HIDING.far) return;
    for (const own of shapes) {
      const level = levelFor(own, (HIDING.stray * away) / pixels);
      for (const run of level?.runs ?? []) {
        if (isSeen(planes, run.ball)) this.#drawRun(run);
      }
    }
  }

  cast({ seen, values }: Slice): void {
    this.#gl.vertexAttrib1f(AT.flex, 0);
    this.#depth.use(values);
    for (const { name } of seen.pieces) {
      for (const { casting } of this.#held.get(name)?.shapes ?? []) {
        for (const run of casting) this.#drawRun(run);
      }
    }
  }

  drop(): void {
    for (const name of this.#held.keys()) this.release(name);
    const all = [...this.programs, ...this.parting];
    for (const program of all) program.drop();
  }
}
