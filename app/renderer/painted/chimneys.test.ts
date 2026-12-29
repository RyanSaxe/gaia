import { Paint, Parts, R, cylinderOf } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import { DOORSTEP, type Pool, shaped, skinsOf } from "@gaia/pieces";
import { describe, expect, it } from "vitest";
import type { ThingRecord } from "../../builder/records.ts";
import { chimneyMouthsOf, chimneysOf } from "./painter.ts";

function poolOf(build: (paint: Paint) => void): Pool {
  const paint = new Paint(new Parts());
  build(paint);
  const { pools } = shaped(skinsOf([paint]), { levels: [DOORSTEP] });
  return pools[0] as Pool;
}

function thingWith(
  overrides: Partial<ThingRecord> & { readonly pools?: readonly Pool[] },
): ThingRecord {
  const { pools = [], ...rest } = overrides;
  return {
    type: "thing",
    build: "home|minor|thriving|1",
    kind: "home",
    radius: 4,
    height: 6,
    front: 0,
    look: {
      pools,
      shapes: [],
      bags: {},
      placed: [],
      low: [-4, 0, -4],
      high: [4, 6, 4],
    },
    isSoftNear: false,
    solids: [],
    lamps: [],
    ...rest,
  } as unknown as ThingRecord;
}

describe("chimney mouth resolution", () => {
  it("prefers explicit thing.chimneys and transforms them by stand", () => {
    const potPool = poolOf(({ built }) => {
      built.add(cylinderOf(0.1, 0.12, 0.36, 8).shifted(0, 6, 0), R.clay);
    });
    const explicit: readonly Vec3[] = [
      [1, 5.2, -0.5],
      [-2, 4.8, 1],
    ];
    const thing = thingWith({ pools: [potPool], chimneys: explicit });
    expect(chimneyMouthsOf(thing)).toEqual(explicit);

    const vents = chimneysOf(
      {
        start: { x: 0, z: 0, yaw: 0 },
        things: [
          {
            id: "far",
            build: thing.build,
            stand: { at: [30, 0, 0], scale: 1, yaw: 0, lean: [0, 0] },
          },
          {
            id: "near",
            build: thing.build,
            stand: { at: [5, 2, 0], scale: 2, yaw: Math.PI / 2, lean: [0, 0] },
          },
        ],
      },
      new Map([[thing.build, chimneyMouthsOf(thing)]]),
    );
    expect(vents).toHaveLength(4);
    expect(vents[0]?.at[0]).toBeCloseTo(4, 3);
    expect(vents[0]?.at[1]).toBeCloseTo(2 + 5.2 * 2, 3);
    expect(vents[0]?.at[2]).toBeCloseTo(-2, 3);
    expect(vents[1]?.at[0]).toBeCloseTo(7, 3);
    expect(vents[1]?.at[1]).toBeCloseTo(2 + 4.8 * 2, 3);
    expect(vents[1]?.at[2]).toBeCloseTo(4, 3);
    expect(vents[2]?.at[0]).toBeGreaterThan(25);
  });

  it("honors explicit empty chimneys without falling back to pool scanning", () => {
    const potPool = poolOf(({ built }) => {
      built.add(cylinderOf(0.1, 0.12, 0.36, 8).shifted(0, 6, 0), R.clay);
    });
    const derelict = thingWith({ pools: [potPool], chimneys: [] });
    expect(chimneyMouthsOf(derelict)).toEqual([]);
  });

  it("scans fallback clay pots on working kinds, landmarks and low brick ovens", () => {
    const potPool = poolOf(({ built }) => {
      built.add(cylinderOf(0.1, 0.12, 0.36, 8).shifted(1.2, 5.4, -0.8), R.clay);
    });
    const archive = thingWith({
      kind: "working",
      build: "working|notable|sound|kind=archive|42",
      pools: [potPool],
    });
    expect(chimneyMouthsOf(archive)).toHaveLength(1);
    expect(chimneyMouthsOf(archive)[0]?.[0]).toBeCloseTo(1.2, 1);

    const landmark = thingWith({
      kind: "landmark",
      build: "landmark|major|thriving|form=keep|11",
      pools: [potPool],
    });
    expect(chimneyMouthsOf(landmark)).toHaveLength(1);

    const ruinedLandmark = thingWith({
      kind: "landmark",
      build: "landmark|major|ruined|form=keep|11",
      pools: [potPool],
    });
    expect(chimneyMouthsOf(ruinedLandmark)).toEqual([]);

    const ovenPool = poolOf(({ built }) => {
      built.add(cylinderOf(0.11, 0.15, 0.8, 8).shifted(0, 2.0, 0.3), R.clay);
    });
    const brickOven = thingWith({
      kind: "yardcraft",
      build: "yardcraft|minor|thriving|kind=brick-oven|7",
      pools: [ovenPool],
    });
    const mouths = chimneyMouthsOf(brickOven);
    expect(mouths).toHaveLength(1);
    expect(mouths[0]?.[1]).toBeGreaterThan(2.0);
  });

  it("picks the highest compact cluster when two chimneys share height, while rejecting a continuous clay ridge", () => {
    const twinChimneys = poolOf(({ built }) => {
      built.add(cylinderOf(0.1, 0.12, 0.36, 8).shifted(-3, 6.2, 0), R.clay);
      built.add(cylinderOf(0.1, 0.12, 0.36, 8).shifted(3, 6.18, 0), R.clay);
    });
    const twinHome = thingWith({ pools: [twinChimneys] });
    const mouths = chimneyMouthsOf(twinHome);
    expect(mouths).toHaveLength(1);
    expect(Math.abs(mouths[0]?.[0] ?? 0)).toBeCloseTo(3, 1);

    const longRidge = poolOf(({ built }) => {
      for (let i = 0; i < 20; i++) {
        built.box([-3 + i * 0.3, 6.0, 0], [0.28, 0.16, 0.25], R.clay);
      }
    });
    const bareTiledRoof = thingWith({ pools: [longRidge] });
    expect(chimneyMouthsOf(bareTiledRoof)).toEqual([]);
  });
});
