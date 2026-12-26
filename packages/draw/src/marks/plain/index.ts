// Plain marks: which bags of what can be seen are drawn, with how many marks and how.

import type { PackedMarks } from "@gaia/pieces";
import type { Bag } from "@gaia/forms";
import type { Frame } from "../../view/frame.ts";
import type { Cell, Group, Piece, Seen } from "../../view/seen.ts";
import type { Look } from "../bags.ts";
import type { Pages } from "../chip/strip.ts";
import type { Country } from "../patch.ts";
import type { Sizes } from "../sizes.ts";
import {
  type Bags,
  type HeldBag,
  type RankedLevel,
  type Use,
  bytesOfBags,
  giveBags,
  holdBags,
  rowsOf,
  withNear,
} from "./bags.ts";
import { ALWAYS, FLOWERS, type Fade, type Fading, fadeOf } from "./fades.ts";
import { type Level, pagesOfMarks, shownOf } from "./level.ts";
import { HERE, type LevelRows, type Lot, MarkRows } from "./rows.ts";
import type { Call } from "../chip/calls.ts";

/** What has to be known of a build to draw its marks. */
export interface ThingSize {
  readonly kind: string;
  readonly radius: number;
  /** The height up to which it leans with its slope. */
  readonly drape: number;
}

interface HeldThing extends ThingSize {
  readonly own: readonly HeldBag[];
  /** With the finest levels, while they are there. */
  readonly all: readonly HeldBag[];
}

interface HeldPiece {
  readonly bags: readonly HeldBag[];
  readonly country: Country | undefined;
}

/** A thing smaller than so many CSS pixels is not drawn, and no bag whose usual mark is smaller than so many. */
const LEAST_THING = 2;
const LEAST_MARK = 1.1;
/** Half the size of a usual mark in a cell, in meters. */
const OF_CELL = 0.25;
/** Marks of a piece are thinned from so many meters on, and more of them further off. */
const THINNED = { from: 10, more: 16, by: 1.45 } as const;
/** The same for a cell. */
const CELL_THINNED = { more: 180, by: 1.35 } as const;

/** Pieces whose marks are sorted as blades of the ground are. */
const COVERS: ReadonlySet<Piece["kind"]> = new Set(["cover", "yard"]);

const isCrown = ({ bag }: Look): boolean => bag === "canopy" || bag === "far";

const isBuilding = (kind: string): boolean =>
  kind === "home" || kind === "landmark";

/** Things of one build that are seen together. */
interface Lots {
  readonly thing: ThingSize;
  /** The scale of the largest. */
  readonly largest: number;
  /** Meters to the farthest. */
  readonly last: number;
}

/** Where level `i` of a thing's bag fades. A bag with one level is drawn at every distance. */
function fadeIn(
  levels: readonly RankedLevel[],
  i: number,
  fading: Fading,
  kind: string,
): Fade {
  if (levels.length === 1) return kind === "flowers" ? FLOWERS : ALWAYS;
  const { rank } = levels[i] as RankedLevel;
  return fadeOf(fading, levels[i - 1]?.rank, rank, levels[i + 1]?.rank);
}

/** One lot of things in one picture. */
interface Seeing {
  readonly lot: Lot;
  /** Meters to the nearest of it. */
  readonly away: number;
  readonly isShaded: boolean;
  readonly drape: number;
  readonly country?: Country | undefined;
}

/** What a piece or a cell leans up to: it does so as a whole. */
const AS_A_WHOLE = 1000;

export class PlainMarks {
  readonly #pages: Pages;
  readonly #rows: MarkRows;
  readonly #shadows: MarkRows;
  readonly #things = new Map<string, HeldThing>();
  readonly #nears = new Map<string, readonly HeldBag[]>();
  readonly #pieces = new Map<string, HeldPiece>();

  constructor(gl: WebGL2RenderingContext, squares: WebGLBuffer) {
    this.#pages = pagesOfMarks(gl);
    this.#rows = new MarkRows(gl, squares);
    this.#shadows = new MarkRows(gl, squares);
  }

