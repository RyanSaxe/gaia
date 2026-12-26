import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { worldFileAt, worldsOf, worldUrl } from "./world-files.ts";

const DATA = join("data", "gaia");

describe("the addresses of a built world's files", () => {
  it("lead to the file in the folder of its world", () => {
    const place = { projectId: "Ab12", world: "c0ff" };
    expect(worldFileAt(DATA, worldUrl(place, "sky.bin.gz"))).toBe(
      join(worldsOf(DATA, "Ab12"), "c0ff", "sky.bin.gz"),
    );
  });

  it.each([
    "gaia-world://files/ab12/c0ff/../../../store.json",
    "gaia-world://files/ab12/c0ff/%2e%2e%2f%2e%2e%2fstore.json",
    "gaia-world://files/ab12/c0ff/..%5C..%5Cstore.json",
    "gaia-world://files/ab12/c0ff/.hidden",
    "gaia-world://files/ab12/c0ff/deeper/sky.bin.gz",
    "gaia-world://files/ab12/c0ff/",
    "gaia-world://files/ab12/sky.bin.gz",
    "gaia-world://files/ab12/../c0ff/sky.bin.gz",
    "gaia-world://elsewhere/ab12/c0ff/sky.bin.gz",
    "file:///ab12/c0ff/sky.bin.gz",
  ])("never lead out of it: %s", (address) => {
    expect(worldFileAt(DATA, address)).toBeNull();
  });
});
