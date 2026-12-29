// Surfaces stored small. All levels of a thing read one list of corners. A coarser
// level uses fewer of them, but lays its own once more, sorted by style, and the
// levels for afar add new ones. Triangles run as strips.
//
// A corner is 12 bytes:
//   0   place 3 x 16, in the box of the list
//   6   the way it faces 2 x 8, on an octahedron
//   8   its ramp, its tone, its openness and the share of its second ramp, 8 each
//   12  the shares of four ramps 4 x 8, where a list has them
//   ..  two palettes and the share of the second 3 x 8, 8 free, where a list has them
//
// Each level says how far it strays, in meters. The finest says 0. For the next ones
// that is the farthest that any corner of what is left of the surface lies from it,
// and for those for afar how far the outline moves.

import type { Motion } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import { Box } from "../box.ts";
import {
  type Ball,
  type Index,
  type Skin,
  type Style,
  motionKey,
} from "../skins.ts";
import {
  type Corners,
  type Pieces,
  type Triangles,
  gathered,
} from "./corners.ts";
import { type Ramp, USUAL, coarserOf } from "./far/index.ts";
import { listIn } from "../lists.ts";
import { outlineShift } from "./outline.ts";
import { type Lattice, type Pool, latticeOf, poolOf } from "./pool.ts";
import { CUT, drawnBy, stripsOf } from "./strips.ts";
import { DOORSTEP, type Limits, MIDDLE, Thinner } from "./thinner.ts";

export type { Pool } from "./pool.ts";
export { DOORSTEP, MIDDLE };

/** Levels for farther off are shapes of their own. The page draws one while its size in meters is under two pixels. */
export const FAR = [{ far: 0.12 }, { far: 0.2 }, { far: 0.35 }, { far: 0.7 }];
export type Level = Limits | { readonly far: number };

/** A far level loses less than its name says, so that no one sees one take the place of another. */
const GENTLE = 1.5;
/** How many styles one draw can hold. The page's shader has this many places for them. */
const STYLES = 8;
/** What uses more corners than this is cut. Those that a list holds twice still fit in what two bytes count. */
const SLAB = 56_000;

/** One draw: some corners of a list, as triangles or strips. */
export interface Shape {
  /** The list of corners it reads, by number. */
  readonly pool: number;
  /** It uses no corner from this one on. */
  readonly corners: number;
  readonly index: Index;
  readonly isStrip: boolean;
  /** How far it strays from what was painted, in meters, where levels were asked for. */
  readonly error?: number;
  readonly style: Style;
  /** The styles of a draw that holds several, each with the corner it begins at. */
  readonly styles?: readonly (Pick<Style, "patch" | "rough" | "second"> & {
    readonly from: number;
  })[];
  readonly palette?: Skin["palette"];
  readonly range?: Skin["range"];
  readonly motion?: Motion;
  readonly ball: Ball;
}

export interface Shapes {
  readonly shapes: readonly Shape[];
  readonly pools: readonly Pool[];
}

export interface Shaping {
  /** What each level may change, the finest first. Without any every corner is kept. */
  readonly levels?: readonly Level[];
  /** Whether it stands in the world's own meters and is drawn once. */
  readonly isStill?: boolean;
  /** The height up to which a thing leans with its slope, if it does. There a long triangle would lean differently. */
  readonly drape?: number;
  /** Whether open edges stay where they are, because a neighbor meets them. */
  readonly lockRim?: boolean;
  /** Whether every level is kept though it saves little, for things that are joined and must have the same ones. */
  readonly keepsAll?: boolean;
  readonly ramps?: readonly (Ramp | undefined)[];
  readonly flat?: number;
  readonly least?: number;
  readonly gaps?: boolean;
}

/** A surface with its place among all of them. */
interface Part extends Skin {
  readonly turn: number;
}

/** A draw before it is known which levels are worth keeping. */
interface Draft extends Shape {
  readonly turn: number;
  readonly level: number;
  readonly triangles: number;
}