  holdThing(build: string, size: ThingSize, bags: Bags): number {
    const own = holdBags(this.#pages, bags);
    const all = withNear(own, this.#nears.get(build) ?? []);
    this.#things.set(build, { ...size, own, all });
    return bytesOfBags(own);
  }

  releaseThing(build: string): void {
    giveBags(this.#pages, this.#things.get(build)?.own ?? []);
    this.#things.delete(build);
  }

  /** The finest marks of a build. */
  holdNear(build: string, bags: Bags): number {
    const near = holdBags(this.#pages, bags);
    this.#setNear(build, near);
    return bytesOfBags(near);
  }

  releaseNear(build: string): void {
    giveBags(this.#pages, this.#nears.get(build) ?? []);
    this.#setNear(build, undefined);
  }

  #setNear(build: string, near: readonly HeldBag[] | undefined): void {
    if (near) this.#nears.set(build, near);
    else this.#nears.delete(build);
    const thing = this.#things.get(build);
    if (!thing) return;
    this.#things.set(build, { ...thing, all: withNear(thing.own, near ?? []) });
  }

  holdPiece(name: string, bags: Bags, country?: Country): number {
    const held = holdBags(this.#pages, bags);
    this.#pieces.set(name, { bags: held, country });
    return bytesOfBags(held);
  }

  releasePiece(name: string): void {
    giveBags(this.#pages, this.#pieces.get(name)?.bags ?? []);
    this.#pieces.delete(name);
  }

  begin(): void {
    this.#rows.begin();
  }

  addThings(frame: Frame, sizes: Sizes, group: Group, isFar: boolean): void {
    const thing = this.#things.get(group.build);
    if (!thing) return;
    const bags = frame.hasNear ? thing.all : thing.own;
    if (bags.length === 0) return;
    const { nearest, farthest, largest, first, count } = group;
    const reach = thing.radius * largest;
    const away = Math.max(1, nearest - reach - 2);
    if ((2 * reach * sizes.css) / away < LEAST_THING) return;
    const seeing: Seeing = {
      lot: { stands: frame.seen.stands, first, count },
      away,
      isShaded: away < frame.shaded,
      drape: thing.drape,
    };
    const last = farthest + reach + 2;
    for (const bag of bags) {
      if (bag.look.isSoft) {
        this.#addSoft(sizes, bag, isFar ? "far" : "near", seeing, largest);
      } else if (!isFar) {
        this.#addLevels(sizes, bag, seeing, { thing, largest, last });
      }
    }
  }

  /** The levels of a bag of things, each for its own distances. */
  #addLevels(
    sizes: Sizes,
    bag: HeldBag,
    seeing: Seeing,
    { thing, largest, last }: Lots,
  ): void {
    const { look, radius, levels } = bag;
    const { away, drape } = seeing;
    const usual = Math.max(0.05, radius) * largest;
    const isTiny =
      !isCrown(look) && (2 * usual * sizes.css) / away < LEAST_MARK;
    const near = away / Math.max(0.1, largest);
    const reach = near * (look.least / Math.max(1, sizes.film));
    for (let i = 0; i < levels.length; i++) {
      const level = levels[i] as RankedLevel;
      // A twig says itself when it goes.
      if (isTiny && (levels.length > 1 || level.most.stem === 0)) continue;
      const rows = rowsOf(bag, "near", i);
      if (!rows.isFor(sizes, largest)) {
        const fading = {
          radius: usual,
          pixels: sizes.css,
          isBuilding: isBuilding(thing.kind),
        };
        const fade = fadeIn(levels, i, fading, thing.kind);
        const { least } = look;
        rows.start(sizes, largest, { look, fade, drape, leave: 0, least });
      }
      const { fade } = rows.lasting;
      if (last < fade[0] || away > fade[3]) continue;
      this.#add(sizes, level, rows, seeing, shownOf(level, reach), near);
    }
  }

  /** A wash is gone once it is smaller than a pixel or so, wherever it lies. */
  #addSoft(
    sizes: Sizes,
    bag: HeldBag,
    use: Use,
    { lot, away, drape, country }: Seeing,
    largest = 1,
  ): void {
    const { look, radius, levels } = bag;
    const at = radius * largest * sizes.css;
    if (away >= at / 0.8) return;
    for (let i = 0; i < levels.length; i++) {
      const level = levels[i] as RankedLevel;
      const rows = rowsOf(bag, use, i);
      if (!rows.isFor(sizes, largest)) {
        const fade = [ALWAYS[0], ALWAYS[1], at / 1.6, at / 0.8] as const;
        const { least } = look;
        const lasting = { look, fade, drape, country, leave: 0, least };
        rows.start(sizes, largest, lasting);
      }
      this.#rows.add(level, rows, lot, level.count, true, false);
    }
  }

  /** `near` is how many meters it is to it as if it were not scaled. */
  #add(
    { film, point }: Sizes,
    level: Level,
    rows: LevelRows,
    { lot, away, isShaded }: Seeing,
    count: number,
    near: number,
  ): void {
    const largest = away > point.beyond ? point.plain : point.usual;
    const isSmall = near > 0 && (level.most.radius * film) / near <= largest;
    this.#rows.add(level, rows, lot, count, isShaded, isSmall);
  }

  addPiece(frame: Frame, sizes: Sizes, piece: Piece): void {
    const held = this.#pieces.get(piece.name);
    if (!held) return;
    const away = Math.max(0, piece.edge);
    const seeing = this.#seeingOf(frame, held, away);
    const isCover = COVERS.has(piece.kind);
    for (const bag of held.bags) {
      if (bag.look.isSoft) {
        this.#addSoft(sizes, bag, "near", seeing);
        continue;
      }
      const [level] = bag.levels;
      if (!level) continue;
      const reach = isCover
        ? (away * sizes.cover.least) / sizes.film
        : thinnedAt(piece, bag.look, sizes);
      const rows = stillRows(sizes, bag, seeing, isCover);
      this.#add(sizes, level, rows, seeing, shownOf(level, reach), away);
    }
  }

  #seeingOf(frame: Frame, { country }: HeldPiece, away: number): Seeing {
    const isShaded = away < frame.shaded;
    return { lot: HERE, away, isShaded, drape: AS_A_WHOLE, country };
  }

  addCell(frame: Frame, sizes: Sizes, name: string, cell: Cell): void {
    const held = this.#pieces.get(name);
    if (!held || cell.isEarly) return;
    const away = Math.max(1, cell.edge);
    const seeing = this.#seeingOf(frame, held, away);
    const isTiny = (2 * OF_CELL * sizes.css) / away < LEAST_MARK;
    const more = away > CELL_THINNED.more ? CELL_THINNED.by : 1;
    for (const bag of held.bags) {
      const { look, levels } = bag;
      const [level] = levels;
      if (!level || (isTiny && !isCrown(look))) continue;
      const reach = away * ((look.least * more) / Math.max(1, sizes.film));
      const rows = stillRows(sizes, bag, seeing, false);
      this.#add(sizes, level, rows, seeing, shownOf(level, reach), away);
    }
  }

  draw(isSoft: boolean, prepare: (call: Call) => void): void {
    this.#rows.draw(isSoft, prepare);
  }

  /** Draws the shadows of things and of pieces, which are all in reach of the map. */
  cast({ near, pieces, stands }: Seen, prepare: (call: Call) => void): void {
    this.#shadows.begin();
    for (const { build, first, count } of near) {
      const thing = this.#things.get(build);
      if (!thing) continue;
      const lot = { stands, first, count };
      for (const bag of thing.own) this.#addShadow(bag, lot, thing.drape);
    }
    for (const { name } of pieces) {
      for (const bag of this.#pieces.get(name)?.bags ?? []) {
        this.#addShadow(bag, HERE, AS_A_WHOLE);
      }
    }
    this.#shadows.draw(false, prepare);
  }

  /** A shadow is cast by the middle level, or by the finest that is always there. The finest marks of a tree come and go, and a shadow must not change with them. */
  #addShadow(bag: HeldBag, lot: Lot, drape: number): void {
    const { look, levels } = bag;
    const middle = levels.findIndex(({ rank }) => rank === "middle");
    const i = Math.max(0, middle);
    const level = levels[i];
    if (!look.isCast || !level) return;
    const rows = rowsOf(bag, "cast", i);
    if (!rows.isFor(this.#shadows, 1)) {
      const { least } = look;
      const lasting = { look, fade: ALWAYS, drape, leave: 0, least };
      rows.start(this.#shadows, 1, lasting);
    }
    this.#shadows.add(level, rows, lot, level.count, false, false);
  }

  drop(): void {
    this.#shadows.drop();
    this.#rows.drop();
    this.#pages.drop();
  }
}

/** The rows of the one level that a bag of a piece or of a cell has. Those of the ground leave like blades. */
function stillRows(
  sizes: Sizes,
  bag: HeldBag,
  { drape, country }: Seeing,
  isCover: boolean,
): LevelRows {
  const rows = rowsOf(bag, "near", 0);
  if (rows.isFor(sizes, 1)) return rows;
  const { look } = bag;
  const { leave, least } = isCover
    ? sizes.cover
    : { leave: 0, least: look.least };
  rows.start(sizes, 1, { look, fade: ALWAYS, drape, country, leave, least });
  return rows;
}

/** The reach that a mark of a piece needs to be seen, 0 for all of them. */
function thinnedAt(
  { middle, edge }: Piece,
  { least }: Look,
  { film }: Sizes,
): number {
  // Most of a piece lies nearer than its middle and further than its edge.
  const away = Math.max(0, middle - (middle - edge) * 0.65);
  if (away <= THINNED.from) return 0;
  const more = away > THINNED.more ? THINNED.by : 1;
  return away * ((least * more) / film);
}

/** The marks of a cell as bags of one level. */
export const bagsOfCell = (bags: Partial<Record<Bag, PackedMarks>>): Bags =>
  Object.fromEntries(
    Object.entries(bags).map(([bag, far]) => [bag, { radius: OF_CELL, far }]),
  );
