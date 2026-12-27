// Marks of shared parts and of clumps: what of them is held, and which uses are drawn
// of what can be seen.

import type { ClumpSet, Placements, UsedClumps } from "@gaia/pieces";
import { EASE } from "../../seen/takeover.ts";
import type { Planes } from "../../view/camera.ts";
import type { Frame } from "../../view/frame.ts";
import type { Cell, Group, Piece, Seen } from "../../view/seen.ts";
import { PER_STAND, STILL } from "../../view/stand.ts";
import type { Call } from "../chip/calls.ts";
import type { Pages } from "../chip/strip.ts";
import type { Country } from "../patch.ts";
import { PartShadows } from "./cast.ts";
import { Clumps } from "./clumps.ts";
import {
  type HeldThing,
  type Standing,
  type ThingForm,
  addJoined,
  addSoft,
  addStill,
  addThing,
  isWhole,
  mayBeSoft,
  softStemOf,
} from "./forms.ts";
import { Kept, type Moment } from "./kept.ts";
import { type HeldLibrary, dropLibrary, holdLibrary } from "./library.ts";
import { PartRows } from "./rows.ts";
import {
  type HeldUses,
  bytesOfUses,
  holdClumps,
  holdParts,
  pagesOfUses,
} from "./uses.ts";

interface HeldPiece {
  readonly uses: HeldUses;
  readonly country: Country | undefined;
}

interface HeldCell {
  readonly uses: HeldUses;
  /** Where the world has its zero. It also says where more than two countries meet. */
  readonly stand: Float32Array;
}

/** What asks the map of the countries for its colors. */
const CROWDED = STILL.with(5, -1);
/** How a thing is drawn of which its cell draws all but the soft marks. */
const SOFT_ONLY = 1;

export class PartMarks {
  readonly #gl: WebGL2RenderingContext;
  readonly #pages: Pages;
  readonly #clumps: Clumps;
  readonly #rows: PartRows;
  readonly #shadows: PartShadows;
  #library: HeldLibrary | undefined;
  readonly #things = new Map<string, HeldThing>();
  /** The clumps of trees, by the name of their build. */
  readonly #own = new Map<string, HeldUses>();
  readonly #pieces = new Map<string, HeldPiece>();
  /** The lists of cells, by their names. */
  readonly #cells = new Map<string, HeldCell>();
  /** The rows of every thing, by its number in the land. */
  readonly #kept: Kept[] = [];

  constructor(gl: WebGL2RenderingContext, squares: WebGLBuffer) {
    this.#gl = gl;
    this.#pages = pagesOfUses(gl);
    this.#clumps = new Clumps(gl);
    this.#rows = new PartRows(gl, squares);
    this.#shadows = new PartShadows(gl, squares);
  }

  /** The shared parts of the whole world. They have to come before whatever uses them. */
  holdLibrary(marks: Uint32Array, heads: Float32Array): number {
    dropLibrary(this.#library);
    this.#library = holdLibrary(this.#gl, marks, heads);
    return marks.byteLength + heads.byteLength;
  }

  #holdUses(placements: Placements): HeldUses {
    if (!this.#library) throw new Error("The shared parts are not there yet.");
    return holdParts(this.#pages, placements, this.#library);
  }

  #give(uses: HeldUses | undefined): void {
    if (!uses) return;
    this.#pages.give(uses.spot);
    if (uses.table) this.#clumps.releaseTable(uses.table);
  }

  holdThing(build: string, form: ThingForm, placements: Placements): number {
    const uses = this.#holdUses(placements);
    this.#things.set(build, { ...form, uses, softStem: softStemOf(uses) });
    return bytesOfUses(uses);
  }

  releaseThing(build: string): void {
    this.#give(this.#things.get(build)?.uses);
    this.#things.delete(build);
  }

  holdPiece(name: string, placements: Placements, country?: Country): number {
    const uses = this.#holdUses(placements);
    this.#pieces.set(name, { uses, country });
    return bytesOfUses(uses);
  }

  releasePiece(name: string): void {
    this.#give(this.#pieces.get(name)?.uses);
    this.#pieces.delete(name);
  }

  holdSet(name: string, set: ClumpSet): number {
    return this.#clumps.holdSet(name, set);
  }

  releaseSet(name: string): void {
    this.#clumps.releaseSet(name);
  }

  get clumpsWide(): number {
    return this.#clumps.wide;
  }

  get clumpRoom(): number {
    return this.#clumps.roomLeft;
  }

  makeRoom(marks: number): void {
    this.#clumps.makeRoom(marks);
  }

  /** Throws if one of these sets is not there. */
  expectSets(names: readonly string[]): void {
    this.#clumps.expect(names);
  }

  /** Clumps that a tree is drawn by from some way off. They lie in a set that is there. */
  holdOwn(build: string, uses: UsedClumps, set: string): number {
    const held = this.#holdClumps(uses, [set]);
    this.#own.set(build, held);
    return bytesOfUses(held);
  }

  releaseOwn(build: string): void {
    this.#give(this.#own.get(build));
    this.#own.delete(build);
  }

  #holdClumps(
    uses: UsedClumps,
    sets: readonly string[],
    own?: ClumpSet,
  ): HeldUses {
    const table = this.#clumps.tableFor(sets, own);
    return holdClumps(this.#pages, uses, table);
  }

  holdCell(
    name: string,
    uses: UsedClumps,
    {
      sets,
      own,
    }: { readonly sets: readonly string[]; readonly own?: ClumpSet },
    isCrowded: boolean,
  ): number {
    const held = this.#holdClumps(uses, sets, own);
    this.#cells.set(name, { uses: held, stand: isCrowded ? CROWDED : STILL });
    return bytesOfUses(held);
  }

  releaseCell(name: string): void {
    this.#give(this.#cells.get(name)?.uses);
    this.#cells.delete(name);
  }

  begin(planes: Planes): void {
    this.#rows.begin(planes);
  }

  #ownOf(build: string, hasNear: boolean): HeldUses | undefined {
    return hasNear ? this.#own.get(build) : undefined;
  }