/** Surfaces that go into one list: those that hold the same numbers a corner. One that touches nothing it would have to meet exactly gets a list of its own. */
function listsOf(skins: readonly Skin[]): Part[][] {
  const lists = new Map<string, Part[]>();
  for (const [turn, skin] of skins.entries()) {
    const part = { ...onePalette(skin), turn };
    const { stride, mixes, flex, style, motion } = part;
    const key = JSON.stringify([
      stride,
      mixes === undefined,
      flex === undefined,
      style.apart ? turn : "",
      motionKey(motion),
    ]);
    listIn(lists, key).push(part);
  }
  return [...lists.values()];
}

/** A surface whose corners all stand between the same two palettes says so once. */
function onePalette({ mixes, ...skin }: Skin): Skin {
  if (mixes === undefined) return skin;
  const [first, second, share] = mixes as unknown as Vec3;
  const isOne = mixes.every((v, i) => {
    if (i % 3 === 2) return Math.abs(v - share) <= 1e-4;
    return v === (i % 3 === 0 ? first : second);
  });
  return isOne
    ? { ...skin, palette: [first, second, share] }
    : { ...skin, mixes };
}

/** The next coarser shape. A thing that would lose its outline at this size, as a sheet on the line or a sign, keeps the shape it had: else one such thing would keep the whole house fine. */
class Coarsening {
  readonly #corners: Corners;
  readonly #finest: Triangles;
  readonly #how: Shaping;
  /** The pieces of the first shape that was made coarser. The finest may have more triangles than are told here. */
  #firstPieces: Pieces | undefined;
  #near: Triangles;
  #pieces: Pieces | undefined;

  constructor(
    corners: Corners,
    finest: Triangles,
    near: Triangles,
    how: Shaping,
  ) {
    this.#corners = corners;
    this.#finest = finest;
    this.#near = near;
    this.#how = how;
  }

  /** The shape for so many meters, and how far its outline has moved. */
  to(size: number): { readonly triangles: Triangles; readonly shift: number } {
    const made = coarserOf(this.#corners, this.#near, {
      ...USUAL,
      ...this.#how,
      size: size / GENTLE,
    });
    const before = this.#pieces ?? named(this.#near, made.from);
    this.#firstPieces ??= before;
    // Pieces are counted anew for each shape. Here they get back the numbers of the finest.
    const names = new Map<number, number>();
    for (const [i, piece] of [...before.values()].flat().entries()) {
      names.set(made.from[i] as number, piece);
    }
    const { triangles } = made;
    const pieces = new Map(
      [...made.to].map(([group, list]) => [
        group,
        list.map((piece) => names.get(piece) as number),
      ]),
    );
    const shift = this.#keepOutline(triangles, pieces, before, size);
    this.#near = triangles;
    this.#pieces = pieces;
    return { triangles, shift };
  }

  /** Puts pieces back as they were until the outline stays within `size`, but not more than three times. */
  #keepOutline(
    triangles: Triangles,
    pieces: Map<number, number[]>,
    before: Pieces,
    size: number,
  ): number {
    let shift = 0;
    for (let round = 0; round < 3; round++) {
      const who = new Set<number>();
      const compared = {
        fine: this.#finest,
        coarse: triangles,
        finePieces: this.#firstPieces ?? before,
        coarsePieces: pieces,
      };
      shift = outlineShift(this.#corners.places, compared, size, who);
      if (who.size === 0) break;
      for (const [group, list] of triangles) {
        const own = pieces.get(group) as number[];
        const isKept = (t: number): boolean => !who.has(own[t] as number);
        triangles.set(
          group,
          list.filter((_, i) => isKept(Math.trunc(i / 3))),
        );
        pieces.set(
          group,
          own.filter((_, t) => isKept(t)),
        );
      }
      this.#putBack(triangles, pieces, before, who);
    }
    for (const [group, list] of triangles) {
      if (list.length > 0) continue;
      triangles.delete(group);
      pieces.delete(group);
    }
    return shift;
  }

  #putBack(
    triangles: Triangles,
    pieces: Map<number, number[]>,
    before: Pieces,
    who: ReadonlySet<number>,
  ): void {
    for (const [group, list] of this.#near) {
      const back = (before.get(group) ?? []).flatMap((piece, t) =>
        who.has(piece) ? [{ piece, t }] : [],
      );
      if (back.length === 0) continue;
      const into = listIn(triangles, group);
      const own = listIn(pieces, group);
      for (const { piece, t } of back) {
        into.push(...list.slice(t * 3, t * 3 + 3));
        own.push(piece);
      }
    }
  }
}

