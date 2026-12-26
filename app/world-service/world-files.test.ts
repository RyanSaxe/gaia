import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { worldFileAt, worldFolder, worldUrl } from "./world-files.ts";

const DATA = join("data", "gaia");

describe("the addresses of a built world's files", () => {
  it("lead to the file in its project's folder", () => {
    expect(worldFileAt(DATA, worldUrl("Ab12", "sky.bin.gz"))).toBe(
      join(worldFolder(DATA, "Ab12"), "sky.bin.gz"),
    );
  });

  it.each([
    "gaia-world://files/ab12/../../../store.json",
    "gaia-world://files/ab12/%2e%2e%2f%2e%2e%2fstore.json",
    "gaia-world://files/ab12/..%5C..%5Cstore.json",
    "gaia-world://files/ab12/.hidden",
    "gaia-world://files/ab12/deeper/sky.bin.gz",
    "gaia-world://files/ab12/",
    "gaia-world://elsewhere/ab12/sky.bin.gz",
    "file:///ab12/sky.bin.gz",
  ])("never lead out of it: %s", (address) => {
    expect(worldFileAt(DATA, address)).toBeNull();
  });
});
