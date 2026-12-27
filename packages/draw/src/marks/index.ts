// Draws every stroke that is no surface: the leaves of a crown, the blades of the
// ground, tiles and stones, and the soft washes over them.

import type { Bag } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import type {
  CellClumps,
  ClumpSet,
  Look as Packed,
  PackedMarks,
  UsedClumps,
} from "@gaia/pieces";
import { Program, type Values } from "../gl/program.ts";
import { UNITS } from "../gl/units.ts";
import { earlyFrom } from "../seen/takeover.ts";
import type { Camera } from "../view/camera.ts";
import type { Drawn, Frame, Slice } from "../view/frame.ts";
import type { Cell, Piece } from "../view/seen.ts";
import type { Look } from "./bags.ts";
import { brushesOn } from "./brushes/sheet.ts";
import { type Call, squaresOn } from "./chip/calls.ts";
import { PartMarks } from "./parts/index.ts";
import type { Moment } from "./parts/kept.ts";
import { WIDE as PARTS_WIDE } from "./parts/library.ts";
import { type Country, type Patch, countryOf } from "./patch.ts";
import { PlainMarks, bagsOfCell } from "./plain/index.ts";
import { type Sizes, joinsOf, sizesOf } from "./sizes.ts";
import { type Sort, type Touch, textOf } from "./text/index.ts";

type Gl = WebGL2RenderingContext;

/** What is drawn of a build at each of its stands. */
export interface Thing {
  readonly kind: string;
  readonly radius: number;
  readonly height: number;
  /** The height up to which it leans with its slope, if it does not do so as a whole. */
  readonly drape?: number;
  readonly look: Pick<Packed, "bags" | "placements">;
}

/** What is drawn of a piece in the world's own meters. */
export interface Still {
  readonly look: Pick<Packed, "bags" | "high" | "low" | "placements">;
  /** The colors of the land it lies on. Without them its marks have the first palette. */
  readonly patch?: Patch;
}

/** What stands for all that is in a cell of the land. */
export interface Joined {
  readonly bags: Partial<Record<Bag, PackedMarks>>;
  readonly clumps?: CellClumps;
  readonly patch: Patch;
  /** What all of it lies in. */
  readonly low: Vec3;
  readonly high: Vec3;
}

/** Whether more than two countries meet in a box of the land. */
type IsCrowded = (low: Vec3, high: Vec3) => boolean;

/** Clumps of a build: those that cells use from some distance on, or those that it is drawn by itself. */
export type Range = "fine" | "coarse" | "own";

/** Under these names `release` gives back what was held. A thing and a piece have the names they came with. */
export const nearName = (build: string): string => `near ${build}`;
export const clumpsName = (build: string, range: Range): string =>
  `${range} ${build}`;
export const cellName = ({ i, j }: Pick<Cell, "i" | "j">): string =>
  `cell ${i},${j}`;
export const fineName = ({ i, j }: Pick<Cell, "i" | "j">): string =>
  `fine ${i},${j}`;

/** Leans as a whole. */
const NO_DRAPE = 1000;
/** Meters from which a tree is drawn by its clumps. Petals are smaller than the marks of a clump, so a tree in blossom keeps its own for longer. */
const CLUMPS_FROM = { usual: 60, blossom: 90 } as const;
const clumpsFrom = (build: string): number =>
  build.includes("species=blossom") ? CLUMPS_FROM.blossom : CLUMPS_FROM.usual;

/** The least half size of a mark in a clump, in pixels. */
const LEAST_OF_CLUMP = 1;

/** Pieces that all others lie on. */
const GROUND: ReadonlySet<Piece["kind"]> = new Set([
  "square",
  "woods",
  "hills",
]);

/** Which program draws a call. */
const keyOf = (sort: Sort, { look, isSmall }: Call): string =>
  `${sort} ${look.isSoft} ${look.isBlade} ${isSmall}`;

const TOUCHES: readonly (readonly [Sort, Touch])[] = [
  ["plain", { form: "quad" }],
  ["plain", { form: "point" }],
  ["plain", { form: "quad", isBlade: true }],
  ["plain", { form: "point", isBlade: true }],
  ["plain", { form: "quad", isSoft: true }],
  ["part", { form: "quad" }],
  ["part", { form: "point" }],
  ["part", { form: "quad", isBlade: true }],
  ["part", { form: "point", isBlade: true }],
  ["part", { form: "quad", isSoft: true }],
  ["part", { form: "point", isSoft: true }],
];

/** Pixels that a meter has where shadows are thinned: those of a film of 1,440 lines. All marks of a map are taken to lie 180 meters away. It is the same on every screen, so a shadow doesn't depend on the size of the window. */
const CAST_PIXELS = 2355;
/** The largest half of a mark there, in those pixels. */
const CAST_MOST = 400;