/** Gives every triangle the piece that is told for it in their order. */
function named(triangles: Triangles, from: Int32Array): Pieces {
  let first = 0;
  return new Map(
    [...triangles].map(([group, { length }]) => {
      const own = [...from.subarray(first, first + length / 3)];
      first += length / 3;
      return [group, own];
    }),
  );
}

/** Every level of some corners, and how far each strays. */
function levelsOf(
  corners: Corners,
  triangles: Triangles,
  how: Shaping,
): readonly { readonly triangles: Triangles; readonly error: number }[] {
  const { levels = [], lockRim = false, drape } = how;
  if (levels.length === 0) return [{ triangles, error: 0 }];
  const thinner = new Thinner(corners, triangles, {
    lockRim,
    ...(drape !== undefined && { drape }),
  });
  let finest: Triangles | undefined;
  let near = triangles;
  let coarsening: Coarsening | undefined;
  return levels.map((level) => {
    if ("far" in level) {
      coarsening ??= new Coarsening(corners, finest ?? near, near, how);
      const made = coarsening.to(level.far);
      return { triangles: made.triangles, error: made.shift };
    }
    thinner.thin(level);
    near = thinner.left();
    finest ??= near;
    return { triangles: near, error: thinner.worst };
  });
}

/** Cuts what has more corners than two bytes can count into slabs across its longest side. The few corners on a cut are kept twice. */
function slabsOf(
  { places, count }: Corners,
  levels: readonly Triangles[],
): readonly (readonly Triangles[])[] {
  const isUsed = new Uint8Array(count);
  const box = new Box();
  for (const triangles of levels) {
    for (const list of triangles.values()) {
      for (const c of list) {
        isUsed[c] = 1;
        box.holdAll(places.subarray(c * 3, c * 3 + 3));
      }
    }
  }
  const used = [...isUsed.keys()].filter((c) => isUsed[c] === 1);
  const slabs = Math.ceil(used.length / SLAB);
  if (slabs < 2) return [levels];
  const size = box.size(0);
  const axis = size.indexOf(Math.max(...size));
  const at = (c: number): number => places[c * 3 + axis] as number;
  const along = Float64Array.from(used, at).toSorted();
  const cuts = Array.from({ length: slabs - 1 }, (_, i) => {
    const place = Math.floor(((i + 1) * along.length) / slabs);
    return along[place] as number;
  });
  const slabOf = (three: readonly number[]): number => {
    const middle = three.reduce((sum, c) => sum + at(c), 0) / 3;
    const past = cuts.findIndex((cut) => middle < cut);
    return past < 0 ? slabs - 1 : past;
  };
  return Array.from({ length: slabs }, (_, slab) =>
    levels.map((triangles) => {
      const own: Triangles = new Map();
      for (const [group, list] of triangles) {
        const inside: number[] = [];
        for (let t = 0; t < list.length; t += 3) {
          const three = list.slice(t, t + 3);
          if (slabOf(three) === slab) inside.push(...three);
        }
        if (inside.length > 0) own.set(group, inside);
      }
      return own;
    }),
  );
}

/** Lays the levels of one slab into one list of corners. Those of the coarser level come first, so a level is always a stretch from the start. */
class Laying {
  readonly #parts: readonly Part[];
  readonly #pool: number;
  /** The corners of the list, and the first place of each. */
  readonly list: number[] = [];
  readonly #placeOf = new Map<number, number>();
  readonly drafts: Draft[] = [];

  constructor(parts: readonly Part[], pool: number) {
    this.#parts = parts;
    this.#pool = pool;
  }

