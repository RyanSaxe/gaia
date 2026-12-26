import type { Vec3 } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import {
  type Eye,
  type Lens,
  PER_STAND,
  cameraOf,
  isInside,
  packedColors,
  writeStand,
} from "@gaia/draw";

const LENS: Lens = {
  upright: Math.PI / 3,
  near: 0.1,
  far: 1000,
  width: 1600,
  height: 900,
  fine: 2,
};
/** On a hill, looking toward +x and down. */
const EYE: Eye = { at: [10, 5, -20], yaw: -Math.PI / 2, pitch: -0.3 };
const ahead = (meters: number): Vec3 => [
  10 + Math.cos(0.3) * meters,
  5 - Math.sin(0.3) * meters,
  -20,
];

function onFilm(matrix: Float32Array, [x, y, z]: Vec3): number[] {
  const row = (k: number): number =>
    (matrix[k] as number) * x +
    (matrix[k + 4] as number) * y +
    (matrix[k + 8] as number) * z +
    (matrix[k + 12] as number);
  return [0, 1, 2].map((k) => row(k) / row(3));
}

describe("a camera", () => {
  it("has what lies straight ahead in its middle, and near / distance as its depth", () => {
    const { matrix } = cameraOf(EYE, LENS, true);
    const [x, y, depth] = onFilm(matrix, ahead(40));
    expect(x).toBeCloseTo(0, 5);
    expect(y).toBeCloseTo(0, 5);
    expect(depth).toBeCloseTo(0.1 / 40, 7);
  });

  it("has the usual depth from -1 to 1 on a chip that can't turn it round", () => {
    const { matrix } = cameraOf(EYE, LENS, false);
    expect(onFilm(matrix, ahead(LENS.near))[2]).toBeCloseTo(-1, 4);
    expect(onFilm(matrix, ahead(LENS.far))[2]).toBeCloseTo(1, 4);
  });

  it("shows a meter as large as its pixels say", () => {
    const { matrix, pixels } = cameraOf(EYE, LENS, true);
    const [x, y, z] = ahead(20);
    const [side = 0] = onFilm(matrix, [x, y, z + 1]);
    expect(side * (LENS.width / 2)).toBeCloseTo(pixels / 20, 2);
  });

  it("knows which balls may be in the picture, whichever way the depth runs", () => {
    for (const isTurned of [true, false]) {
      const { planes } = cameraOf(EYE, LENS, isTurned);
      expect(isInside(planes, ahead(40), 1)).toBe(true);
      expect(isInside(planes, ahead(-5), 1)).toBe(false);
      expect(isInside(planes, ahead(-5), 6)).toBe(true);
      expect(isInside(planes, ahead(1200), 1)).toBe(false);
    }
  });
});

describe("a stand on the chip", () => {
  it("keeps its colors as shaders read them", () => {
    const colors = packedColors([3, 5, 0.25]);
    expect([
      colors % 16,
      Math.floor(colors / 16) % 16,
      Math.floor(colors / 256),
    ]).toEqual([3, 5, 250]);
  });

  it("stands where it should in a list, turned back by the way its front looks", () => {
    const list = new Float32Array(2 * PER_STAND);
    writeStand(
      list,
      1,
      { at: [1, 2, 3], yaw: 1.5, scale: 2, lean: [0, 0] },
      0.5,
    );
    expect(Array.from(list.slice(PER_STAND))).toEqual([1, 2, 3, 2, 1, 0, 0, 1]);
  });
});