const programsOn = (gl: Gl): ReadonlyMap<string, Program> =>
  new Map(
    TOUCHES.map(([sort, touch]) => {
      const { form, isSoft = false, isBlade = false } = touch;
      const key = `${sort} ${isSoft} ${isBlade} ${form === "point"}`;
      return [key, new Program(gl, textOf(sort, touch))];
    }),
  );

const bindShared = (
  gl: Gl,
  name: keyof typeof UNITS,
  texture: WebGLTexture,
): void => {
  gl.activeTexture(gl.TEXTURE0 + UNITS[name]);
  gl.bindTexture(gl.TEXTURE_2D, texture);
};

export class Marks implements Drawn {
  readonly #gl: Gl;
  readonly #isCrowded: IsCrowded;
  readonly #programs: ReadonlyMap<string, Program>;
  readonly #casting: Readonly<Record<Sort, Program>>;
  #brushes: WebGLTexture | undefined;
  readonly #squares: WebGLBuffer;
  readonly #largestPoint: number;
  readonly #plain: PlainMarks;
  readonly #parts: PartMarks;
  /** How to give back what is held, by its name. */
  readonly #held = new Map<string, () => void>();
  /** The names of all pieces in the order in which they came. */
  readonly #pieces = new Set<string>();
  readonly #seen = new Map<string, Piece>();
  #sizes: Sizes | undefined;
  #rule = 0;
  // What was set last. A look has many values, and calls with the same follow each other.
  #program: Program | undefined;
  #look: Look | undefined;

