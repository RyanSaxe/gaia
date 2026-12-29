import {
  Atmosphere,
  type Frame,
  type LightValues,
  type MoteHabitat,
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

const habitatWith = (span: number): MoteHabitat => ({
  n: 4,
  span,
  minY: -2,
  rangeY: 18,
  data: new Uint8Array(4 * 4 * 2).fill(200),
});

describe("living atmosphere", () => {
  it("draws distant birds and motes without chimneys, plus smoke when vents are set", () => {
    const chip = new PaperChip();
    const atmosphere = new Atmosphere(chip.gl);
    atmosphere.draw(frameWith());
    expect(chip.drawn).toHaveLength(0);

    atmosphere.blend(frameWith());
    expect(chip.drawn).toHaveLength(2);
    expect(chip.drawn[0]?.things).toBe(16);
    expect(chip.drawn[1]?.things).toBe(180);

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
    expect(chip.drawn).toHaveLength(3);
    expect(chip.drawn[0]?.things).toBe(16);
    expect(chip.drawn[1]?.things).toBe(22);
    expect(chip.drawn[2]?.things).toBe(180);

    atmosphere.drop();
    expect(chip.held.size).toBe(0);
  });

  it("uploads, binds, replaces, and frees the baked RG8 habitat texture cleanly", () => {
    const chip = new PaperChip();
    const atmosphere = new Atmosphere(chip.gl);

    atmosphere.setHabitat(habitatWith(240));
    atmosphere.blend(frameWith());
    expect(chip.drawn).toHaveLength(2);
    expect(chip.drawn[0]?.told["uHabitatInfo"]).toEqual(
      new Float32Array([240, -2, 18, 1]),
    );
    expect(chip.drawn[1]?.told["uHabitatInfo"]).toEqual(
      new Float32Array([240, -2, 18, 1]),
    );
    expect(chip.allocated).toContainEqual([4, 4]);

    // Replacing habitat deletes the previous texture so GPU resources never leak.
    atmosphere.setHabitat(habitatWith(320));
    atmosphere.blend(frameWith());
    expect(chip.drawn[2]?.told["uHabitatInfo"]).toEqual(
      new Float32Array([320, -2, 18, 1]),
    );
    expect(chip.drawn[3]?.told["uHabitatInfo"]).toEqual(
      new Float32Array([320, -2, 18, 1]),
    );

    atmosphere.drop();
    expect(chip.held.size).toBe(0);
  });

  it("gates sky birds to daytime/dusk and compiles clean, bounded GLSL", () => {
    const chip = new PaperChip();
    const atmosphere = new Atmosphere(chip.gl);
    expect(atmosphere.programs).toHaveLength(3);

    atmosphere.blend(frameWith());
    const birdsProgram = chip.drawn[0]?.program ?? "";
    expect(birdsProgram).toContain("smoothstep(0.36, 0.56, beamG)");
    expect(birdsProgram).toContain(
      "clamp(aFlock.z + aBird.z + bob, 22.0, 52.0)",
    );
    expect(birdsProgram).toContain("vFlap");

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
