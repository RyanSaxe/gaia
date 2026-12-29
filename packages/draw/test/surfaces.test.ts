import {
  type Frame,
  type Group,
  type LightValues,
  type Piece,
  STILL,
  type Seen,
  Surfaces,
  type Thing,
  cameraOf,
  frameOf,
  sliceOf,
} from "@gaia/draw";
import {
  type Motion,
  Paint,
  Parts,
  boxOf,
  curve,
  gridOf,
  limbOf,
  sphereOf,
} from "@gaia/forms";
import {
  DOORSTEP,
  FAR,
  type WaterSheet,
  packSweeps,
  shaped,
  skinsOf,
} from "@gaia/pieces";
import { describe, expect, it } from "vitest";
import { type Drawn, PaperChip } from "./chip.ts";

const LIGHT = {} as LightValues;

/** A stone two meters wide. */
function stone(): Thing {
  const paint = new Paint(new Parts());
  const mesh = sphereOf(1, 24, 16);
  paint.washes.push({ mesh, row: 3, patch: 1, rough: 0.2 });
  const levels = [DOORSTEP, ...FAR];
  const { shapes, pools } = shaped(skinsOf([paint]), { levels });
  return { look: { shapes, pools, sweeps: [] }, radius: 1 };
}

/** A bare trunk three meters high and as thick as an arm. */
function trunk(steps = 8): Thing {
  const paint = new Paint(new Parts());
  const line = curve(
    [
      [0, 0, 0],
      [0.2, 1.5, 0],
      [0, 3, 0],
    ],
    steps,
  );
  const { surface, rings } = limbOf(line, () => 0.05);
  paint.wood.sweep(surface, rings, 3);
  const packed = packSweeps(paint.wood.sweeps);
  const sweeps = [{ patch: 1.6, rough: 0.12, packed }];
  return { look: { shapes: [], pools: [], sweeps }, radius: 1 };
}

const list = (wide: number): Float32Array => new Float32Array(3 * wide);

/** A sheet with as many triangles as `count`, so that a draw can be told by it. */
function sheet(count: number): WaterSheet {
  return {
    positions: list(3),
    index: new Uint16Array(count * 3),
    depth: list(1),
    bank: list(3),
    falling: list(1),
    flow: list(2),
    palette: 0,
    low: [0, 0, 0],
    high: [1, 0, 1],
  };
}

interface Look {
  readonly near?: Seen["near"];
  readonly pieces?: Seen["pieces"];
}

const NOTHING = { far: [], limbs: [], cells: [], buffer: {} as WebGLBuffer };
const seenOf = (away: number, { near = [], pieces = [] }: Look): Seen => {
  const stand = Float32Array.from(STILL);
  stand[2] = -away;
  const count = near.reduce((n, group) => n + group.count, 0);
  const stands = Array.from({ length: count }, () => [...stand]).flat();
  return { ...NOTHING, stands: Float32Array.from(stands), near, pieces };
};

/** What an eye sees that looks at things so many meters away. */
function frameAt(away: number, look: Look): Frame {
  const camera = cameraOf(
    { at: [0, 1, 0], yaw: 0, pitch: 0 },
    {
      upright: 0.6,
      near: 0.08,
      far: 20_000,
      width: 2560,
      height: 1440,
      fine: 2,
    },
    true,
  );
  const seen = seenOf(away, look);
  return frameOf(camera, { time: 0, shaded: 100, seen }, LIGHT);
}

const group = (build: string, away: number, count = 1): Group => ({
  build,
  kind: "rock",
  first: 0,
  count,
  things: [],
  shared: [],
  nearest: away,
  farthest: away,
  largest: 1,
});

const water = (number: number, middle: number): Piece => ({
  name: `water ${number}`,
  kind: "water",
  middle,
  edge: middle - 1,
  isShared: false,
});

function surfacesOn(chip: PaperChip): Surfaces {
  return new Surfaces(chip.gl, () => false);
}

/** The corners that are drawn of a build at a distance. */
function cornersAt(thing: Thing, away: number): number {
  const chip = new PaperChip();
  const surfaces = surfacesOn(chip);
  surfaces.holdThing("it", thing);
  surfaces.draw(frameAt(away, { near: [group("it", away)] }));
  return chip.drawn.reduce((sum, { corners }) => sum + corners, 0);
}

/** What a stone at a distance is told about shadows. */
function shadowAt(away: number): unknown {
  const chip = new PaperChip();
  const surfaces = surfacesOn(chip);
  surfaces.holdThing("stone", stone());
  surfaces.draw(frameAt(away, { near: [group("stone", away)] }));
  return chip.drawn[0]?.told["uShadowOn"];
}

/** The numbers of three waters in the order in which they are drawn. */
function orderOf(pieces: readonly Piece[]): number[] {
  const chip = new PaperChip();
  const surfaces = surfacesOn(chip);
  for (const number of [1, 2, 10]) {
    surfaces.holdStill(`water ${number}`, { sheet: sheet(number) });
  }
  surfaces.draw(frameAt(0, { pieces }));
  return chip.drawn.map(({ corners }) => corners / 3);
}