  constructor(gl: Gl, isCrowded: IsCrowded) {
    this.#gl = gl;
    this.#isCrowded = isCrowded;
    this.#programs = programsOn(gl);
    this.#casting = {
      plain: new Program(gl, textOf("plain", { form: "cast" })),
      part: new Program(gl, textOf("part", { form: "cast" })),
    };
    this.#squares = squaresOn(gl);
    const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array;
    this.#largestPoint = range[1] ?? 64;
    this.#plain = new PlainMarks(gl, this.#squares);
    this.#parts = new PartMarks(gl, this.#squares);
  }

  get programs(): readonly Program[] {
    const { plain, part } = this.#casting;
    return [...this.#programs.values(), plain, part];
  }

  /** Paints the brushes that all marks are drawn with, a little at a time. Nothing can be drawn before. */
  async paintBrushes(): Promise<void> {
    this.#brushes ??= await brushesOn(this.#gl);
  }

  /** The shared parts of the whole world. They come before all that uses them. */
  holdParts(marks: Uint32Array, heads: Float32Array): number {
    return this.#parts.holdLibrary(marks, heads);
  }

  /** Marks of clumps that can still fit on the chip before reaching its limit. */
  get clumpRoom(): number {
    return this.#parts.clumpRoom;
  }

  /** Makes sure that so many more marks of clumps fit without the chip having to copy those that are there, which could cost a picture. */
  makeRoom(marks: number): void {
    this.#parts.makeRoom(marks);
  }

  /** Puts a build on the chip, in the place of what had its name, and says how many bytes it takes there. */
  holdThing(build: string, { look, drape = NO_DRAPE, ...size }: Thing): number {
    this.release(build);
    const [plain, parts] = [this.#plain, this.#parts];
    const form = { ...size, drape, clumpsFrom: clumpsFrom(build) };
    let bytes = plain.holdThing(build, form, look.bags);
    if (look.placements) {
      bytes += parts.holdThing(build, form, look.placements);
    }
    this.#held.set(build, () => {
      plain.releaseThing(build);
      parts.releaseThing(build);
    });
    return bytes;
  }

  /** The marks of a tree as they were painted, which are only wanted close to it. */
  holdNear(build: string, bags: Packed["bags"]): number {
    const name = nearName(build);
    this.release(name);
    this.#held.set(name, () => this.#plain.releaseNear(build));
    return this.#plain.holdNear(build, bags);
  }

  /** Clumps of a build. Those of its own come with their `uses`. */
  holdClumps(
    build: string,
    range: Range,
    { uses, ...set }: ClumpSet & { readonly uses?: UsedClumps },
  ): number {
    const name = clumpsName(build, range);
    this.release(name);
    const parts = this.#parts;
    const bytes = parts.holdSet(name, set);
    const own = uses ? parts.holdOwn(build, uses, name) : 0;
    this.#held.set(name, () => {
      if (uses) parts.releaseOwn(build);
      parts.releaseSet(name);
    });
    return bytes + own;
  }

  holdPiece(name: string, { look, patch }: Still): number {
    this.release(name);
    const { bags, placements, low, high } = look;
    const country = patch && this.#countryOf(patch, low, high);
    const [plain, parts] = [this.#plain, this.#parts];
    let bytes = plain.holdPiece(name, bags, country);
    if (placements) bytes += parts.holdPiece(name, placements, country);
    this.#pieces.add(name);
    this.#held.set(name, () => {
      this.#pieces.delete(name);
      plain.releasePiece(name);
      parts.releasePiece(name);
    });
    return bytes;
  }

  #countryOf(patch: Patch, low: Vec3, high: Vec3): Country {
    return countryOf(patch, this.#isCrowded(low, high));
  }

  /** What stands for a cell, with its coarse clumps. The sets of the builds it names have to be there, or it throws before anything has changed. */
  holdCell(cell: Pick<Cell, "i" | "j">, joined: Joined): number {
    const { bags, clumps, patch, low, high } = joined;
    const [plain, parts] = [this.#plain, this.#parts];
    const name = cellName(cell);
    const release = (): void => {
      plain.releasePiece(name);
      parts.releaseCell(name);
    };
    const isCrowded = this.#isCrowded(low, high);
    const list = clumps && this.#holdList(name, clumps, "coarse", isCrowded);
    if (!list) this.release(name);
    const country = countryOf(patch, isCrowded);
    this.#held.set(name, release);
    return (list ?? 0) + plain.holdPiece(name, bagsOfCell(bags), country);
  }

  /** The clumps of a cell with finer marks, which it is drawn with instead while they are there. */
  holdFine(
    cell: Pick<Cell, "i" | "j">,
    clumps: CellClumps,
    { low, high }: Pick<Joined, "high" | "low">,
  ): number {
    const name = fineName(cell);
    const isCrowded = this.#isCrowded(low, high);
    const bytes = this.#holdList(name, clumps, "fine", isCrowded);
    this.#held.set(name, () => this.#parts.releaseCell(name));
    return bytes;
  }

  /** The clumps of a cell, in the place of those that had its name. */
  #holdList(
    name: string,
    { builds, own, placements, follows }: CellClumps,
    range: Range,
    isCrowded: boolean,
  ): number {
    const sets = builds.map((build) => clumpsName(build, range));
    this.#parts.expectSets(sets);
    this.release(name);
    const uses = { placements, follows };
    return this.#parts.holdCell(
      name,
      uses,
      { sets, ...(own && { own }) },
      isCrowded,
    );
  }

  /** Draws the pieces in this order from now on, as if they had come in it. Those that aren't named come last. */
  arrange(names: readonly string[]): void {
    const all = new Set([...names, ...this.#pieces]);
    const there = [...all].filter((name) => this.#pieces.has(name));
    this.#pieces.clear();
    for (const name of there) this.#pieces.add(name);
  }

  /** Gives back what lies on the chip under a name. */
  release(name: string): void {
    this.#held.get(name)?.();
    this.#held.delete(name);
  }

  /** The sizes for a picture. While they are the same, marks may stay as they were chosen. */
  #sizesFor(camera: Camera): Sizes {
    const sizes = sizesOf(camera, this.#largestPoint);
    const was = this.#sizes;
    if (was?.film === sizes.film && was.fine === sizes.fine) return was;
    this.#rule++;
    this.#sizes = sizes;
    return sizes;
  }

  /** Adds pieces in the order in which they came, first those of the ground. Their soft marks lie on each other where two pieces meet, so an order that went by the eye would be seen to change while one walks. */
  #addPieces(seen: readonly Piece[], add: (piece: Piece) => void): void {
    this.#seen.clear();
    for (const piece of seen) this.#seen.set(piece.name, piece);
    for (const isGround of [true, false]) {
      for (const name of this.#pieces) {
        const piece = this.#seen.get(name);
        if (piece && GROUND.has(piece.kind) === isGround) add(piece);
      }
    }
  }

  #gather(frame: Frame): void {
    const { camera, seen, planes, from, shaded } = frame;
    const sizes = this.#sizesFor(camera);
    const now: Moment = { rule: this.#rule, eye: from, shaded, sizes };
    const early = earlyFrom(camera);
    const [plain, parts] = [this.#plain, this.#parts];
    plain.begin();
    parts.begin(planes);
    this.#addPieces(seen.pieces, (piece) => {
      plain.addPiece(frame, sizes, piece);
    });
    if (frame.isBare) return;
    for (const [groups, isFar] of [
      [seen.near, false],
      [seen.far, true],
    ] as const) {
      for (const group of groups) {
        plain.addThings(frame, sizes, group, isFar);
        parts.addThings(now, seen.stands, group, {
          isFar,
          early,
          hasNear: frame.hasNear,
        });
      }
    }
    this.#addPieces(seen.pieces, (piece) => {
      parts.addPiece(now, piece, early);
    });
    for (const cell of seen.cells) {
      const name = cellName(cell);
      const fine = fineName(cell);
      const isFine = frame.hasNear && this.#held.has(fine);
      plain.addCell(frame, sizes, name, cell);
      parts.addCell(now, isFine ? fine : name, cell, early);
    }
  }

  draw(frame: Frame): void {
    const gl = this.#gl;
    this.#gather(frame);
    this.#bindBrushes();
    this.#begin();
    // The edge of a brush covers some of the samples of a pixel.
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    this.#parts.draw(false, (call) => this.#preparePart(frame, call));
    this.#plain.draw(false, (call) => this.#preparePlain(frame, call));
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }

  /** The soft marks of the picture that was drawn last. */
  blend(frame: Frame): void {
    const gl = this.#gl;
    this.#begin();
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    gl.depthMask(false);
    this.#plain.draw(true, (call) => this.#preparePlain(frame, call));
    this.#parts.draw(true, (call) => this.#preparePart(frame, call));
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  /** Draws the depth of the marks that throw a shadow. */
  cast({ seen, values }: Slice): void {
    this.#bindBrushes();
    this.#plain.cast(seen, (call) => {
      const program = this.#prepareCast(values, "plain", call);
      program.bind("uStrokeTex", this.#gl.TEXTURE_2D, call.texture);
    });
    this.#parts.cast(seen, (call) => {
      const program = this.#prepareCast(values, "part", call);
      this.#bindParts(program, call);
    });
  }

  #prepareCast(values: Values, sort: Sort, { look }: Call): Program {
    const program = this.#casting[sort];
    program.use(values);
    program.set("uPx", CAST_PIXELS);
    program.set("uGap", look.values["uGap"] as number);
    program.set("uOwn", look.values["uOwn"] as number);
    program.set("uThru", look.values["uThru"] as number);
    program.set("uMax", CAST_MOST);
    return program;
  }

  #bindBrushes(): void {
    if (!this.#brushes) throw new Error("The brushes are not painted yet.");
    bindShared(this.#gl, "uBrush", this.#brushes);
  }

  #begin(): void {
    this.#program = undefined;
    this.#look = undefined;
  }

  /** The program of a call, with all it is told of the picture and of its bag. */
  #prepare(frame: Frame, sort: Sort, call: Call): Program {
    const program = this.#programs.get(keyOf(sort, call)) as Program;
    const { look, isShaded } = call;
    const { film } = frame.camera;
    if (program !== this.#program) {
      program.use(frame.values);
      program.set("uHalfView", [film.width / 2, film.height / 2]);
    }
    if (program !== this.#program || look !== this.#look) {
      for (const name in look.values) {
        program.set(name, look.values[name] as number);
      }
      const [low, high] = look.rim[sort];
      program.set("uDryLo", low);
      program.set("uDryHi", high);
    }
    program.set("uShadowOn", isShaded ? 1 : 0.5);
    this.#program = program;
    this.#look = look;
    return program;
  }

  #preparePlain(frame: Frame, call: Call): void {
    const program = this.#prepare(frame, "plain", call);
    program.bind("uStrokeTex", this.#gl.TEXTURE_2D, call.texture);
  }

  #preparePart(frame: Frame, call: Call): void {
    const program = this.#prepare(frame, "part", call);
    const joins = joinsOf(this.#sizes as Sizes, call.look, call.isClumps);
    program.set("uPartThreshPx", joins);
    this.#bindParts(program, call);
  }

  /** Lets a program read the uses of a call, and the library that they count through. */
  #bindParts(program: Program, { isClumps, look, texture }: Call): void {
    const [marks, heads] = this.#parts.texturesFor(isClumps);
    bindShared(this.#gl, "uPartMarks", marks);
    bindShared(this.#gl, "uPartHeaders", heads);
    program.set("uLibShift", isClumps ? this.#parts.clumpsWide : PARTS_WIDE);
    program.set("uMin", isClumps ? LEAST_OF_CLUMP : look.least);
    program.bind("uPlaceTex", this.#gl.TEXTURE_2D, texture);
  }

  drop(): void {
    this.#plain.drop();
    this.#parts.drop();
    for (const program of this.programs) program.drop();
    this.#gl.deleteTexture(this.#brushes ?? null);
    this.#gl.deleteBuffer(this.#squares);
    this.#held.clear();
  }
}
