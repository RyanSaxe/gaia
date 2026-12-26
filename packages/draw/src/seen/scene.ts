// Everything that stands and lies in a world, sorted by where it is, so that a look
// round needn't ask each thing. Nothing here changes once it is made.

import { Box, type Stand } from "@gaia/pieces";
import { clamp } from "@gaia/numbers";
import { PER_STAND, writeStand } from "../view/stand.ts";
import {
  type BuildFacts,
  type CellFacts,
  type PieceFacts,
  type SceneFacts,
  isHouse,
} from "./facts.ts";

/** Fields along each side of the land, and fields along each side of a block of them. */
const FIELDS = 64;
const BLOCK = 4;

/** Numbers for each thing in `Scene.places`: its place 3, its scale, its radius and its height. */
export const PER_PLACE = 6;

/** Things that stand near each other. */
export interface Field {
  readonly box: Box;
  /** Their numbers. */
  readonly things: readonly number[];
  /** `PER_WALL` numbers for each wall that hides what is behind it. */
  readonly walls: readonly number[];
}

export interface FieldBlock {
  readonly box: Box;
  readonly fields: readonly Field[];
}

/** Numbers for each wall: where its house stands 2, its middle 2, the radius that is all wall, how far off its back is from its middle, and how high it hides. */
export const PER_WALL = 7;
/** Walls are taken for a little smaller than they are, and small ones are left out. */
const WALL = { thick: 2, high: 2.2, in: 1.5, under: 2.5, behind: 2 } as const;
const LEAST_INNER = 1.2;

function wallsOf({ at, yaw, scale }: Stand, build: BuildFacts): number[] {
  if (!isHouse(build.kind)) return [];
  const turn = yaw - build.front;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return build.walls.flatMap(({ at: middle, half }) => {
    const [wide, high, deep] = half.map((v) => v * scale) as [
      number,
      number,
      number,
    ];
    const inner = Math.min(wide, deep) - WALL.in;
    if (high < WALL.high || Math.min(wide, deep) < WALL.thick) return [];
    if (inner < LEAST_INNER) return [];
    return [
      at[0],
      at[2],
      at[0] + (middle[0] * c + middle[2] * s) * scale,
      at[2] + (-middle[0] * s + middle[2] * c) * scale,
      inner,
      Math.max(wide, deep) + WALL.behind,
      at[1] + (middle[1] + half[1]) * scale - WALL.under,
    ];
  });
}

/** Meters that a box is wider than what stands in it, on every side. */
const SPARE = 2;

interface Filling extends Field {
  readonly things: number[];
  readonly walls: number[];
}

const nameOf = ({ i, j }: { readonly i: number; readonly j: number }): string =>
  `${i},${j}`;

export class Scene {
  readonly builds: readonly BuildFacts[];
  readonly pieces: readonly PieceFacts[];
  readonly cells: readonly CellFacts[];
  /** Meters along each side of a cell. */
  readonly side: number;
  readonly height: SceneFacts["height"];
  /** For each thing the number of its build. */
  readonly buildOf: Uint32Array;
  /** For each thing the number of its cell, and -1 where none is drawn as a whole. */
  readonly cellOf: Int32Array;
  /** For each piece the same. */
  readonly pieceCells: Int32Array;
  /** `PER_PLACE` numbers for each thing. */
  readonly places: Float64Array;
  /** `PER_STAND` numbers for each thing. */
  readonly stands: Float32Array;
  /** The same for shadow maps, in which things stand upright and turned as the plan says. */
  readonly castingStands: Float32Array;
  readonly blocks: readonly FieldBlock[];
  readonly #fields: (Filling | undefined)[] = Array.from({
    length: FIELDS ** 2,
  });
  readonly #half: number;

  constructor(facts: SceneFacts) {
    const { things, builds, cells, pieces, size, cell } = facts;
    this.builds = builds;
    this.pieces = pieces;
    this.cells = cells;
    this.side = cell;
    this.height = facts.height;
    this.#half = size / 2;
    const buildNumbers = new Map(builds.map(({ name }, i) => [name, i]));
    const cellNumbers = new Map(cells.map((own, i) => [nameOf(own), i]));
    this.buildOf = new Uint32Array(things.length);
    this.cellOf = new Int32Array(things.length);
    this.places = new Float64Array(things.length * PER_PLACE);
    this.stands = new Float32Array(things.length * PER_STAND);
    this.castingStands = new Float32Array(things.length * PER_STAND);
    for (const [thing, { build: name, stand }] of things.entries()) {
      const number = buildNumbers.get(name);
      if (number === undefined) throw new Error(`Nobody knows ${name}.`);
      const { at } = stand;
      const own = {
        i: Math.floor(at[0] / cell),
        j: Math.floor(at[2] / cell),
      };
      this.buildOf[thing] = number;
      this.cellOf[thing] = cellNumbers.get(nameOf(own)) ?? -1;
      this.#place(thing, stand, builds[number] as BuildFacts);
    }
    this.pieceCells = Int32Array.from(
      pieces,
      ({ cell: own }) => (own && cellNumbers.get(nameOf(own))) ?? -1,
    );
    this.blocks = this.#blocked();
  }

  /** The number of the row or column of fields that a place lies in. Those at the edge hold all that is past them. */
  fieldAt(along: number): number {
    const wide = (this.#half * 2) / FIELDS;
    return clamp(Math.trunc((along + this.#half) / wide), 0, FIELDS - 1);
  }

  /** The field in a column and a row, if anything stands there. */
  field(column: number, row: number): Field | undefined {
    return this.#fields[row * FIELDS + column];
  }

  #place(thing: number, stand: Stand, build: BuildFacts): void {
    const [x, y, z] = stand.at;
    const radius = build.radius * stand.scale;
    const height = build.height * stand.scale;
    this.places.set([x, y, z, stand.scale, radius, height], thing * PER_PLACE);
    writeStand(this.stands, thing, stand, build.front);
    const { at, yaw, scale } = stand;
    writeStand(this.castingStands, thing, { at, yaw, scale, lean: [0, 0] });
    const field = this.fieldAt(z) * FIELDS + this.fieldAt(x);
    const into = (this.#fields[field] ??= {
      box: new Box(),
      things: [],
      walls: [],
    });
    into.things.push(thing);
    into.walls.push(...wallsOf(stand, build));
    const r = radius + SPARE;
    into.box.hold(x - r, y - SPARE, z - r);
    into.box.hold(x + r, y + Math.max(height + SPARE, r * 2), z + r);
  }

  #blocked(): FieldBlock[] {
    const across = FIELDS / BLOCK;
    const blocks = Array.from({ length: across ** 2 }, () => ({
      box: new Box(),
      fields: [] as Field[],
    }));
    for (const [i, field] of this.#fields.entries()) {
      if (field === undefined) continue;
      const row = Math.floor(i / FIELDS / BLOCK);
      const column = Math.floor((i % FIELDS) / BLOCK);
      const block = blocks[row * across + column] as (typeof blocks)[number];
      block.fields.push(field);
      block.box.hold(...field.box.low);
      block.box.hold(...field.box.high);
    }
    return blocks.filter(({ fields }) => fields.length > 0);
  }
}
