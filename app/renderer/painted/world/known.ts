// What the page keeps of every record that lies on the graphics chip: all of it but the
// numbers that are only drawn. The next world has most of the same records, and what has
// to be known of those is asked here and not of the files.

import { Scene } from "@gaia/draw";
import {
  CELL,
  type CellRecord,
  type LandRecord,
  type WorldRecord,
} from "../../../builder/records.ts";
import { Facts } from "./facts.ts";
import { Heights } from "./heights.ts";

/** A record without the numbers that are only drawn. Its lists of them are empty. */
export type Shell = WorldRecord;

/** Heights are walked on, so they stay. */
const STAYS: ReadonlySet<string> = new Set(["heights"]);

const isNumbers = (
  value: object,
): value is Uint8Array | Uint16Array | Uint32Array | Float32Array =>
  ArrayBuffer.isView(value) && "subarray" in value;

function emptied(value: unknown, key = ""): unknown {
  if (typeof value !== "object" || value === null || STAYS.has(key)) {
    return value;
  }
  // `slice` makes a list of its own. One that was only a view would keep all numbers.
  if (isNumbers(value)) return value.slice(0, 0);
  if (Array.isArray(value)) return value.map((one) => emptied(one, key));
  return Object.fromEntries(
    Object.entries(value).map(([name, one]) => [name, emptied(one, name)]),
  );
}

export const shellOf = (record: WorldRecord): Shell => emptied(record) as Shell;

/** What is known of a record that lies on the chip. */
export interface Known {
  readonly shell: Shell;
  /** Bytes that it takes there. */
  readonly bytes: number;
}

/** All that the page itself has to know of a world, gathered from its records in their order. */
export class Gathered {
  readonly facts = new Facts();
  readonly heights = new Heights();
  readonly cells: Pick<CellRecord, "i" | "j" | "clumps">[] = [];
  readonly #known = new Map<string, Known>();
  bytes = 0;

  take(name: string, known: Known): void {
    const { shell, bytes } = known;
    this.#known.set(name, known);
    this.bytes += bytes;
    this.facts.take(shell);
    if (shell.type === "square") this.heights.take(shell);
    if (shell.type !== "cell") return;
    const { i, j, clumps } = shell;
    this.cells.push({ i, j, ...(clumps && { clumps }) });
  }

  get(name: string): Known | undefined {
    return this.#known.get(name);
  }

  get shells(): Iterable<Shell> {
    return Array.from(this.#known.values(), ({ shell }) => shell);
  }

  /** The names of all records, in their order. */
  get names(): readonly string[] {
    return [...this.#known.keys()];
  }
}

/** Where everything in a land is, for a `Lookout`. */
export const sceneOf = (
  { plan, things }: LandRecord,
  { facts, heights }: Gathered,
): Scene =>
  new Scene({
    ...facts.known,
    size: plan.size,
    cell: CELL,
    height: heights.at,
    things,
  });
