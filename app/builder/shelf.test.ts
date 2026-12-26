import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { Parts, shrub } from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import {
  type Library,
  type Look,
  type Placements,
  factsOf,
  packLibrary,
} from "@gaia/pieces";
import { afterEach, beforeEach, expect, it } from "vitest";
import { closeRecord } from "./close.ts";
import { laid, withPlacements } from "./laid.ts";
import { PLACE, type WorldRecord } from "./records.ts";
import { Shelf } from "./shelf.ts";
import { recordsIn } from "./shelved.ts";
import { indexedIn } from "./stretches.ts";
import { lookOf } from "./work/looks.ts";

let folder = "";
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "gaia-shelf-"));
});
afterEach(() => rm(folder, { recursive: true }));

/** A shrub, and the shared parts it is put together from. */
function shrubOf(): { readonly look: Look; readonly library: Library } {
  const parts = new Parts();
  const { paints } = shrub(
    { form: "rose", bloom: "warm", weight: 1, age: 1, rand: streamOf("a") },
    parts,
  );
  const { look } = lookOf(paints, {
    packing: {
      body: "thing",
      seed: 1,
      factsFor: ({ id }) => factsOf(parts.all.get(id) ?? []),
    },
    shaping: {},
  });
  return { look, library: packLibrary(parts.all) };
}

/** What a file holds of a record: single numbers in 32 bits, unless they are whole. */
function inFile(value: unknown): unknown {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value : Math.fround(value);
  }
  if (typeof value !== "object" || value === null) return value;
  if (ArrayBuffer.isView(value)) return value;
  if (Array.isArray(value)) return value.map(inFile);
  return Object.fromEntries(
    Object.entries(value).map(([key, one]) => [key, inFile(one)]),
  );
}

const shrubRecord = (look: Look, build: string): WorldRecord => ({
  type: "thing",
  build,
  kind: "shrub",
  radius: 1,
  height: 1,
  front: 0,
  isSoftNear: false,
  look,
  solids: [],
  lamps: [],
});

it("finds every record among all in the files", async () => {
  const { look, library } = shrubOf();
  const near = (build: string): WorldRecord => ({
    type: "near",
    build,
    bags: look.bags,
  });
  const shelf = new Shelf(folder);
  const { low, high } = look;
  // A long one and a short one are zipped at the same time.
  await shelf.put(laid(shrubRecord(look, "a")));
  await shelf.put(
    laid({ type: "tile", i: 0, j: 0, cells: [], low, high, surfaces: [] }),
  );
  for (const build of ["a", "b"]) {
    const records = [closeRecord(near(build))];
    await shelf.putClose({ piece: build, records });
  }
  const index = await shelf.index();
  const { marks, heads } = library;
  const ids = [...library.parts.keys()];
  shelf.putApart(laid({ type: "parts", ids, marks, heads }), "first");
  expect(await shelf.done()).toEqual([
    "first.0.bin.gz",
    "land.0.bin",
    "close.0.bin",
  ]);
  expect(index.files).toEqual(["land.0.bin", "close.0.bin"]);
  expect(index.names).toEqual(["a", "tile 0,0", "near a", "near b"]);
  const last = index.places.subarray(3 * PLACE);
  const [file, from = 0, length = 0, bytes] = last;
  expect(file).toBe(1);
  expect(bytes).toBeGreaterThan(length);
  const all = await readFile(join(folder, "close.0.bin"));
  const own = gunzipSync(all.subarray(from, from + length));
  expect(recordsIn(own)).toEqual([inFile(near("b"))]);
  const { placements: _, ...drawn } = look;
  expect(indexedIn(folder, index)).toMatchObject([
    inFile({ type: "thing", build: "a", look: drawn }),
    { type: "tile" },
    inFile(near("a")),
    inFile(near("b")),
  ]);
  const first = gunzipSync(await readFile(join(folder, "first.0.bin.gz")));
  expect(recordsIn(first)).toEqual([{ type: "parts", ids, marks, heads }]);
});

it("writes the same file on systems whose last digits differ", async () => {
  const { look } = shrubOf();
  const [mine, theirs] = [1.1499952438950358, 1.1499952438950354].map(
    (radius) => laid({ ...shrubRecord(look, "a"), radius } as WorldRecord),
  );
  expect(mine).toEqual(theirs);
});

it("the print of a record is the same on systems whose last digits differ", () => {
  const { look } = shrubOf();
  const placements = look.placements as Placements;
  const [x, y, z] = placements.low;
  const [mine, theirs] = [-1.1499952438950358, -1.1499952438950354].map((up) =>
    laid(
      shrubRecord(
        { ...look, placements: { ...placements, low: [x, y + up, z] } },
        "a",
      ),
    ),
  );
  expect(mine?.placements?.low).not.toEqual(theirs?.placements?.low);
  expect(mine?.print).toEqual(theirs?.print);
});

it("the print of a record changes with all that is in it, and not with the numbers of its parts", () => {
  const { look } = shrubOf();
  const record = laid(shrubRecord(look, "a"));
  const placements = look.placements as Placements;
  const renamed = { ...placements, parts: placements.parts.toReversed() };
  const others = [
    shrubRecord(look, "b"),
    shrubRecord({ ...look, low: [0, 0, 0.5] }, "a"),
    shrubRecord({ ...look, placements: renamed }, "a"),
  ];
  const prints = others.map((other) => laid(other).print);
  expect(prints).not.toContainEqual(record.print);
  expect(laid(shrubRecord(shrubOf().look, "a")).print).toEqual(record.print);
  expect(withPlacements(record, renamed).print).toEqual(record.print);
});
