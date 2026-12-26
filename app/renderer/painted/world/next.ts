// The next world, in the place of the one that somebody walks in. After a commit nearly
// all of the land is as it was. So only what differs is read, quietly, and then put on
// the graphics chip while nobody sees the land. The rest stays where it lies, and at no
// time are there two worlds on the chip.

import type { Scene } from "@gaia/draw";
import { extended, renumbered } from "@gaia/pieces";
import type {
  LandRecord,
  PartsRecord,
  WorldRecord,
} from "../../../builder/records.ts";
import { Gathered, type Shell, sceneOf, shellOf } from "./known.ts";
import { type Lie, type Lying, readingsOf } from "./lying.ts";
import { nameOf, nameOfRecord } from "./names.ts";
import {
  type First,
  type Opened,
  type OpeningOptions,
  firstOf,
  inOrder,
  pausing,
} from "./opening.ts";

type NextOptions = Pick<OpeningOptions, "files" | "read" | "pace">;
type Pause = ReturnType<typeof pausing>;

/** The names under which a record lies on the chip. The woods have one for each slice of their canopy as well. */
const heldAs = (name: string, shell: Shell): readonly string[] =>
  shell.type === "woods"
    ? [name, ...shell.canopy.map((_, slice) => nameOf.canopy(slice))]
    : [name];

/** Whether a cell names clumps of one of these records. */
const leansOn = (shell: Shell, names: ReadonlySet<string>): boolean =>
  shell.type === "cell" &&
  (shell.clumps?.builds ?? []).some((build) =>
    names.has(nameOf.clumps({ build, range: "coarse" })),
  );

/** The names of all that lies on the chip and isn't in the next world, or not just so. */
function leavingFrom(was: Opened, lie: Lie): ReadonlySet<string> {
  const { gathered } = was;
  const leaving = new Set(
    gathered.names.filter(
      (name) => was.lie.find(name)?.print !== lie.find(name)?.print,
    ),
  );
  // A cell finds the clumps that it names when it is put on the chip.
  const cells = gathered.names.filter((name) => {
    const known = gathered.get(name);
    return known !== undefined && leansOn(known.shell, leaving);
  });
  for (const name of cells) leaving.add(name);
  return leaving;
}

/** A record whose uses of shared parts say the numbers that those have on the chip. */
function numberedAnew(record: WorldRecord, numbers: Uint16Array): WorldRecord {
  if (!("look" in record) || record.look.placements === undefined) {
    return record;
  }
  const placements = renumbered(record.look.placements, numbers);
  return { ...record, look: { ...record.look, placements } };
}

/** Reads the records that lie somewhere, and says for each part which number it has on the chip. */
async function comingFrom(
  all: readonly Lying[],
  numbers: Uint16Array,
  { read }: Pick<NextOptions, "read">,
  pause: Pause,
): Promise<ReadonlyMap<string, WorldRecord>> {
  const coming = new Map<string, WorldRecord>();
  for await (const records of inOrder(readingsOf(all), read)) {
    for (const record of records) {
      coming.set(nameOfRecord(record), numberedAnew(record, numbers));
      await pause();
    }
  }
  return coming;
}

/** One of the next world's records. The numbers that are only drawn are there if it has to come. */
export interface NextRecord {
  readonly record: Shell;
  readonly isComing: boolean;
}

interface Contents {
  /** All parts of both worlds, those that lie on the chip in front. */
  readonly parts: PartsRecord;
  readonly leaving: ReadonlySet<string>;
  readonly coming: ReadonlyMap<string, WorldRecord>;
  readonly gathered: Gathered;
}

export class Next {
  readonly files: readonly string[];
  readonly land: LandRecord;
  readonly scene: Scene;
  /** The names of what lies on the chip and has to go. */
  readonly leaving: ReadonlySet<string>;
  readonly #was: Lie;
  readonly #lie: Lie;
  readonly #contents: Contents;

  private constructor(
    files: readonly string[],
    was: Lie,
    { land, lie }: First,
    contents: Contents,
  ) {
    this.files = files;
    this.land = land;
    this.scene = sceneOf(land, contents.gathered);
    this.leaving = contents.leaving;
    this.#was = was;
    this.#lie = lie;
    this.#contents = contents;
  }

  /** Reads what `was` doesn't have. It throws a `BrokenWorld` when a file can't be read. */
  static async read(was: Opened, options: NextOptions): Promise<Next> {
    const first = await firstOf(options);
    const { lie } = first;
    const leaving = leavingFrom(was, lie);
    const { parts, numbers } = extended(was.parts, first.parts);
    const isComing = ({ name }: Lying): boolean =>
      was.gathered.get(name) === undefined || leaving.has(name);
    const pause = pausing(options.pace);
    const all = lie.land.filter(isComing);
    const coming = await comingFrom(all, numbers, options, pause);
    const gathered = new Gathered();
    for (const { name, bytes } of lie.land) {
      const record = coming.get(name);
      const known = record
        ? { shell: shellOf(record), bytes }
        : was.gathered.get(name);
      if (!known) throw new Error(`${name} is neither there nor read.`);
      gathered.take(name, known);
      await pause();
    }
    return new Next(options.files, was.lie, first, {
      parts: { type: "parts", ...parts },
      leaving,
      coming,
      gathered,
    });
  }

  /** The names of what the land has in addition or otherwise. */
  get coming(): ReadonlySet<string> {
    return new Set(this.#contents.coming.keys());
  }

  /** All that is read of it before anybody sees it, for whoever else has to know. */
  *records(): Generator<NextRecord, void> {
    const { coming, gathered } = this.#contents;
    for (const name of gathered.names) {
      const record = coming.get(name) ?? gathered.get(name)?.shell;
      if (record) yield { record, isComing: coming.has(name) };
    }
  }

  /** Whether both worlds have the same record under a name. */
  isSame(name: string): boolean {
    const print = this.#was.find(name)?.print;
    return print !== undefined && print === this.#lie.find(name)?.print;
  }

  /** Puts it on the chip in the place of the other, step by step. */
  *swap({ gathered: was, drawers }: Opened): Generator<void, Opened> {
    const { parts, coming, gathered } = this.#contents;
    // Cells come last and find the clumps that they name, so they go first.
    for (const name of was.names.toReversed()) {
      const shell = this.leaving.has(name) && was.get(name)?.shell;
      if (!shell) continue;
      for (const held of heldAs(name, shell)) drawers.release(held);
      yield;
    }
    drawers.hold(parts);
    for (const record of coming.values()) {
      yield;
      drawers.hold(record);
    }
    yield;
    drawers.arrange(
      gathered.names.flatMap((name) =>
        heldAs(name, gathered.get(name)?.shell as Shell),
      ),
    );
    const { land, scene } = this;
    return { land, scene, lie: this.#lie, gathered, drawers, parts };
  }
}
