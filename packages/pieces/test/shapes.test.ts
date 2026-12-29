import {
  type Motion,
  Paint,
  Parts,
  Surface,
  boxOf,
  gridOf,
  motionUnder,
  poseOf,
  pour,
  sphereOf,
} from "@gaia/forms";
import {
  DOORSTEP,
  FAR,
  MIDDLE,
  type Pool,
  type Shape,
  type Shapes,
  type Skin,
  farther,
  shaped,
  skinsOf,
  together,
} from "@gaia/pieces";
import { describe, expect, it } from "vitest";

const LEVELS = [DOORSTEP, MIDDLE, ...FAR];
const PLAIN = { row: 3, patch: 1, rough: 0.2 };

type Place = readonly [x: number, y: number, z: number];

/** The places that a pool's corners lie at, as the page finds them. */
function placesOf({ corners, stride, low, step, up }: Pool): Place[] {
  const view = new DataView(corners.buffer);
  return Array.from({ length: corners.length / stride }, (_, i) => {
    const at = (a: number): number => view.getUint16(i * stride + a * 2, true);
    return [
      low[0] + at(0) * step,
      low[1] + at(1) * up,
      low[2] + at(2) * step,
    ] as const;
  });
}

const strayOf = ({ error = -1 }: Shape): number => error;

const decodeHalf = (half: number): number => {
  const sign = (half & 0x8000) === 0 ? 1 : -1;
  const exponent = (half >> 10) & 31;
  const rest = half & 1023;
  return exponent === 0
    ? sign * 2 ** -14 * (rest / 1024)
    : sign * 2 ** (exponent - 15) * (1 + rest / 1024);
};

const tonesOf = (skin: Skin): number[] => {
  const view = new DataView(
    skin.corners.buffer,
    skin.corners.byteOffset,
    skin.corners.byteLength,
  );
  return Array.from({ length: skin.count }, (_, i) =>
    decodeHalf(view.getUint16(i * skin.stride + 16, true)),
  );
};
const farthest = (shapes: readonly Shape[]): Shape =>
  shapes.reduce((a, b) => (strayOf(b) > strayOf(a) ? b : a));

function shapedPaint(add: (paint: Paint) => void, how = {}): Shapes {
  const paint = new Paint(new Parts());
  add(paint);
  return shaped(skinsOf([paint]), how);
}

/** Level at both ends of the line at x = 4 and curved between them. */
const heightAt = (x: number, z: number): number =>
  Math.max(0.5, Math.sin(x * 3 + z));

/** The corners of a piece of rolling ground, four meters long, that was packed alone. */
function groundFrom(x0: number, wide: number): Place[] {
  const mesh = gridOf(
    (u, v) => [x0 + v * wide, heightAt(x0 + v * wide, u * 4), u * 4],
    12,
    12,
  );
  const { pools } = shapedPaint(
    ({ washes }) => washes.push({ ...PLAIN, mesh }),
    { isStill: true, lockRim: true, levels: [DOORSTEP] },
  );
  return placesOf(pools[0] as Pool);
}

/** Where corners lie along the line at x = 4. */
const rimOf = (places: readonly Place[]): Place[] =>
  places
    .filter(([x]) => Math.abs(x - 4) < 1e-3)
    .toSorted((a, b) => a[2] - b[2]);

/** The heights and depths of the corners at x = 0. */
const leftRimOf = (pool: Pool): ReadonlySet<string> =>
  new Set(
    placesOf(pool).flatMap(([x, y, z]) => (x === 0 ? [`${y},${z}`] : [])),
  );

/** One ball at every level, which the tests only read. */
const ball = shapedPaint(
  ({ washes }) => washes.push({ ...PLAIN, mesh: sphereOf(1.5, 60, 40) }),
  { levels: LEVELS },
);

