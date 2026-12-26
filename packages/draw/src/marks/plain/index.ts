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
  bytesOfBags,
  giveBags,
  holdBags,
  withNear,
} from "./bags.ts";
import { ALWAYS, FLOWERS, type Fade, type Fading, fadeOf } from "./fades.ts";
import { type Level, pagesOfMarks, shownOf } from "./level.ts";
import { HERE, type Lot, MarkRows } from "./rows.ts";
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
  readonly country?: Country;
}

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
    const { stands } = frame.seen;
    const seeing: Seeing = {
      lot: { stands, first, count, drape: thing.drape },
      away,
      isShaded: away < frame.shaded,
    };
    for (const bag of bags) {
      if (bag.look.isSoft) this.#addSoft(sizes, bag, seeing, largest);
      else if (!isFar) {
        const last = farthest + reach + 2;
        this.#addLevels(sizes, bag, seeing, { thing, largest, last });
      }
    }
  }

  /** The levels of a bag of things, each for its own distances. */
  #addLevels(
    sizes: Sizes,
    { look, radius, levels }: HeldBag,
    seeing: Seeing,
    { thing, largest, last }: Lots,
  ): void {
    const { away } = seeing;
    const usual = Math.max(0.05, radius) * largest;
    const isTiny =
      !isCrown(look) && (2 * usual * sizes.css) / away < LEAST_MARK;
    const near = away / Math.max(0.1, largest);
    const reach = near * (look.least / Math.max(1, sizes.film));
    const fading = {
      radius: usual,
      pixels: sizes.css,
      isBuilding: isBuilding(thing.kind),
    };
    for (const [i, level] of levels.entries()) {
      // A twig says itself when it goes.
      if (isTiny && (levels.length > 1 || level.most.stem === 0)) continue;
      const fade = fadeIn(levels, i, fading, thing.kind);
      if (last < fade[0] || away > fade[3]) continue;
      const count = shownOf(level, reach);
      this.#add(sizes, look, level, seeing, { fade, count, near });
    }
  }

  /** A wash is gone once it is smaller than a pixel or so, wherever it lies. */
  #addSoft(
    { css }: Sizes,
    { look, radius, levels }: HeldBag,
    { lot, away, country }: Seeing,
    largest = 1,
  ): void {
    const at = radius * largest * css;
    const fade: Fade = [ALWAYS[0], ALWAYS[1], at / 1.6, at / 0.8];
    if (away >= fade[3]) return;
    for (const level of levels) {
      this.#rows.add(level, lot, {
        look,
        fade,
        count: level.count,
        ...(country && { country }),
        isShaded: true,
        isSmall: false,
        leave: 0,
        least: look.least,
      });
    }
  }

  #add(
    { film, point, cover }: Sizes,
    look: Look,
    level: Level,
    { lot, away, isShaded, country }: Seeing,
    how: {
      readonly fade: Fade;
      readonly count: number;
      /** Meters to it as if it were not scaled. */
      readonly near: number;
      readonly isCover?: boolean;
    },
  ): void {
    if (how.count === 0) return;
    const { near, isCover = false, fade, count } = how;
    const largest = away > point.beyond ? point.plain : point.usual;
    this.#rows.add(level, lot, {
      look,
      fade,
      count,
      ...(country && { country }),
      isShaded,
      isSmall: near > 0 && (level.most.radius * film) / near <= largest,
      leave: isCover ? cover.leave : 0,
      least: isCover ? cover.least : look.least,
    });
  }

  addPiece(frame: Frame, sizes: Sizes, piece: Piece): void {
    const held = this.#pieces.get(piece.name);
    if (!held) return;
    const { bags, country } = held;
    const away = Math.max(0, piece.edge);
    const seeing: Seeing = {
      lot: HERE,
      away,
      isShaded: away < frame.shaded,
      ...(country && { country }),
    };
    const isCover = COVERS.has(piece.kind);
    for (const bag of bags) {
      if (bag.look.isSoft) {
        this.#addSoft(sizes, bag, seeing);
        continue;
      }
      const [level] = bag.levels;
      if (!level) continue;
      const reach = isCover
        ? (away * sizes.cover.least) / sizes.film
        : thinnedAt(piece, bag.look, sizes);
      const count = shownOf(level, reach);
      const how = { fade: ALWAYS, count, near: away, isCover };
      this.#add(sizes, bag.look, level, seeing, how);
    }
  }

  addCell(frame: Frame, sizes: Sizes, name: string, cell: Cell): void {
    const held = this.#pieces.get(name);
    if (!held || cell.isEarly) return;
    const away = Math.max(1, cell.edge);
    const seeing: Seeing = {
      lot: HERE,
      away,
      isShaded: away < frame.shaded,
      ...(held.country && { country: held.country }),
    };
    const isTiny = (2 * OF_CELL * sizes.css) / away < LEAST_MARK;
    const more = away > CELL_THINNED.more ? CELL_THINNED.by : 1;
    for (const { look, levels } of held.bags) {
      const [level] = levels;
      if (!level || (isTiny && !isCrown(look))) continue;
      const reach = away * ((look.least * more) / Math.max(1, sizes.film));
      const count = shownOf(level, reach);
      const how = { fade: ALWAYS, count, near: away };
      this.#add(sizes, look, level, seeing, how);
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
      const lot = { stands, first, count, drape: thing.drape };
      for (const bag of thing.own) this.#addShadow(bag, lot);
    }
    for (const { name } of pieces) {
      for (const bag of this.#pieces.get(name)?.bags ?? []) {
        this.#addShadow(bag, HERE);
      }
    }
    this.#shadows.draw(false, prepare);
  }

  /** A shadow is cast by the middle level, or by the finest that is always there. The finest marks of a tree come and go, and a shadow must not change with them. */
  #addShadow({ look, levels }: HeldBag, lot: Lot): void {
    const middle = levels.find(({ rank }) => rank === "middle");
    const level = middle ?? levels[0];
    if (!look.isCast || !level) return;
    this.#shadows.add(level, lot, {
      look,
      fade: ALWAYS,
      count: level.count,
      isShaded: false,
      isSmall: false,
      leave: 0,
      least: look.least,
    });
  }

  drop(): void {
    this.#shadows.drop();
    this.#rows.drop();
    this.#pages.drop();
  }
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
