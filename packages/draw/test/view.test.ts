import type { Vec3 } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import {
  type Camera,
  type Eye,
  type Lens,
  type LightValues,
  PER_STAND,
  cameraOf,
  cutOut,
  frameOf,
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
      expect(isInside(planes, ...ahead(40), 1)).toBe(true);
      expect(isInside(planes, ...ahead(-5), 1)).toBe(false);
      expect(isInside(planes, ...ahead(-5), 6)).toBe(true);
      expect(isInside(planes, ...ahead(1200), 1)).toBe(false);
    }
  });
});

/** Where something lies in a picture, in pixels from its upper left, and its depth. */
const spotIn = ({ matrix, film }: Camera, at: Vec3): number[] => {
  const [u = 0, v = 0, depth = 0] = onFilm(matrix, at);
  return [((1 + u) / 2) * film.width, ((1 - v) / 2) * film.height, depth];
};

describe("a part cut out of a picture", () => {
  const camera = cameraOf(EYE, LENS, true);
  it("shows everything at the pixel it has in the whole", () => {
    const part = cutOut(camera, { x: 1217, y: 33, width: 301, height: 187 });
    for (const [x, y, z] of [ahead(8), ahead(300)]) {
      const at: Vec3 = [x, y + 2, z + 3];
      const [u = 0, v = 0, depth = 0] = spotIn(camera, at);
      const [a = 0, b = 0, deep] = spotIn(part, at);
      expect(a + 1217).toBeCloseTo(u, 2);
      expect(b + 33).toBeCloseTo(v, 2);
      expect(deep).toBeCloseTo(depth, 9);
    }
    expect(part.pixels).toBe(camera.pixels);
  });

  it("knows which balls may be in it", () => {
    const left = cutOut(camera, { x: 0, y: 0, width: 400, height: 900 });
    const middle = cutOut(camera, { x: 700, y: 350, width: 200, height: 200 });
    expect(isInside(left.planes, ...ahead(40), 1)).toBe(false);
    expect(isInside(middle.planes, ...ahead(40), 1)).toBe(true);
    expect(isInside(middle.planes, ...ahead(1200), 1)).toBe(false);
  });

  it("tells shaders where it lies, and how much farther things reach in it", () => {
    const seen = { near: [], far: [], limbs: [], pieces: [], cells: [] };
    const stands = { stands: new Float32Array(0), buffer: {} as WebGLBuffer };
    const valuesOf = (of: Camera): Record<string, unknown> =>
      frameOf(
        of,
        { time: 0, shaded: 0, seen: { ...seen, ...stands } },
        {} as LightValues,
      ).values;
    const part = cutOut(camera, { x: 400, y: 100, width: 400, height: 300 });
    expect(valuesOf(camera)["uFilmAt"]).toEqual([0, 0]);
    // From the lower edge there are 900 - 100 - 300 pixels to it.
    expect(valuesOf(part)["uFilmAt"]).toEqual([400, 500]);
    const [side = 0, up = 0] = valuesOf(camera)["uReach"] as number[];
    const [wider = 0, higher = 0] = valuesOf(part)["uReach"] as number[];
    expect(wider).toBeGreaterThan(side * 2);
    expect(higher).toBeGreaterThan(up * 2);
  });

  it("can be cut again", () => {
    const [x, y] = [300, 200];
    const part = cutOut(camera, { x, y, width: 800, height: 500 });
    const again = cutOut(part, { x: 100, y: 50, width: 64, height: 64 });
    const once = cutOut(camera, { x: 400, y: 250, width: 64, height: 64 });
    again.matrix.forEach((value, i) => {
      expect(value).toBeCloseTo(once.matrix[i] as number, 3);
    });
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