  #part(group: number): Part {
    return this.#parts[group] as Part;
  }

  #draft(
    level: number,
    group: number,
    index: readonly number[],
    runs: readonly number[],
    more: Partial<Shape>,
  ): void {
    const { turn, style, palette, range, motion, ball } = this.#part(group);
    this.drafts.push({
      turn,
      level,
      triangles: index.length / 3,
      pool: this.#pool,
      ...drawnBy(index, runs),
      style: { ...style, shift: 0 },
      ball,
      ...(palette && { palette }),
      ...(range && { range }),
      ...(motion && { motion }),
      ...more,
    });
  }

  /** The finest level: every surface is a draw of its own. */
  finest(
    triangles: Triangles,
    ball: (list: readonly number[]) => Partial<Shape>,
  ): void {
    for (const [group, list] of triangles) {
      const index = list.map((c) => {
        const had = this.#placeOf.get(c);
        if (had !== undefined) return had;
        this.#placeOf.set(c, this.list.length);
        return this.list.push(c) - 1;
      });
      this.#draft(0, group, index, stripsOf(index), ball(list));
    }
  }

  /** A coarser level: all surfaces that share a shader are one draw, and their corners are sorted by style, so that the place of a corner in the list says how its paper is grained. */
  coarser(
    level: number,
    triangles: Triangles,
    ball: (list: readonly number[]) => Partial<Shape>,
  ): void {
    for (const groups of this.#alike(triangles)) {
      const index: number[] = [];
      const runs: number[] = [];
      const all: number[] = [];
      const styles = [];
      for (const same of this.#byStyle(groups)) {
        const { patch, rough, second } = this.#part(same[0] as number).style;
        styles.push({ patch, rough, second, from: this.list.length });
        const own = new Map<number, number>();
        for (const group of same) {
          const list = triangles.get(group) as number[];
          const laid = list.map((c) => this.#lay(c, own));
          if (runs.length > 0) runs.push(CUT);
          for (const c of stripsOf(laid)) runs.push(c);
          for (const c of laid) index.push(c);
          for (const c of list) all.push(c);
        }
      }
      const more = styles.length > 1 ? { ...ball(all), styles } : ball(all);
      this.#draft(level, groups[0] as number, index, runs, more);
    }
  }

  #byStyle(groups: readonly number[]): Iterable<readonly number[]> {
    const alike = new Map<string, number[]>();
    for (const group of groups) {
      const { patch, rough, second } = this.#part(group).style;
      const key = [patch, rough, second].join();
      listIn(alike, key).push(group);
    }
    return alike.values();
  }

  /** Puts a corner on the list, once for each style. */
  #lay(corner: number, own: Map<number, number>): number {
    const had = own.get(corner);
    if (had !== undefined) return had;
    const place = this.list.push(corner) - 1;
    own.set(corner, place);
    if (!this.#placeOf.has(corner)) this.#placeOf.set(corner, place);
    return place;
  }

  /** Surfaces that one draw can hold. Those that mix four ramps have a shader of their own. */
  #alike(triangles: Triangles): readonly (readonly number[])[] {
    const draws = new Map<string, number[][]>();
    for (const group of triangles.keys()) {
      const { style, palette, motion } = this.#part(group);
      const key =
        style.rows === undefined
          ? `|${style.cast}|${palette?.join()}|${motionKey(motion)}`
          : String(group);
      const lists = listIn(draws, key);
      const last = lists.at(-1);
      if (last === undefined || last.length === STYLES) lists.push([group]);
      else last.push(group);
    }
    return [...draws.values()].flat();
  }
}

/** Which levels are worth their weight. One that saves next to nothing is not, nor is one that a coarser level beats in both. */
function worthwhile(
  triangles: readonly number[],
  errors: readonly number[],
): readonly boolean[] {
  let [last, error] = [triangles[0] as number, 0];
  return triangles.map((own, level) => {
    if (level === 0) return true;
    const strays = errors[level] as number;
    const isBeaten = triangles.some(
      (other, m) =>
        m > level && (errors[m] as number) <= strays + 1e-6 && other <= own,
    );
    if (isBeaten || own >= last * 0.85 || strays <= error + 1e-6) return false;
    last = own;
    error = strays;
    return true;
  });
}