describe("surfaces", () => {
  it("take fewer triangles the farther they may stray", () => {
    const levels = ball.shapes.toSorted((a, b) => strayOf(a) - strayOf(b));
    const lengths = levels.map(({ index }) => index.length);
    expect(levels.length).toBeGreaterThan(3);
    expect(new Set(levels.map(strayOf)).size).toBe(levels.length);
    expect(lengths).toEqual(lengths.toSorted((a, b) => b - a));
    expect(lengths.at(-1)).toBeLessThan((lengths[0] as number) / 10);
  });

  it("keep their outline from afar", () => {
    const { shapes, pools } = ball;
    const { corners } = farthest(shapes);
    const places = placesOf(pools[0] as Pool).slice(0, corners);
    for (const axis of [0, 1, 2] as const) {
      const reach = places.map((place) => place[axis]);
      expect(Math.max(...reach)).toBeGreaterThan(1.5 - 0.7);
      expect(Math.max(...reach)).toBeLessThan(1.5 + 0.7);
      expect(Math.min(...reach)).toBeLessThan(-1.5 + 0.7);
    }
  });

  it("lose a doorknob from afar and keep the house", () => {
    const { shapes, pools } = shapedPaint(
      ({ built }) => {
        built.box([0, 2, 0], [6, 4, 5], 20);
        built.box([0, 6.5, 0], [0.05, 0.05, 0.05], 24);
      },
      { levels: LEVELS },
    );
    const { corners } = farthest(shapes);
    const heights = placesOf(pools[0] as Pool)
      .slice(0, corners)
      .map(([, y]) => y);
    expect(Math.max(...heights)).toBeCloseTo(4, 1);
  });

  it("of neighbors still meet when each is packed alone", () => {
    const rim = rimOf(groundFrom(0, 4));
    expect(rim).toHaveLength(13);
    const other = rimOf(groundFrom(4, 6));
    expect(other.map(([, , z]) => z)).toEqual(rim.map(([, , z]) => z));
    for (const [i, [, y]] of rim.entries()) {
      expect(other[i]?.[1]).toBeCloseTo(y, 3);
    }
  });

  it("that touch nothing get a finer box of their own", () => {
    const { pools } = shapedPaint(
      ({ washes }) => {
        washes.push({ ...PLAIN, mesh: boxOf(900, 1, 900) });
        washes.push({ ...PLAIN, mesh: boxOf(1, 1, 1), apart: true });
      },
      { isStill: true },
    );
    const [land, twig] = pools.map(({ step }) => step);
    expect(twig).toBeLessThan((land as number) / 100);
  });

  it("of a wide land get a coarser step with the same rim", () => {
    const wide = 16;
    const mesh = gridOf(
      (u, v) => [v * wide, Math.sin(v * 5 + u * 3), u * wide],
      30,
      30,
    );
    const near = shapedPaint(({ washes }) => washes.push({ ...PLAIN, mesh }), {
      isStill: true,
      lockRim: true,
      levels: [DOORSTEP],
    });
    const { shapes, pools } = farther(near, 0.25);
    expect(shapes.map(strayOf)).toEqual([0, 0.25]);
    const [fine, coarse] = shapes as [Shape, Shape];
    expect(coarse.index.length).toBeLessThan(fine.index.length / 2);
    const rims = pools.map(leftRimOf);
    expect(rims[0]?.size).toBeGreaterThan(20);
    expect(rims[1]).toEqual(rims[0]);
  });

  it("packs cloth flex at zero cost for rigid pools and preserves pinned and hem weights across LODs", () => {
    const rigid = shapedPaint(
      ({ washes }) => washes.push({ ...PLAIN, mesh: boxOf(1, 1, 1) }),
      { levels: [DOORSTEP] },
    );
    expect(rigid.pools[0]?.hasFlex).toBeUndefined();
    expect(rigid.pools[0]?.stride).toBe(12);

    const cloth = gridOf((u, v) => [u, 2 - v, 0], 6, 6).withFlex((_, i) => {
      const row = Math.floor(i / 7);
      return row === 0 ? 0 : (row / 6) ** 1.35;
    });
    const paint = new Paint(new Parts());
    paint.washes.push({ ...PLAIN, mesh: cloth });
    paint.built.box([0, 0.5, 0], [0.1, 2, 0.1], 3);
    const skins = skinsOf([paint]);
    // Together keeps cloth skins separate so their flex channel is never stripped.
    expect(together(skins).some((skin) => skin.flex !== undefined)).toBe(true);
    const { pools } = shaped(skins, { levels: [DOORSTEP, MIDDLE] });
    const rigidPool = pools.find((p) => !p.hasFlex);
    const clothPool = pools.find((p) => p.hasFlex === true);
    expect(rigidPool?.stride).toBe(12);
    expect(clothPool?.stride).toBe(16);
    const bytes = clothPool?.corners ?? new Uint8Array(0);
    const flexValues = Array.from(
      { length: bytes.length / 16 },
      (_, i) => bytes[i * 16 + 12] as number,
    );
    expect(Math.min(...flexValues)).toBe(0);
    expect(Math.max(...flexValues)).toBe(255);
  });

  it("preserves Surface.tone on Paint.washes through packing and pour()", () => {
    const base = gridOf((u, v) => [u, v, 0], 2, 2);
    const tones = Float32Array.from({ length: base.count }, (_, i) =>
      i % 2 === 0 ? -0.25 : 0.35,
    );
    const toned = new Surface(base.positions, base.normals, base.index, tones);

    const part = new Paint(new Parts());
    part.washes.push({ ...PLAIN, mesh: toned });

    const directTones = tonesOf(skinsOf([part])[0] as Skin);
    expect(Math.min(...directTones)).toBeCloseTo(-0.25, 2);
    expect(Math.max(...directTones)).toBeCloseTo(0.35, 2);

    const mounted = new Paint(new Parts());
    pour(mounted, part, [1, 2, 3], Math.PI / 4);
    const pouredTones = tonesOf(skinsOf([mounted])[0] as Skin);
    expect(Math.min(...pouredTones)).toBeCloseTo(-0.25, 2);
    expect(Math.max(...pouredTones)).toBeCloseTo(0.35, 2);

    // Explicit wash.tone still overrides Surface.tone.
    const override = new Paint(new Parts());
    override.washes.push({
      ...PLAIN,
      mesh: toned,
      tone: new Float32Array(base.count).fill(0.15),
    });
    const overrideTones = tonesOf(skinsOf([override])[0] as Skin);
    expect(Math.min(...overrideTones)).toBeCloseTo(0.15, 2);
    expect(Math.max(...overrideTones)).toBeCloseTo(0.15, 2);
  });

  it("keeps Paint.moving() skins separate from static masonry at zero extra vertex bytes and preserves Shape.motion across LODs", () => {
    const spin: Motion = {
      kind: "spin",
      pivot: [0, 2, 0],
      axis: [0, 0, 1],
      speed: 0.75,
      phase: 0.4,
    };
    const sway: Motion = {
      kind: "sway",
      pivot: [1, 3, 0],
      axis: [1, 0, 0],
      amp: 0.12,
    };
    const paint = new Paint(new Parts());
    paint.built.box([0, 1, 0], [2, 2, 2], 3);
    const wheel = paint.moving(spin);
    wheel.built.box([0, 2, 0.2], [1.5, 1.5, 0.2], 3);
    wheel.washes.push({
      ...PLAIN,
      mesh: sphereOf(0.4, 16, 12).shifted(0, 2, 0),
    });
    const lantern = paint.moving(sway);
    lantern.built.box([1, 2.5, 0], [0.3, 0.5, 0.3], 3);

    const skins = skinsOf([paint]);
    expect(skins.some((s) => s.motion === undefined)).toBe(true);
    expect(skins.some((s) => s.motion?.kind === "spin")).toBe(true);
    expect(skins.some((s) => s.motion?.kind === "sway")).toBe(true);

    const { shapes, pools } = shaped(skins, { levels: [DOORSTEP, MIDDLE] });
    const staticShapes = shapes.filter((s) => s.motion === undefined);
    const spinShapes = shapes.filter((s) => s.motion?.kind === "spin");
    const swayShapes = shapes.filter((s) => s.motion?.kind === "sway");
    expect(staticShapes.length).toBeGreaterThan(0);
    expect(spinShapes.length).toBeGreaterThan(0);
    expect(swayShapes.length).toBeGreaterThan(0);

    // Static, spin, and sway parts never share a corner pool and add zero extra vertex bytes.
    const staticPools = new Set(staticShapes.map((s) => s.pool));
    const spinPools = new Set(spinShapes.map((s) => s.pool));
    const swayPools = new Set(swayShapes.map((s) => s.pool));
    for (const p of spinPools) {
      expect(staticPools.has(p)).toBe(false);
      expect(swayPools.has(p)).toBe(false);
    }
    for (const pool of pools) {
      expect(pool.stride).toBe(12);
    }
  });

  it("transforms movingParts pivot and axis through pour() and Matrix4 poses", () => {
    const wheel = new Paint(new Parts());
    wheel
      .moving({
        kind: "spin",
        pivot: [0, 1.8, 0],
        axis: [0, 0, 1],
        speed: 0.9,
        phase: 0.2,
      })
      .built.box([0, 1.8, 0], [1, 1, 0.2], 3);
    wheel
      .moving({ kind: "bob", pivot: [0, 0.2, 1], amp: 0.08 })
      .built.box([0, 0.2, 1], [0.5, 0.2, 0.5], 3);

    const mill = new Paint(new Parts());
    // Quarter-turn around +Y: [0, 0, 1] -> [1, 0, 0]
    pour(mill, wheel, [4, 0.5, -2], Math.PI / 2);

    const [spinPart, bobPart] = mill.movingParts;
    expect(spinPart?.motion.kind).toBe("spin");
    const spinMotion = spinPart?.motion as Extract<Motion, { kind: "spin" }>;
    expect(spinMotion.pivot[0]).toBeCloseTo(4, 5);
    expect(spinMotion.pivot[1]).toBeCloseTo(2.3, 5);
    expect(spinMotion.pivot[2]).toBeCloseTo(-2, 5);
    expect(spinMotion.axis[0]).toBeCloseTo(1, 5);
    expect(spinMotion.axis[1]).toBeCloseTo(0, 5);
    expect(spinMotion.axis[2]).toBeCloseTo(0, 5);

    const bobMotion = bobPart?.motion as Extract<Motion, { kind: "bob" }>;
    expect(bobMotion.pivot[0]).toBeCloseTo(5, 5);
    expect(bobMotion.pivot[1]).toBeCloseTo(0.7, 5);
    expect(bobMotion.pivot[2]).toBeCloseTo(-2, 5);
    // Original wheel paint remains untouched.
    expect(wheel.movingParts[0]?.motion.pivot).toEqual([0, 1.8, 0]);

    // Full Matrix4 with scale + rotation + translation transforms pivot by full pose and re-normalizes axis.
    const pose = poseOf([2, 0, 0], [0, 0, 2], [0, -2, 0], [1, 2, 3]);
    const transformed = motionUnder(
      { kind: "sway", pivot: [0, 1, 0], axis: [0, 0, 1], amp: 0.15 },
      pose,
    ) as Extract<Motion, { kind: "sway" }>;
    expect(transformed.pivot[0]).toBeCloseTo(1, 5);
    expect(transformed.pivot[1]).toBeCloseTo(2, 5);
    expect(transformed.pivot[2]).toBeCloseTo(5, 5);
    expect(Math.hypot(...transformed.axis)).toBeCloseTo(1, 5);
    expect(transformed.axis[0]).toBeCloseTo(0, 5);
    expect(transformed.axis[1]).toBeCloseTo(-1, 5);
    expect(transformed.axis[2]).toBeCloseTo(0, 5);
  });
});
