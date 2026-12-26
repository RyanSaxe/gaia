import {
  Alone,
  type Eye,
  type Lone,
  type Portrait,
  type Setting,
  type View,
} from "@gaia/draw";
import { Paint, Parts } from "@gaia/forms";
import { type Look, type PackedPart, packLibrary, packed } from "@gaia/pieces";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BlankCanvas, PaperChip } from "./chip.ts";

/** Compiling is made up here, but every program still has its rest, about a second for all of them. */
const SLOW = 30_000;

beforeAll(() => {
  vi.stubGlobal("OffscreenCanvas", BlankCanvas);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

/** Flat ground two meters high. */
const SETTING: Setting = {
  heightAt: () => 2,
  dry: { n: 1, span: 400, data: new Uint8Array(1) },
  air: [0, 0, 0],
};

/** Some leaves about a place. */
function leavesAt(x: number, z: number): Pick<Lone, "parts"> & { look: Look } {
  const paint = new Paint(new Parts());
  const bag = paint.bags.leaves;
  for (let i = 0; i < 50; i++) {
    const p = [x + Math.sin(i), (i % 9) + 1, z + Math.cos(i)] as const;
    bag.add({ p, n: [0, 1, 0], w: 0.1, mark: 2, row: 3 });
  }
  const library = packLibrary(new Parts().all);
  const look = packed([paint], {
    body: "thing",
    seed: 1,
    factsFor: ({ id }) => library.parts.get(id) as PackedPart,
  });
  const box = { low: [x - 1, 1, z - 1], high: [x + 1, 9, z + 1] } as const;
  return { parts: library, look: { ...look, ...box, shapes: [], pools: [] } };
}

/** A house four meters wide and ten meters high, at (20, 2, 0). */
function house(): Lone {
  const { look, parts } = leavesAt(0, 0);
  const size = { kind: "home", radius: 4, height: 10, front: 0 };
  return {
    thing: { build: "home", look, ...size },
    parts,
    stand: { at: [20, 2, 0], yaw: 0, scale: 1, lean: [0, 0] },
  };
}

const from = (eye: Partial<Eye>): View => ({
  eye: { at: [20, 6, 200], yaw: 0, pitch: 0, ...eye },
  upright: 0.6,
  width: 1200,
  height: 600,
  moment: { clock: 10, seconds: 0 },
  haze: 0,
});

async function pictureOf(
  lone: Lone,
  view: View,
): Promise<Portrait | undefined> {
  const alone = await Alone.open(new PaperChip().gl, SETTING);
  return alone.picture(lone, view);
}

describe("a thing alone", () => {
  it(
    "comes as the spots that it takes in the whole picture",
    async () => {
      const made = (await pictureOf(house(), from({}))) as Portrait;
      const { x, y, width, height, colors, faces } = made;
      // The eye looks at it, and a meter has 300 / tan(0.3) / 200 spots there.
      const meter = 300 / Math.tan(0.3) / 200;
      expect(x + width / 2).toBeCloseTo(600, 0);
      expect(y).toBeLessThan(300 - 6 * meter);
      expect(y + height).toBeGreaterThan(300 + 4 * meter);
      expect(width).toBeGreaterThan(8 * meter);
      expect(width).toBeLessThan(8 * meter * 1.3);
      expect(colors).toHaveLength(width * height * 4);
      expect(faces).toHaveLength(colors.length);
    },
    SLOW,
  );

  it(
    "takes its yard along",
    async () => {
      const yard = leavesAt(35, 0);
      const bare = (await pictureOf(house(), from({}))) as Portrait;
      const both = await pictureOf({ ...house(), yard }, from({}));
      expect(both?.x).toBe(bare.x);
      expect(both?.width).toBeGreaterThan(bare.width * 1.5);
    },
    SLOW,
  );

  it(
    "is nothing where it stands beside the picture, and can't be seen from within",
    async () => {
      const aside = from({ yaw: 1.2 });
      expect(await pictureOf(house(), aside)).toBeUndefined();
      const within = from({ at: [20, 6, 1] });
      await expect(pictureOf(house(), within)).rejects.toThrow(
        /behind the eye/,
      );
    },
    SLOW,
  );

  it(
    "leaves nothing behind on the chip",
    async () => {
      const chip = new PaperChip();
      const alone = await Alone.open(chip.gl, SETTING);
      const lone = { ...house(), yard: leavesAt(35, 0) };
      await alone.picture(lone, from({}));
      const { size } = chip.held;
      await Promise.all(
        [1, 2, 3].map(() => alone.picture(lone, from({ pitch: 0.01 }))),
      );
      expect(chip.held.size).toBe(size);
      alone.drop();
      expect(chip.held.size).toBe(0);
    },
    SLOW,
  );
});
