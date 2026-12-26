import type { Deck, Land } from "@gaia/land";
import { describe, expect, it } from "vitest";
import { EYE, type Ground } from "./ground.ts";
import { ringOf } from "./rings.ts";
import { Obstacles, Underfoot } from "./underfoot.ts";
import { type Walker, stand, step } from "./walker.ts";

const LEVEL = -0.2;
/** A brook that flows to the east, two meters wide, with banks half a meter over its bed. */
const bed = (_: number, z: number): number => (Math.abs(z) < 1 ? -0.5 : 0);
/** A footbridge over it, on the way north. Where a bank lies low its end stands high over it. */
const BRIDGE: Deck = {
  x: 0,
  z: 0,
  turn: 0,
  reach: 1.95,
  wide: 0.7,
  ends: [0.58, 0.05],
  camber: 0.1,
};

/** Of the land only what a walker asks. */
const LAND = {
  wild: { adrift: (): number => -1, behind: (): number => -1 },
  past: (): number => -1,
  water: (_x: number, z: number, height: number): unknown =>
    Math.abs(z) < 1 && height < LEVEL ? { level: LEVEL } : undefined,
} as unknown as Land;

function crossedBy(decks: readonly Deck[]): Obstacles {
  const obstacles = new Obstacles();
  obstacles.place({ things: [], decks });
  return obstacles;
}
const brook = (decks: readonly Deck[]): Underfoot =>
  new Underfoot(LAND, bed, crossedBy(decks));

interface Walked {
  readonly moments: readonly Walker[];
  readonly rings: number;
}

/** Every moment of a walk of so many meters from a place, and the rings in the water. North is 0. */
function walk(
  ground: Ground,
  [x, z]: readonly [number, number],
  yaw: number,
  long: number,
): Walked {
  const wish = { yaw, ahead: 1, aside: 0, run: false };
  let now = stand(ground, x, z);
  let rings = 0;
  const moments = [now];
  while (Math.hypot(now.x - x, now.z - z) < long) {
    const next = step(now, wish, 1 / 60, ground);
    if (ringOf(now, next, wish, ground)) rings++;
    now = next;
    moments.push(now);
  }
  return { moments, rings };
}

/** How far the feet get over the highest ground of the walk, and how far up they go in a moment, at most. */
const flight = (ground: Ground, { moments }: Walked): readonly number[] => [
  Math.max(...moments.map(({ y }) => y - EYE)) -
    Math.max(...moments.map(({ x, z }) => ground.floor(x, z))),
  Math.max(...moments.slice(1).map(({ y }, i) => y - (moments[i]?.y ?? y))),
];

describe("whoever crosses a brook", () => {
  const ground = brook([BRIDGE]);

  it("on a bridge walks on its boards and touches no water", () => {
    const { moments, rings } = walk(ground, [0, 4], 0, 8);
    const over = moments.filter(({ z }) => Math.abs(z) < 0.8);
    expect(over.length).toBeGreaterThan(20);
    for (const { x, y, z, floats } of over) {
      expect(y - EYE - ground.floor(x, z)).toBeGreaterThan(-0.1);
      expect(floats).toBe(0);
    }
    expect(rings).toBe(0);
  });

  it.each([
    ["from its low end", [0, 4], 0],
    ["from its high end", [0, -4], Math.PI],
    ["out of the water beside it", [3, 0], Math.PI / 2],
  ] as const)("steps onto a bridge %s and isn't thrown up", (_, from, yaw) => {
    const [over = 0, up = 0] = flight(ground, walk(ground, from, yaw, 8));
    expect(over).toBeLessThan(0.03);
    expect(up).toBeLessThan(0.08);
  });

  it("beside the bridge wades through the water", () => {
    const { moments, rings } = walk(ground, [1.5, 4], 0, 8);
    const lowest = Math.min(...moments.map(({ y }) => y));
    expect(lowest).toBeLessThan(EYE - 0.3);
    expect(rings).toBeGreaterThan(0);
  });

  it("finds the bridge that a newer world has there", () => {
    const changed = brook([]);
    expect(walk(changed, [0, 4], 0, 8).rings).toBeGreaterThan(0);
    changed.turnTo(LAND, crossedBy([BRIDGE]));
    expect(walk(changed, [0, 4], 0, 8).rings).toBe(0);
  });
});