  addThings(
    now: Moment,
    stands: Float32Array,
    group: Group,
    {
      isFar,
      early,
      hasNear,
    }: { readonly isFar: boolean; readonly early: number } & Pick<
      Frame,
      "hasNear"
    >,
  ): void {
    const thing = this.#things.get(group.build);
    if (!thing) return;
    const isTaken = isWhole(thing.kind);
    if (isFar && isTaken && !mayBeSoft(thing, group, now)) return;
    const clumps = this.#ownOf(group.build, hasNear);
    // What a cell takes over all at once has soft marks left alone. Of all else it says where the cell takes over, below zero.
    const whole = isFar ? SOFT_ONLY : 0;
    for (let i = 0; i < group.count; i++) {
      const shared = group.shared[i] === 1 ? -early : 0;
      const kept = (this.#kept[group.things[i] as number] ??= new Kept());
      const at = (group.first + i) * PER_STAND;
      const how = isTaken ? whole : shared;
      this.#addStand(now, kept, { thing, stands, at }, clumps, how);
    }
  }

  #addStand(
    now: Moment,
    kept: Kept,
    standing: Standing,
    clumps: HeldUses | undefined,
    how: number,
  ): void {
    const { thing, stands, at } = standing;
    const { uses } = thing;
    const rows = this.#rows;
    if (!rows.holds(kept, now, stands, at, uses, clumps, how)) {
      const chooser = rows.open(kept, now, stands, at, uses, clumps, how);
      if (how === SOFT_ONLY) addSoft(chooser, now, standing);
      else addThing(chooser, now, standing, clumps, how);
      rows.close(kept);
    }
    rows.place(kept);
  }

  addPiece(now: Moment, piece: Piece, early: number): void {
    const held = this.#pieces.get(piece.name);
    const away = Math.max(0, piece.edge);
    if (!held || (piece.isShared && away > early * EASE.to)) return;
    const { uses, country } = held;
    const isCover = piece.kind === "cover";
    const cut = piece.isShared && !isCover ? -early : 0;
    const how = isCover ? 1 : cut;
    const rows = this.#rows;
    for (const run of uses.runs) {
      const { kept } = run;
      if (!rows.holds(kept, now, STILL, 0, uses, country, how)) {
        const chooser = rows.open(kept, now, STILL, 0, uses, country, how);
        addStill(chooser, now, { uses, run, country, away, isCover, cut });
        rows.close(kept);
      }
      rows.place(kept);
    }
  }

  /** The marks that stand for all that is in a cell. Before it is drawn as a whole, only those that take over by distance are drawn. */
  addCell(now: Moment, name: string, cell: Cell, early: number): void {
    const held = this.#cells.get(name);
    if (!held) return;
    const { uses, stand } = held;
    const rows = this.#rows;
    // What lies in it is reckoned from another distance once it is whole.
    const how = Number(cell.isEarly);
    for (const run of uses.runs) {
      const { kept, isFollowing } = run;
      if (cell.isEarly && !isFollowing) continue;
      if (!rows.holds(kept, now, stand, 0, uses, undefined, how)) {
        const chooser = rows.open(kept, now, stand, 0, uses, undefined, how);
        addJoined(chooser, now, { uses, run, stand }, cell, early);
        rows.close(kept);
      }
      rows.place(kept);
    }
  }

  /** The pictures that hold the marks and the heads of parts, or of clumps. */
  texturesFor(isClumps: boolean): readonly [WebGLTexture, WebGLTexture] {
    if (isClumps) return this.#clumps.textures;
    if (!this.#library) throw new Error("The shared parts are not there yet.");
    const [marks, heads] = this.#library.pictures;
    return [marks.texture, heads.texture];
  }

  draw(isSoft: boolean, prepare: (call: Call) => void): void {
    this.#rows.draw(isSoft, prepare);
  }

  /** Draws the shadows of things and of pieces, which are all in reach of the map. */
  cast({ near, pieces, stands }: Seen, prepare: (call: Call) => void): void {
    const shadows = this.#shadows;
    shadows.begin();
    for (const group of near) {
      const thing = this.#things.get(group.build);
      if (thing) shadows.addThings(thing.uses, thing.drape, stands, group);
    }
    for (const { name } of pieces) {
      const piece = this.#pieces.get(name);
      if (piece) shadows.addStill(piece.uses);
    }
    shadows.draw(prepare);
  }

  drop(): void {
    this.#shadows.drop();
    dropLibrary(this.#library);
    this.#rows.drop();
    this.#pages.drop();
    this.#clumps.drop();
  }
}