describe("surfaces", () => {
  it("draw a build at all its stands, and leave out one they don't hold", () => {
    const chip = new PaperChip();
    const surfaces = surfacesOn(chip);
    surfaces.holdThing("stone", stone());
    const near = [group("stone", 10, 7), group("nobody", 10)];
    surfaces.draw(frameAt(10, { near }));
    expect(chip.drawn.map(({ things }) => things)).toEqual([7]);
  });

  it("take fewer corners the farther away something is, and none when it is too small to see", () => {
    const corners = [5, 120, 600, 3000].map((away) => cornersAt(stone(), away));
    const [near = 0, middle = 0, far = 0, gone] = corners;
    expect(middle).toBeLessThan(near);
    expect(far).toBeLessThan(middle);
    expect(gone).toBe(0);
  });

  it("take all shadows only where the shadow maps reach", () => {
    expect([shadowAt(20), shadowAt(150)]).toEqual([1, 0.5]);
  });

  it("give back all that a build took, and tell its bytes", () => {
    const chip = new PaperChip();
    const surfaces = surfacesOn(chip);
    const before = new Set(chip.held.keys());
    const bytes = surfaces.holdThing("stone", stone());
    const own = [...chip.held].filter(([made]) => !before.has(made));
    expect(own.reduce((sum, [, n]) => sum + n, 0)).toBe(bytes);
    surfaces.release("stone");
    expect(new Set(chip.held.keys())).toEqual(before);
  });

  it("cast the shadow of a stone, and hide nothing behind one that small", () => {
    const chip = new PaperChip();
    const surfaces = surfacesOn(chip);
    surfaces.holdThing("stone", stone());
    const near = [group("stone", 5)];
    surfaces.hide(frameAt(5, { near }));
    expect(chip.drawn).toHaveLength(0);
    const matrix = Float32Array.from([
      1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
    ]);
    const seen = seenOf(5, { near });
    surfaces.cast(
      sliceOf(matrix, { from: [0, 99, 0], pixels: 20, seen, time: 0 }, LIGHT),
    );
    expect(chip.drawn).toHaveLength(1);
  });

  it("wires cloth wind displacement into both painted and depth shaders and draws flexing sheets", () => {
    const paint = new Paint(new Parts());
    const sheetMesh = gridOf((u, v) => [u, 2 - v, 0], 4, 4).withFlex(
      (_, i) => Math.floor(i / 5) / 4,
    );
    paint.washes.push({ mesh: sheetMesh, row: 3, patch: 0.6, rough: 0.08 });
    const { shapes, pools } = shaped(skinsOf([paint]), { levels: [DOORSTEP] });
    const clothThing: Thing = {
      look: { shapes, pools, sweeps: [] },
      radius: 1.5,
    };
    const chip = new PaperChip();
    const surfaces = surfacesOn(chip);
    surfaces.holdThing("cloth", clothThing);
    const near = [group("cloth", 8)];
    surfaces.draw(frameAt(8, { near }));
    const matrix = Float32Array.from([
      1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
    ]);
    surfaces.cast(
      sliceOf(
        matrix,
        { from: [0, 99, 0], pixels: 20, seen: seenOf(8, { near }), time: 2.5 },
        LIGHT,
      ),
    );
    expect(chip.drawn).toHaveLength(2);
    const [painted, shadow] = chip.drawn;
    for (const pass of [painted, shadow]) {
      expect(pass?.program).toContain("aFlex");
      expect(pass?.program).toContain("clothWind");
      expect(pass?.program).toContain("windWave");
      expect(pass?.program).toContain("uNoise");
    }
    expect(shadow?.told["uTime"]).toBe(2.5);
  });

  it("flips backface normals and animates water, foam, and flickering lamps in painted surfaces", () => {
    const chip = new PaperChip();
    const surfaces = surfacesOn(chip);
    surfaces.holdThing("stone", stone());
    surfaces.draw(frameAt(8, { near: [group("stone", 8)] }));
    const program = chip.drawn[0]?.program ?? "";
    expect(program).toContain("gl_FrontFacing");
    expect(program).toContain("isWater");
    expect(program).toContain("isFoam");
    expect(program).toContain("uTime");
    expect(program).toContain("flicker");
  });

  it("wires GPU rigid motion uniforms into painted and depth thing shaders without merging moving runs", () => {
    const spin: Motion = {
      kind: "spin",
      pivot: [0, 2.2, 0],
      axis: [0, 0, 1],
      speed: 0.85,
      phase: 0.3,
    };
    const bob: Motion = {
      kind: "bob",
      pivot: [0, 0, 0],
      amp: 0.06,
      roll: 0.04,
      speed: 1.4,
      phase: 0.5,
    };
    const sway: Motion = {
      kind: "sway",
      pivot: [1.2, 3, 0],
      axis: [1, 0, 0],
      amp: 0.1,
      speed: 1.1,
      phase: 0.2,
    };
    const paint = new Paint(new Parts());
    paint.washes.push({
      mesh: boxOf(2, 2, 2),
      row: 3,
      patch: 1,
      rough: 0.15,
    });
    paint.moving(spin).washes.push({
      mesh: gridOf((u, v) => [u, 2.2 + v, 0], 3, 3).withFlex(
        (_, i) => Math.floor(i / 4) / 3,
      ),
      row: 4,
      patch: 0.8,
      rough: 0.1,
    });
    paint.moving(bob).built.box([0, 0, 0], [1.5, 0.5, 3], 5);
    paint.moving(sway).built.box([1.2, 2.5, 0], [0.3, 0.4, 0.3], 6);

    const { shapes, pools } = shaped(skinsOf([paint]), { levels: [DOORSTEP] });
    const chip = new PaperChip();
    const surfaces = surfacesOn(chip);
    surfaces.holdThing("mill", {
      look: { shapes, pools, sweeps: [] },
      radius: 4,
    });
    const near = [group("mill", 8)];
    surfaces.draw(frameAt(8, { near }));
    expect(chip.drawn).toHaveLength(4);
    const [stat, spun, bobbed, swayed] = chip.drawn as [
      Drawn,
      Drawn,
      Drawn,
      Drawn,
    ];
    expect(chip.drawn.map((d) => d.told["uMotionKind"])).toEqual([0, 1, 2, 3]);
    expect(stat.told["uMotionPivot"]).toBeUndefined();
    expect(spun.told["uMotionPivot"]).toEqual([0, 2.2, 0]);
    expect(spun.told["uMotionAxis"]).toEqual([0, 0, 1]);
    expect(spun.told["uMotionParams"]).toEqual([0.85, 0, 0, 0.3]);
    expect(bobbed.told["uMotionParams"]).toEqual([1.4, 0.06, 0.04, 0.5]);
    expect(swayed.told["uMotionAxis"]).toEqual([1, 0, 0]);
    expect(swayed.told["uMotionParams"]).toEqual([1.1, 0.1, 0, 0.2]);
    expect(stat.program).toContain("applyRigidMotion");
    expect(stat.program).toContain("rotAxis");

    // Shadow cast and depth hide keep static & moving runs separate and set motion uniforms.
    chip.drawn.length = 0;
    const matrix = Float32Array.from([
      1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
    ]);
    surfaces.cast(
      sliceOf(
        matrix,
        { from: [0, 99, 0], pixels: 20, seen: seenOf(8, { near }), time: 1.5 },
        LIGHT,
      ),
    );
    expect(chip.drawn).toHaveLength(4);
    const [castStatic, castSpin] = chip.drawn as [Drawn, Drawn];
    expect(chip.drawn.map((d) => d.told["uMotionKind"])).toEqual([0, 1, 2, 3]);
    expect(castStatic.program).toContain("applyRigidMotion");
    expect(castSpin.told["uMotionPivot"]).toEqual([0, 2.2, 0]);

    chip.drawn.length = 0;
    surfaces.hide(frameAt(8, { near }));
    expect(chip.drawn).toHaveLength(4);
    expect(chip.drawn.map((d) => d.told["uMotionKind"])).toEqual([0, 1, 2, 3]);
  });
});

