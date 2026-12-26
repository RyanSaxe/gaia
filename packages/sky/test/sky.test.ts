import {
  type Body,
  bodiesOf,
  brushes,
  readSky,
  skyFrom,
  skySeedOf,
  storeBody,
  writeSky,
} from "@gaia/sky";
import { describe, expect, it } from "vitest";

const SEED = skySeedOf("a project");
const of = brushes();
/** The smallest body of each of three makes: with heads, torn, and in long pulls. */
const few = (["hump", "scud", "wisp"] as const).map(
  (kind) =>
    bodiesOf(SEED)
      .filter((body) => body.kind === kind)
      .toSorted((a, b) => a.wide - b.wide)[0] as Body,
);
const stored = few.map((body) => storeBody(body, of));
const sky = skyFrom(SEED, stored);
const file = writeSky(sky);

/** Vitest compares large arrays number by number, which takes minutes for a sky. */
const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  Buffer.compare(a, b) === 0;
const painted = (picture: Uint8Array): number =>
  picture.reduce((count, cover) => count + Math.sign(cover), 0);

describe("a painted sky", () => {
  it("is the same whenever it is painted, in whatever order its bodies are done", () => {
    const again = few.toReversed().map((body) => storeBody(body, of));
    expect(sameBytes(writeSky(skyFrom(SEED, again)), file)).toBe(true);
  });

  it("belongs to its project", () => {
    expect(skySeedOf("another project")).not.toBe(SEED);
    expect(bodiesOf(SEED + 1).map((b) => b.wide)).not.toEqual(
      bodiesOf(SEED).map((b) => b.wide),
    );
  });

  it("shows every body whole, on even pixels, and nothing beside them", () => {
    const [wide] = sky.size;
    for (const { key, x, y, w, h } of sky.bodies) {
      expect([x, y, w, h].map((v) => v % 2)).toEqual([0, 0, 0, 0]);
      const own = stored.find((s) => s.key === key)?.pictures.cover;
      const rows = Array.from({ length: h }, (_, row) => {
        const at = (y + row) * wide + x;
        return sky.pictures.cover.subarray(at, at + w);
      });
      expect(own !== undefined && sameBytes(Buffer.concat(rows), own)).toBe(
        true,
      );
    }
    const laid = stored.reduce((sum, s) => sum + painted(s.pictures.cover), 0);
    expect(painted(sky.pictures.cover)).toBe(laid);
  });

  it("comes back from its file byte for byte, and a file cut short is refused", () => {
    const back = readSky(file);
    expect(back.bodies).toEqual(sky.bodies);
    expect(sameBytes(writeSky(back), file)).toBe(true);
    expect(sameBytes(back.pictures.rest4, sky.pictures.rest4)).toBe(true);
    expect(() => readSky(file.subarray(0, file.length - 2))).toThrow("whole");
  });
});
