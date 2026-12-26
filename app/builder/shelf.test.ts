import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { Parts, shrub } from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { type Library, type Look, factsOf, packLibrary } from "@gaia/pieces";
import { afterEach, beforeEach, expect, it } from "vitest";
import { closeRecord, closeRecordsIn } from "./close.ts";
import { laidOut } from "./laid.ts";
import { CLOSE, type WorldRecord } from "./records.ts";
import { Shelf } from "./shelf.ts";
import { recordsIn } from "./shelved.ts";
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

it("finds single records among all that are read from close by", async () => {
  const { look } = shrubOf();
  const recordOf = (build: string): WorldRecord => ({
    type: "near",
    build,
    bags: look.bags,
  });
  const shelf = new Shelf(folder);
  for (const build of ["a", "b"]) {
    const records = [closeRecord(CLOSE.near(build), recordOf(build))];
    await shelf.putClose({ piece: build, records });
  }
  const index = shelf.index();
  expect(await shelf.done()).toEqual(["close.0.bin"]);
  expect(index.names).toEqual(["near a", "near b"]);
  const [file, from = 0, length = 0, bytes] = index.places.subarray(4);
  expect(file).toBe(0);
  expect(bytes).toBeGreaterThan(length);
  const all = await readFile(join(folder, "close.0.bin"));
  const own = gunzipSync(all.subarray(from, from + length));
  expect(recordsIn(own)).toEqual([inFile(recordOf("b"))]);
  expect(closeRecordsIn(folder, index)).toEqual(
    ["a", "b"].map((build) => inFile(recordOf(build))),
  );
});

it("gives back what a shrub and its parts are drawn from", async () => {
  const { look, library } = shrubOf();
  const { marks, heads } = library;
  const shelf = new Shelf(folder);
  await shelf.put(laidOut({ type: "thing", look }));
  await shelf.put(laidOut({ type: "parts", marks, heads }));
  const files = await shelf.done();
  expect(files).toHaveLength(1);
  const [first] = files as [string];
  const file = gunzipSync(await readFile(join(folder, first)));
  expect(recordsIn(file)).toEqual([
    { type: "thing", look: inFile(look) },
    { type: "parts", marks, heads },
  ]);
});

it("writes the same file on systems whose last digits differ", async () => {
  const [mine, theirs] = [1.1499952438950358, 1.1499952438950354];
  const seed = 2 ** 31 + 1;
  const written = async (radius: number): Promise<unknown> => {
    const shelf = new Shelf(folder);
    await shelf.put(laidOut({ type: "thing", ball: [0, 0, 0, radius], seed }));
    const [first] = (await shelf.done()) as [string];
    return recordsIn(gunzipSync(await readFile(join(folder, first))));
  };
  const record = await written(mine);
  expect(record).toEqual(await written(theirs));
  expect(record).toMatchObject([{ seed }]);
});