/** Between the places that were checked a surface can be off by a fifth more. */
const SPARE = 1.2;

function errorOf(level: Level, strays: number, keepsAll: boolean): number {
  if (!("far" in level)) return strays * SPARE;
  return keepsAll || strays <= level.far ? level.far : strays * SPARE;
}

/** Packs surfaces that go into one list of corners. Gives its draws, the list, or the slabs of it, and how far each level strays. */
function listed(
  parts: readonly Part[],
  lattice: Lattice,
  firstPool: number,
  how: Shaping,
): {
  readonly drafts: readonly Draft[];
  readonly pools: readonly Pool[];
  readonly strays: readonly number[];
} {
  const { isStill = false } = how;
  const hasPalettes = parts[0]?.mixes !== undefined;
  const { corners, triangles } = gathered(parts, hasPalettes);
  if (triangles.size === 0) return { drafts: [], pools: [], strays: [] };
  const made = levelsOf(corners, triangles, how);
  const ball = (list: readonly number[]): Partial<Shape> =>
    isStill ? { ball: ballOver(corners, list) } : {};
  const levels = made.map((level) => level.triangles);
  const drafts: Draft[] = [];
  const pools = slabsOf(corners, levels).map((slab, i) => {
    const laying = new Laying(parts, firstPool + i);
    for (let level = slab.length - 1; level > 0; level--) {
      laying.coarser(level, slab[level] as Triangles, ball);
    }
    laying.finest(slab[0] as Triangles, ball);
    drafts.push(...laying.drafts);
    return poolOf(corners, laying.list, isStill, lattice);
  });
  return { drafts, pools, strays: made.map(({ error }) => error) };
}

/** The draws of all levels that are worth it, in the order in which the surfaces came: where two faces lie exactly on each other, the later one is seen. */
function kept(
  drafts: readonly Draft[],
  strays: readonly number[],
  { levels = [], keepsAll = false }: Shaping,
): readonly Shape[] {
  const errors = levels.map((level, l) =>
    l === 0 ? 0 : errorOf(level, strays[l] ?? 0, keepsAll),
  );
  const sums = errors.map((_, l) =>
    drafts.reduce((n, d) => n + (d.level === l ? d.triangles : 0), 0),
  );
  const isKept = keepsAll ? sums.map(() => true) : worthwhile(sums, errors);
  return drafts
    .filter(({ level }) => isKept[level] ?? true)
    .toSorted((a, b) => a.turn - b.turn)
    .map(({ turn: _turn, level, triangles: _triangles, ...shape }) => {
      const error = errors[level];
      return error === undefined ? shape : { ...shape, error };
    });
}

/** Packs the surfaces of a thing in one list of corners, or a few, and as many levels of detail as are worth it. */
export function shaped(skins: readonly Skin[], how: Shaping = {}): Shapes {
  const { levels = [], isStill = false } = how;
  const common = latticeOf(
    skins.filter(({ style }) => !style.apart),
    isStill,
  );
  const pools: Pool[] = [];
  const drafts: Draft[] = [];
  const strays = levels.map(() => 0);
  for (const parts of listsOf(skins)) {
    const isApart = parts[0]?.style.apart === true;
    const lattice = isApart ? latticeOf(parts, isStill) : common;
    const own = listed(parts, lattice, pools.length, how);
    drafts.push(...own.drafts);
    pools.push(...own.pools);
    // All shapes of a level share one error, the largest, so that they change together.
    for (const [level, error] of own.strays.entries()) {
      strays[level] = Math.max(strays[level] ?? 0, error);
    }
  }
  return { shapes: kept(drafts, strays, how), pools };
}

function ballOver({ places }: Corners, list: readonly number[]): Ball {
  const box = new Box();
  for (const c of list) box.holdAll(places.subarray(c * 3, c * 3 + 3));
  const { low, high } = box;
  const [sx, sy, sz] = box.size(0);
  return [
    (low[0] + high[0]) / 2,
    (low[1] + high[1]) / 2,
    (low[2] + high[2]) / 2,
    Math.hypot(sx, sy, sz) / 2 + 1,
  ];
}
