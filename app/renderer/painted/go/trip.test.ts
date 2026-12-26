// What a click promises: one comes to where one pointed, round whatever stands between,
// and before a thing one stands on its open side and looks at it.

import { describe, expect, it } from "vitest";
import { HeldKeys } from "../easel/held.ts";
import { Person, type PersonGround } from "../person/person.ts";
import { BODY, type Flat, STEP } from "../walk/ground.ts";
import { Chart } from "./chart.ts";
import { type Target, pick } from "./pick.ts";
import { rayThrough } from "./ray.ts";
import { Trip } from "./trip.ts";

interface Post extends Flat {
  readonly r: number;
}

/** Level ground with posts higher than anybody. */
function groundWith(posts: readonly Post[]): PersonGround {
  const hits = (x: number, z: number, reach: number): Post[] =>
    posts.filter((p) => Math.hypot(p.x - x, p.z - z) < p.r + reach);
  const clear = (x: number, z: number): Flat => {
    let at = { x, z };
    for (const p of hits(x, z, BODY)) {
      const [dx, dz] = [at.x - p.x, at.z - p.z];
      const out = (p.r + BODY) / (Math.hypot(dx, dz) || 1);
      at = { x: p.x + dx * out, z: p.z + dz * out };
    }
    return at;
  };
  return {
    floor: () => 0,
    water: () => undefined,
    adrift: () => -1,
    beyond: () => -1,
    clear: (x, z): ReturnType<PersonGround["clear"]> => ({
      ...clear(x, z),
      lift: 0,
    }),
    wall: clear,
    isWalled: ({ x, z }, _way, reach): boolean => hits(x, z, reach).length > 0,
    prepare: (): void => {},
    ready: (): void => {},
  };
}

const HOUSE: Target = {
  id: "house",
  kind: "home",
  stature: "walls",
  x: 0,
  z: -40,
  // It turns its back on somebody who comes from the start.
  turn: Math.PI,
  scale: 1,
  radius: 5,
  height: 8,
  solids: [{ at: [0, 3, 0], half: [4, 3, 3], turn: 0 }],
};

interface Set {
  readonly person: Person;
  readonly keys: HeldKeys;
  readonly go: (to: Flat | Target) => Trip;
  /** Goes on until the trip is over, at most so many seconds, and says where the body has been. */
  readonly walk: (seconds?: number) => Flat[];
}
function set(
  posts: readonly Post[] = [],
  targets: readonly Target[] = [],
): Set {
  const ground = groundWith(posts);
  const keys = new HeldKeys();
  const start = { x: 0, z: 0, yaw: 0 };
  const person = new Person(ground, start, {
    keys,
    isCalm: (): boolean => true,
  });
  const chart = new Chart(ground, (x, z, reach) =>
    posts.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + reach),
  );
  let now = 0;
  const land = { chart, targets, doors: new Map(), floor: (): number => 0 };
  return {
    person,
    keys,
    go: (to): Trip => {
      const was = person.trip;
      const trip = new Trip(person, to, {
        land,
        clock: (): number => (now += 0.05),
        ...(was && { was }),
      });
      person.trip = trip;
      return trip;
    },
    walk: (seconds = 60): Flat[] => {
      const been: Flat[] = [];
      for (let i = 0; i < seconds * 60 && person.trip; i++) {
        person.goOn(1 / 60);
        been.push({ x: person.walker.x, z: person.walker.z });
      }
      return been;
    },
  };
}
const gap = (a: Flat, b: Flat): number => Math.hypot(a.x - b.x, a.z - b.z);

describe("a trip", () => {
  it("ends on the spot, round whatever stands between, and touches nothing", () => {
    const wall = Array.from({ length: 21 }, (_, i) => ({
      x: i - 10,
      z: -8,
      r: 0.6,
    }));
    const { person, go, walk } = set(wall);
    const to = { x: 0, z: -16 };
    go(to);
    const been = walk();
    expect(person.trip).toBeUndefined();
    expect(gap(person.walker, to)).toBeLessThan(0.7);
    for (const post of wall) {
      const nearest = Math.min(...been.map((at) => gap(at, post)));
      expect(nearest).toBeGreaterThan(post.r + BODY - STEP / 5);
    }
  });

  it("to a house ends before its front, with the eyes on it", () => {
    const { person, go, walk } = set([{ x: 0, z: -40, r: 4.5 }], [HOUSE]);
    go(HOUSE);
    walk();
    const { eye, walker } = person;
    // Its front looks away from the start, to -z.
    expect(walker.z).toBeLessThan(-46);
    const lens = {
      upright: 0.6,
      near: 0.1,
      far: 900,
      width: 16,
      height: 9,
      fine: 1,
    };
    const ray = rayThrough({ eye, lens }, { x: 0.5, y: 0.5 });
    expect(pick(ray, [HOUSE], () => 0)?.id).toBe("house");
  });

  it("is left as soon as somebody takes a key", () => {
    const { person, keys, go, walk } = set();
    go({ x: 0, z: -40 });
    walk(1);
    expect(person.trip).toBeDefined();
    keys.press({ key: "a", code: "KeyA" } as KeyboardEvent);
    person.goOn(1 / 60);
    expect(person.trip).toBeUndefined();
  });

  it("goes over to another one without a jump in pace", () => {
    const { person, go, walk } = set();
    go({ x: 0, z: -60 });
    walk(3);
    const speed = (): number => Math.hypot(...person.walker.gets);
    let before = speed();
    expect(before).toBeGreaterThan(4);
    go({ x: 30, z: -40 });
    for (let i = 0; i < 120; i++) {
      person.goOn(1 / 60);
      expect(Math.abs(speed() - before)).toBeLessThan(0.5);
      before = speed();
    }
  });

  it("is given up where nobody can come, as near as one gets", () => {
    const ring = Array.from({ length: 40 }, (_, i) => ({
      x: Math.sin((i / 40) * Math.PI * 2) * 6,
      z: -20 + Math.cos((i / 40) * Math.PI * 2) * 6,
      r: 0.6,
    }));
    const { person, go, walk } = set(ring);
    go({ x: 0, z: -20 });
    walk(90);
    expect(person.trip).toBeUndefined();
    expect(gap(person.walker, { x: 0, z: -20 })).toBeLessThan(9);
  });
});
