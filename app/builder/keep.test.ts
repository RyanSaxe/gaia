import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  truncate,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Ask, Keep, freePieces, handOver, trim } from "./keep.ts";
import { type ClosePiece, CloseShelf, closeRecord, piecesOf } from "./close.ts";
import { memoryOf } from "./work/memory.ts";

let folder = "";
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "gaia-keep-"));
});
afterEach(() => rm(folder, { recursive: true }));

const stoneOf = (y: number): object => ({
  name: "stone",
  rows: Uint8Array.of(1, 2, 3),
  corners: Float32Array.of(0.5, y),
});

/** Asks for a stone and says whether it had to be made. */
function isMade(from: readonly unknown[], version = "1", ask?: Ask): boolean {
  let made = false;
  const stone = new Keep({ folder, version }).piece(
    from,
    (height) => {
      made = true;
      const y = ask === undefined ? 0 : height(1, 2);
      return stoneOf(y);
    },
    ask,
  );
  const y = ask?.(1, 2) ?? 0;
  // A thread hands it on in this way.
  const handedOver = structuredClone(stone, { transfer: memoryOf(stone) });
  expect(handedOver).toEqual(stoneOf(y));
  return made;
}

const flat: Ask = () => 3;
const steep: Ask = (u) => 3 + u;

const onlyFile = async (): Promise<string> => {
  const [name, ...others] = await readdir(folder);
  expect(others).toEqual([]);
  return join(folder, name as string);
};

describe("a piece", () => {
  it("is made once for all that it is made of, and for each version of the code", () => {
    const seed = Float32Array.of(1, 2);
    expect(isMade(["stone", { seed }])).toBe(true);
    expect(isMade(["stone", { seed: seed.slice() }])).toBe(false);
    expect(isMade(["stone", { seed: Float32Array.of(1, 3) }])).toBe(true);
    expect(isMade(["stone", { seed }], "2")).toBe(true);
  });

  it("is made anew where the ground answers something else", () => {
    expect(isMade(["house"], "1", flat)).toBe(true);
    expect(isMade(["house"], "1", (_, v) => (v === 2 ? 3 : 9))).toBe(false);
    expect(isMade(["house"], "1", steep)).toBe(true);
    expect(isMade(["house"], "1", steep)).toBe(false);
  });

  it("is made anew when its file is broken", async () => {
    isMade(["stone"]);
    const file = await onlyFile();
    const { size } = await stat(file);
    await truncate(file, size - 1);
    expect(isMade(["stone"])).toBe(true);
    const bytes = await readFile(file);
    const middle = bytes.length >> 1;
    bytes.writeUInt8(bytes.readUInt8(middle) ^ 1, middle);
    await writeFile(file, bytes);
    expect(isMade(["stone"])).toBe(true);
    expect(isMade(["stone"])).toBe(false);
  });
});

it("what is only read from close by lies beside its piece until a finished world has it", async () => {
  const world = join(folder, "world");
  const pieces = join(folder, "pieces");
  await mkdir(world);
  let made = 0;
  const tree = (
    last?: string,
  ): { readonly height: number; readonly close: ClosePiece } =>
    new Keep({ folder: pieces, version: "1", last }).withClose(["tree"], () => {
      made++;
      return {
        made: { height: 7 },
        close: [closeRecord("near a", { type: "near", build: "a", bags: {} })],
      };
    });
  const first = tree();
  expect(first).toMatchObject({ height: 7, close: { records: [{}] } });
  // A build that was stopped leaves it for the next one.
  expect(tree()).toEqual(first);
  const shelf = new CloseShelf(world);
  await shelf.put(first.close);
  await shelf.done();
  await handOver(pieces, piecesOf(world));
  expect(await readdir(pieces)).toHaveLength(1);
  expect(tree(world)).toEqual(first);
  expect(made).toBe(1);
  // Without that world it is made anew, and so it is if the world has it damaged.
  expect(tree(join(folder, "gone"))).toEqual(first);
  expect(made).toBe(2);
  await handOver(pieces, piecesOf(world));
  const file = join(world, "close.0.bin");
  const bytes = await readFile(file);
  const middle = bytes.length >> 1;
  bytes.writeUInt8(bytes.readUInt8(middle) ^ 1, middle);
  await writeFile(file, bytes);
  expect(tree(world)).toEqual(first);
  expect(made).toBe(3);
});

it("the pieces that were used longest ago go when there are too many", async () => {
  isMade(["old"]);
  const old = await onlyFile();
  isMade(["used again"]);
  for (const name of await readdir(folder)) {
    await utimes(join(folder, name), 1, 1);
  }
  isMade(["used again"]);
  const { size } = await stat(old);
  await trim(folder, size * 2);
  expect(await readdir(folder)).toHaveLength(2);
  await trim(folder, size * 2 - 1);
  expect(isMade(["used again"])).toBe(false);
  expect(isMade(["old"])).toBe(true);
  expect(await freePieces(folder, 1)).toBe(size);
  expect(await freePieces(folder, size * 2)).toBe(size);
  expect(await readdir(folder)).toEqual([]);
});