describe("waters", () => {
  it("are drawn in the same order from everywhere, because they lie on each other where one runs into another", () => {
    const from = [water(10, 5), water(1, 20), water(2, 90)];
    expect(orderOf(from)).toEqual([1, 2, 10]);
    expect(orderOf(from.toReversed())).toEqual([1, 2, 10]);
  });
});

describe("limbs", () => {
  it("take fewer corners the farther away they are, and leave in the end", () => {
    const corners = [3, 40, 6000].map((away) => cornersAt(trunk(), away));
    const [near = 0, far = 0, gone] = corners;
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
    expect(gone).toBe(0);
  });

  it("are drawn from everywhere as if nobody had looked before", () => {
    const pictures = (
      chip: PaperChip,
      away: number,
      surfaces: Surfaces,
    ): number[][] => {
      const near = builds.map((build, i) => group(build, away, 1 + i));
      chip.written.length = 0;
      surfaces.draw(frameAt(away, { near }));
      return chip.written.map((numbers) => [...numbers]);
    };
    const builds = ["a", "b", "c"];
    const planted = (chip: PaperChip): Surfaces => {
      const surfaces = surfacesOn(chip);
      for (const [i, build] of builds.entries()) {
        surfaces.holdThing(build, trunk(8 + i * 30));
      }
      return surfaces;
    };
    const walked = new PaperChip();
    const before = planted(walked);
    for (const away of [3, 12, 30, 60, 5, 90]) {
      const fresh = new PaperChip();
      const anew = pictures(fresh, away, planted(fresh));
      expect(pictures(walked, away, before)).toEqual(anew);
    }
  });

  it("of many trees are few draws", () => {
    const chip = new PaperChip();
    const surfaces = surfacesOn(chip);
    const builds = Array.from({ length: 30 }, (_, i) => `tree ${i}`);
    for (const build of builds) surfaces.holdThing(build, trunk());
    const near = builds.map((build) => group(build, 20));
    surfaces.draw(frameAt(20, { near }));
    expect(chip.drawn.length).toBeLessThan(5);
    expect(chip.drawn.some(({ things }) => things >= 30)).toBe(true);
  });
});
