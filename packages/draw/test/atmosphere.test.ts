import {
  Atmosphere,
  type Frame,
  type LightValues,
  STILL,
  cameraOf,
  chimneysAt,
  frameOf,
} from "@gaia/draw";
import { describe, expect, it } from "vitest";
import { PaperChip } from "./chip.ts";

const LIGHT = {} as LightValues;
const NOTHING = {
  near: [],
  far: [],
  limbs: [],
  pieces: [],
  cells: [],
  stands: STILL,
  buffer: {} as WebGLBuffer,
};

function frameWith(
  overrides: Partial<Pick<Frame, "isBare" | "hasNear" | "isOfParts">> = {},
): Frame {
  const camera = cameraOf(
    { at: [0, 2, 0], yaw: 0, pitch: 0 },
    { upright: 0.6, near: 0.08, far: 1000, width: 1280, height: 800, fine: 2 },
    true,
  );
  return frameOf(
    camera,
    { time: 4, shaded: 100, seen: NOTHING, ...overrides },
    LIGHT,
  );
}

describe("living atmosphere", () => {
  it("draws motes alone when no chimneys exist, and motes plus smoke when vents are set", () => {
    const chip = new PaperChip();
    const atmosphere = new Atmosphere(chip.gl);
    atmosphere.draw(frameWith());
    expect(chip.drawn).toHaveLength(0);

    atmosphere.blend(frameWith());
    expect(chip.drawn).toHaveLength(1);
    expect(chip.drawn[0]?.things).toBe(520);

    chip.drawn.length = 0;
    const vents = chimneysAt([[1, 6, -2]], {
      at: [10, 0, -20],
      yaw: Math.PI / 2,
      scale: 1.5,
    });
    expect(vents).toHaveLength(1);
    expect(vents[0]?.at[1]).toBeCloseTo(9, 4);
    atmosphere.setVents(vents);
    atmosphere.blend(frameWith());
    expect(chip.drawn).toHaveLength(2);
    expect(chip.drawn[0]?.things).toBe(22);
    expect(chip.drawn[1]?.things).toBe(520);

    atmosphere.drop();
    expect(chip.held.size).toBe(0);
  });

  it("skips bare, far-only, and part-id pictures", () => {
    const chip = new PaperChip();
    const atmosphere = new Atmosphere(chip.gl, [
      { at: [0, 8, -12], scale: 1, seed: 0.25 },
    ]);
    for (const flags of [
      { isBare: true },
      { hasNear: false },
      { isOfParts: true },
    ]) {
      chip.drawn.length = 0;
      atmosphere.blend(frameWith(flags));
      expect(chip.drawn).toHaveLength(0);
    }
    atmosphere.drop();
    expect(chip.held.size).toBe(0);
  });
});
