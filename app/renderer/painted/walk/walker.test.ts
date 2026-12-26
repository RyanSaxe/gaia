// What moving about a world promises, on small grounds made for it.

import { describe, expect, it } from "vitest";
import { type Feel, NATURAL, STILL } from "./feel.ts";
import { BODY, EYE, type Ground, STEP } from "./ground.ts";
import { PACE, type Wish } from "./pace.ts";
import { ringOf } from "./rings.ts";
import { type Walker, stand, step } from "./walker.ts";

/** A round post. */
interface Post {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly tall: number;
}

interface Small {
  readonly floor?: (x: number, z: number) => number;
  readonly level?: number;
  readonly adrift?: (x: number, z: number) => number;
  readonly posts?: readonly Post[];
}

/** A small world. A person looks toward -z at yaw 0. */
function world({
  floor = (): number => 0,
  level = -Infinity,
  adrift = (): number => -1,
  posts = [],
}: Small): Ground {
  return {
    floor,
    adrift,
    beyond: () => -1,
    water: (_x, _z, height) => (level > height ? level : undefined),
    clear: (x, z, feet): ReturnType<Ground["clear"]> => {
      let [px, pz, top] = [x, z, -Infinity];
      for (const post of posts) {
        const [dx, dz] = [px - post.x, pz - post.z];
        const off = Math.hypot(dx, dz);
        if (post.tall <= feet + STEP) {
          if (off < post.r) top = Math.max(top, post.tall);
        } else if (off < post.r + BODY) {
          const out = (post.r + BODY) / (off || 1);
          [px, pz] = [post.x + dx * out, post.z + dz * out];
        }
      }
      return { x: px, z: pz, lift: Math.max(0, top - floor(px, pz)) };
    },
    wall: (x, z) => ({ x, z }),
    isWalled: () => false,
  };
}

const AHEAD: Wish = { yaw: 0, ahead: 1, aside: 0, run: false };
const REST: Wish = { ...AHEAD, ahead: 0 };

/** Every moment of some seconds. */
function walk(
  ground: Ground,
  wish: Wish,
  seconds: number,
  {
    from = stand(ground, 0, 0),
    feel = NATURAL,
    pictures = 75,
  }: { from?: Walker; feel?: Feel; pictures?: number } = {},
): readonly [Walker, ...Walker[]] {
  const all: [Walker, ...Walker[]] = [from];
  let now = from;
  for (let k = 0; k < seconds * pictures; k++) {
    now = step(now, wish, 1 / pictures, ground, feel);
    all.push(now);
  }
  return all;
}
const last = (all: readonly [Walker, ...Walker[]]): Walker =>
  all.at(-1) ?? all[0];

/** Meters a second at the end. */
const speedOf = ({ gets }: Walker): number => Math.hypot(...gets);

/** Posts side by side, four meters ahead. */
const row = (tall: number): Ground =>
  world({
    posts: Array.from({ length: 41 }, (_, k) => ({
      x: (k - 20) * 0.4,
      z: -4,
      r: 0.3,
      tall,
    })),
  });

describe("on foot", () => {
  it("goes where one looks, faster at a run and slower uphill, at any number of pictures", () => {
    const open = world({});
    const hill = world({ floor: (_x, z) => -0.5 * z });
    const strolled = last(walk(open, AHEAD, 4));
    expect(speedOf(strolled)).toBeCloseTo(PACE.walk, 1);
    expect(strolled.x).toBeCloseTo(0);
    expect(strolled.z).toBeLessThan(-10);
    expect(speedOf(last(walk(open, { ...AHEAD, run: true }, 4)))).toBeCloseTo(
      PACE.run,
      1,
    );
    expect(speedOf(last(walk(hill, AHEAD, 4)))).toBeLessThan(0.85 * PACE.walk);
    const slow = last(walk(open, AHEAD, 4, { pictures: 30 }));
    expect(slow.z).toBeCloseTo(strolled.z, 0);
  });

  it("rises over a low stone, stops at a trunk and finds the way round it", () => {
    const stone = world({ posts: [{ x: 0, z: -4, r: 0.8, tall: 0.4 }] });
    const over = walk(stone, AHEAD, 1.5);
    const highest = Math.max(...over.map(({ y }) => y));
    expect(highest).toBeGreaterThan(EYE + 0.3);
    const trunk = world({ posts: [{ x: 0, z: -4, r: 0.6, tall: 9 }] });
    const round = walk(trunk, AHEAD, 4);
    expect(last(round).z).toBeLessThan(-9);
    for (const { x, z } of round) {
      expect(Math.hypot(x, z + 4)).toBeGreaterThan(0.6 + BODY - 0.01);
    }
  });

  it("climbs over what ends below the chest when one goes on pushing, and over nothing higher", () => {
    expect(last(walk(row(1), AHEAD, 6)).z).toBeLessThan(-6);
    expect(last(walk(row(1.6), AHEAD, 6)).z).toBeGreaterThan(-4);
  });

  it("slides off a face of rock, and falls softly into the knees", () => {
    const face = world({ floor: (_x, z) => Math.max(0, -z - 3) * 3 });
    expect(last(walk(face, AHEAD, 8)).y).toBeLessThan(EYE + 2.5);
    const ledge = world({ floor: (_x, z) => (z > -4 ? 3 : 0) });
    const fell = walk(ledge, AHEAD, 6);
    const lowest = Math.min(...fell.map(({ eye }) => eye.y));
    expect(lowest).toBeLessThan(EYE - 0.06);
    expect(lowest).toBeGreaterThan(EYE - 0.4);
    expect(last(fell).eye.y).toBeCloseTo(EYE, 1);
  });
});

describe("in the water", () => {
  const lake = world({
    floor: (_x, z) => -3 * Math.min(1, Math.max(0, (-z - 2) / 6)),
    level: 0,
  });

  it("wades, swims with the eye over the water, and leaves a ring with every stroke", () => {
    const all = walk(lake, AHEAD, 12);
    const end = last(all);
    expect(end.floats).toBeCloseTo(1);
    for (const { eye, z } of all) {
      if (z < -8) expect(eye.y).toBeGreaterThan(0.05);
    }
    const swum = walk(lake, AHEAD, 10, { from: end });
    const swims = (swum[0].z - last(swum).z) / 10;
    expect(swims).toBeGreaterThan(1);
    expect(swims).toBeLessThan(PACE.walk / 1.5);
    const rings = swum.filter((now, k) => {
      const was = swum[k - 1];
      return was !== undefined && ringOf(was, now, AHEAD, lake) !== undefined;
    });
    expect(rings.length).toBe(Math.round(last(swum).strokes - swum[0].strokes));
  });

  it("is carried back by the current out at sea", () => {
    const sea = world({ floor: () => -5, level: 0, adrift: (_x, z) => -z });
    const from = { ...stand(sea, 0, -80) };
    expect(last(walk(sea, REST, 20, { from })).z).toBeGreaterThan(-70);
    expect(last(walk(sea, AHEAD, 60)).z).toBeGreaterThan(-72);
  });
});

it("never sways for whoever asks for less motion", () => {
  for (const ground of [world({}), world({ floor: () => -5, level: 0 })]) {
    const run = { ...AHEAD, run: true };
    for (const { x, y, z, eye } of walk(ground, run, 5, { feel: STILL })) {
      expect([eye.x, eye.y, eye.z]).toEqual([x, y, z]);
      expect(eye.roll).toBeCloseTo(0, 9);
      expect(eye.nod).toBeCloseTo(0, 9);
    }
  }
});
