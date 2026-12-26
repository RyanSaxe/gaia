import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { keepPicture, picturesIn } from "./pictures.ts";

let folder = "";
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "gaia-pictures-"));
});
afterEach(() => rm(folder, { recursive: true }));

it("keeps the last picture of each name, apart from the world's own files", async () => {
  await writeFile(join(folder, "sky.bin.gz"), "");
  await keepPicture(folder, "map", Uint8Array.of(1));
  await keepPicture(folder, "map", Uint8Array.of(2));
  await keepPicture(folder, "light7", Uint8Array.of(3));
  const pictures = await picturesIn(folder);
  expect(Object.keys(pictures).toSorted()).toEqual(["light7", "map"]);
  const map = await readFile(join(folder, pictures.map ?? ""));
  expect([...map]).toEqual([2]);
});

it("takes no name that leads out of the folder", async () => {
  await expect(keepPicture(folder, "../map", new Uint8Array())).rejects.toThrow(
    "Not a name",
  );
});
