import type { Vec3 } from "@gaia/numbers";
import { lightAt } from "@gaia/sky";
import { describe, expect, it } from "vitest";
import {
  type Drawn,
  type Lighting,
  type LightValues,
  type Seen,
  Shadows,
  type Slice,
  UNITS,
} from "@gaia/draw";
import { PaperChip } from "./chip.ts";

const THINGS = 240;
/** Things of three builds, all of them in reach of every map. */
const SEEN: Seen = {
  stands: new Float32Array(THINGS * 8),
  buffer: {},
  near: [100, 1, 139].map((count, i) => ({
    build: `build ${i}`,
    kind: "tree",
    first: [0, 100, 101][i] as number,
    count,
    things: Array.from({ length: count }, (_, k) => k),
    shared: Array.from({ length: count }, () => 0),
    nearest: 0,
    farthest: 0,
    largest: 1,
  })),
  far: [],
  limbs: [],
  pieces: [],
  cells: [],
};
const standsIn = ({ seen }: Slice): number[] =>
  seen.near.flatMap(({ first, count }) =>
    Array.from({ length: count }, (_, i) => first + i),
  );

const at = (x: number): Vec3 => [x, 2, 0];

const STEP = 1 / 60;
const NOON = 11;
const lit = (clock: number): Lighting => {
  const fall = lightAt(clock);
  const values = { uSun: fall.from } as unknown as LightValues;
  return { fall, values } as unknown as Lighting;
};

/** Shadows with the stands that every picture casts. */
function watched(chip = new PaperChip()): {
  readonly shadows: Shadows;
  readonly castIn: (go: () => void) => number[];
} {
  let cast: number[] = [];
  const drawer: Drawn = {
    programs: [],
    draw: (): void => {},
    cast: (slice): void => void cast.push(...standsIn(slice)),
    drop: (): void => {},
  };
  const shadows = new Shadows(chip.gl, {
    castersIn: (): Seen => SEEN,
    drawers: [drawer],
    ground: (): number => 0,
  });
  return {
    shadows,
    castIn: (go): number[] => {
      cast = [];
      go();
      return cast;
    },
  };
}
/** The pictures of a shadow that shaders read now. */
const readIn = ({ pictures, gl }: PaperChip): unknown[] =>
  [UNITS.uShadow, UNITS.uShadowB, UNITS.uShadeSpan].map((unit) =>
    pictures.get(String(gl.TEXTURE0) + String(unit)),
  );

/** Which way the light of a map falls, whatever place the map stands at. */
const wayOf = (lookup: unknown): string =>
  Array.from((lookup as Float32Array).subarray(0, 11), (v) =>
    v.toFixed(6),
  ).join();

describe("the shadows of a walk", () => {
  it("are made in slices, each thing once, and no picture waits for a whole map", () => {
    const { shadows, castIn } = watched();
    const first = castIn(() => shadows.step(at(0), lit(NOON), STEP));
    expect(first).toHaveLength(THINGS);
    const all: number[] = [];
    for (let i = 1; i <= 600; i++) {
      const now = castIn(() => shadows.step(at(i * 0.025), lit(NOON), STEP));
      expect(now.length).toBeLessThanOrEqual(Math.ceil(THINGS / 12));
      all.push(...now);
    }
    // From 0 to 15 meters one more map is made, and after the edge at 8 the first one is still there.
    expect(all).toHaveLength(THINGS);
    expect(new Set(all).size).toBe(THINGS);
  });

  it("are not made again for whoever goes to and fro over an edge", () => {
    const { shadows, castIn } = watched();
    const walk = (): void => {
      for (let i = 0; i < 2400; i++) {
        shadows.step(at(8 - 4 * Math.cos(i / 60)), lit(NOON), STEP);
      }
    };
    // One map for each side.
    expect(castIn(walk)).toHaveLength(2 * THINGS);
  });

  it("are those of whoever looks, however many do so on one chip", () => {
    const chip = new PaperChip();
    const [walk, visit] = [watched(chip).shadows, watched(chip).shadows];
    walk.step(at(0), lit(NOON), STEP);
    const own = readIn(chip);
    visit.step(at(90), lit(9), STEP);
    const theirs = readIn(chip);
    expect(theirs.filter((picture) => own.includes(picture))).toEqual([]);
    walk.step(at(0.1), lit(NOON), STEP);
    for (const [i, picture] of readIn(chip).entries()) {
      expect(picture).toBe(own[i]);
    }
  });

  it("turn with the sun and never jump, whichever edges are crossed meanwhile", () => {
    const { shadows } = watched();
    let turns = 0;
    let before = shadows.step([0, 2, 0], lit(9), STEP).values;
    for (let i = 1; i <= 4000; i++) {
      const eye: Vec3 = [i * 0.03, 2, i * 0.02];
      const { values } = shadows.step(eye, lit(9 + i / 3600), STEP);
      const hasNewWay = wayOf(values.uShadowM) !== wayOf(before.uShadowM);
      if (hasNewWay) {
        turns++;
        // The light had turned to that very map before it came to the front.
        expect(wayOf(values.uShadowM)).toBe(wayOf(before.uShadowMB));
        expect(before.uTurn).toBeGreaterThan(0.85);
      }
      before = values;
    }
    expect(turns).toBeGreaterThan(20);
  });

  it("are there at once where somebody lands, and under a sun that was set", () => {
    const { shadows, castIn } = watched();
    shadows.step([0, 2, 0], lit(9), STEP);
    const land = castIn(() => shadows.step([300, 2, 80], lit(9), STEP));
    expect(land).toHaveLength(THINGS);
    const set = castIn(() => shadows.step([300, 2, 80], lit(15), STEP));
    expect(set).toHaveLength(THINGS);
  });

  it("can be made ready for a far place, and the first picture there makes none", () => {
    const { shadows, castIn } = watched();
    const there: Vec3 = [300, 2, 80];
    shadows.step([0, 2, 0], lit(9), STEP);
    for (let i = 0; i < 12; i++) {
      const now = castIn(() => {
        expect(shadows.approach(there, lit(9))).toBe(false);
      });
      expect(now).toHaveLength(THINGS / 12);
    }
    expect(shadows.approach(there, lit(9))).toBe(true);
    expect(castIn(() => shadows.step(there, lit(9), STEP))).toEqual([]);
  });
});
