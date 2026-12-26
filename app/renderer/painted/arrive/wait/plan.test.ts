import { describe, expect, it } from "vitest";
import { type Point, type Way, apart, lengthOf } from "../hand/lines.ts";
import type { Stroke } from "../hand/stroke.ts";
import { SPOT, spotsUnder } from "./fine.ts";
import { WaitPlan, type WaitStep } from "./plan.ts";
import { type Portrait, type Posed, posedAs } from "./portrait.ts";
import { CANVAS, COUNT, GRID, mapOf } from "./meadow.ts";

const isAtEdge = (i: number): boolean => {
  const [x, y] = [i % GRID.width, Math.floor(i / GRID.width)];
  return x === 0 || y === 0 || x === GRID.width - 1 || y === GRID.height - 1;
};

const isLeft = ({ way }: Stroke): boolean =>
  way.every(([x]) => x < CANVAS.width / 2 + SPOT);
const posed = (portrait: Portrait): Posed | undefined =>
  posedAs(portrait, { ...GRID, away: 0.7 });
interface Painted {
  readonly stroke: Stroke;
  readonly pace: WaitStep["pace"] | "calm";
}
/** All that is new once so much is built, and the first calm strokes after it. */
function paintedAt(plan: WaitPlan, share: number, calm = 0): Painted[] {
  plan.share = share;
  const steps: Painted[] = [];
  for (let step = plan.next(); step !== undefined; step = plan.next()) {
    steps.push(step);
    plan.laid++;
  }
  const meanwhile = Array.from({ length: calm }, () => plan.calm())
    .flatMap(({ strokes }) => strokes)
    .map((stroke) => ({ stroke, pace: "calm" as const }));
  return [...steps, ...meanwhile];
}
const strokesOf = (
  steps: readonly Painted[],
  on: Stroke["on"],
): readonly Stroke[] =>
  steps.map(({ stroke }) => stroke).filter((stroke) => stroke.on === on);
const isBlue = ({ from }: Stroke): boolean =>
  from[2] > 0.6 && from[2] > 2 * from[1];
const blueIn = (steps: readonly Painted[]): number =>
  steps.filter(({ stroke }) => isBlue(stroke)).length;
/** Whether a stroke is part of a house, and neither of its shadow nor of a name in the sky. */
const isWall = ({ body, way }: Stroke): boolean =>
  body > 0.3 && way.every(([, y]) => y > 0.4 * CANVAS.height);
const middleX = ({ way }: Stroke): number =>
  way.reduce((sum, [x]) => sum + x, 0) / way.length / CANVAS.width;
const isWhole = (way: Way): boolean =>
  way.flat().every(Number.isFinite) && lengthOf(way) > 0;

/** A picture takes a second to think out, and many times that on a busy machine. */
const SLOW = { timeout: 30_000 };

describe("a map that is painted while its world is built", SLOW, () => {
  it("shows the land broadly before anything is built, and nothing on it", () => {
    const steps = paintedAt(new WaitPlan(mapOf()), 0);
    expect(strokesOf(steps, "ground").length).toBeGreaterThan(3);
    expect(strokesOf(steps, "house")).toEqual([]);
    expect(strokesOf(steps, "way")).toEqual([]);
  });
  it("leaves no bare linen along the edges", () => {
    const isCovered = new Uint8Array(COUNT);
    // The edge of a brush is uneven, so only its inner part is sure to cover.
    const SURE = 0.5;
    for (const { stroke } of paintedAt(new WaitPlan(mapOf()), 0)) {
      const way = stroke.way.map(([x, y]): Point => [x / SPOT, y / SPOT]);
      const radius = (stroke.width / 2 / SPOT) * SURE;
      for (const [x, y] of spotsUnder(way, radius, GRID)) {
        isCovered[y * GRID.width + x] = 1;
      }
    }
    const edge = Array.from(isCovered.keys()).filter(isAtEdge);
    const bare = edge.filter((i) => isCovered[i] === 0);
    expect(bare.length / edge.length).toBeLessThan(0.095);
  });
  it("shows only what is done", () => {
    const steps = paintedAt(new WaitPlan(mapOf()), 0.5);
    const houses = strokesOf(steps, "house");
    expect(houses.length).toBeGreaterThan(5);
    expect(Math.max(...houses.map(middleX))).toBeLessThan(0.5);
    expect(strokesOf(steps, "way")).toEqual([]);
  });
  it("shows all of it in the end, a way with both its houses", () => {
    const steps = paintedAt(new WaitPlan(mapOf()), 1);
    const houses = strokesOf(steps, "house");
    expect(Math.max(...houses.map(middleX))).toBeGreaterThan(0.7);
    expect(strokesOf(steps, "way").length).toBeGreaterThan(0);
  });
  it("lets a way that comes late end at a house, and not run over it", () => {
    const map = mapOf();
    const middle = 0.6 * CANVAS.height - 0.012 * CANVAS.height * 3;
    const points = [0.1, 0.3, 0.6].map((x): Point => [x, 0.565]);
    const lines = map.lines.map((line) => ({ ...line, points, when: 0.9 }));
    const steps = paintedAt(new WaitPlan({ ...map, lines }), 1);
    const ways = strokesOf(steps, "way");
    const nearest = Math.min(
      ...ways.flatMap(({ way }) => way).map((p) => apart(p, [192, middle])),
    );
    expect(ways.length).toBeGreaterThan(1);
    expect(nearest).toBeGreaterThan(6);
  });
  it("is the same every time", () => {
    const [first, second] = [new WaitPlan(mapOf()), new WaitPlan(mapOf())];
    expect(paintedAt(first, 1, 20)).toEqual(paintedAt(second, 1, 20));
  });
  it("has only strokes that a brush can lay", () => {
    const steps = paintedAt(new WaitPlan(mapOf()), 1, 40);
    for (const { stroke } of steps) {
      expect(isWhole(stroke.way)).toBe(true);
      expect(stroke.width).toBeGreaterThan(0);
    }
  });
});

describe("a calm stroke, while nothing new is done", SLOW, () => {
  const plan = new WaitPlan(mapOf());
  const calm = paintedAt(plan, 0.5, 200)
    .filter(({ pace }) => pace === "calm")
    .map(({ stroke }) => stroke);

  it("lies mostly where the land is done", () => {
    expect(calm.length).toBeGreaterThanOrEqual(200);
    expect(calm.filter(isLeft).length).toBeGreaterThan(calm.length * 0.6);
  });
  it("comes even before anything is done", () => {
    const steps = paintedAt(new WaitPlan(mapOf()), 0, 5);
    const paces = steps.slice(-5).map(({ pace }) => pace);
    expect(paces).toEqual(Array.from({ length: 5 }, () => "calm"));
  });
  it("can be seen, and yet has the color of its place in sun or shade", () => {
    for (const { from, on, width } of calm) {
      const under = on === "air" ? [0.2, 0.5, 0.8] : [0.4, 0.65, 0.3];
      const off = Math.hypot(...from.map((v, k) => v - (under[k] as number)));
      expect(off).toBeLessThan(0.2);
      expect(width).toBeGreaterThan(CANVAS.width / 390);
    }
  });
  it("leaves the picture as light after an hour as it was", () => {
    const long = paintedAt(new WaitPlan(mapOf()), 1, 3600);
    const late = strokesOf(long.slice(-900), "ground");
    const greens = late.map(({ from }) => from[1]);
    const mean = greens.reduce((sum, v) => sum + v, 0) / greens.length;
    expect(mean).toBeGreaterThan(0.6);
    expect(mean).toBeLessThan(0.7);
  });
  it("never goes over a house", () => {
    const house: Point = [0.3 * CANVAS.width, 0.56 * CANVAS.height];
    const offHouse = ({ way, width }: Stroke): number =>
      Math.min(...way.map((point) => apart(point, house))) - width / 2;
    const nearest = Math.min(...calm.map(offHouse));
    expect(nearest).toBeGreaterThan(0);
  });
});

describe("a large house that is painted from its picture", SLOW, () => {
  const BLUE = [40, 60, 200, 255];
  /** A plain blue house, so that nothing else has its color. */
  const portraitOf = (): Portrait => {
    const [width, height] = [24, 20];
    const colors = Uint8Array.from(
      { length: width * height * 4 },
      (_, i) => BLUE[i % 4] as number,
    );
    // All of it is one roof that leans to the south.
    const faces = Uint8Array.from(
      colors,
      (_, i) => [2, 128, 217, 217][i % 4] ?? 0,
    );
    return { fine: 2, x: 84, y: 88, width, height, colors, faces };
  };

  it("leaves its place open until that has come", () => {
    const plan = new WaitPlan(mapOf(), ["home at 0.3"]);
    const before = paintedAt(plan, 0.5);
    expect(strokesOf(before, "house").filter(isWall)).toEqual([]);
    plan.bring("home at 0.3", posed(portraitOf()));
    expect(blueIn(paintedAt(plan, 0.5))).toBeGreaterThan(1);
  });
  it("is painted like a small one if there will be no picture", () => {
    const plan = new WaitPlan(mapOf(), ["home at 0.3"]);
    plan.bring("home at 0.3", undefined);
    const houses = strokesOf(paintedAt(plan, 0.5), "house");
    expect(houses.length).toBeGreaterThan(5);
    expect(houses.some(isBlue)).toBe(false);
  });
  it("is painted leaf by leaf if it is a giant tree", () => {
    const plan = new WaitPlan(mapOf(), ["home at 0.3"]);
    const house = portraitOf();
    const LEAVES = [7, 128, 255, 128];
    const faces = house.faces.map((_, i) => LEAVES[i % 4] ?? 0);
    plan.bring("home at 0.3", posed({ ...house, faces }));
    const steps = paintedAt(plan, 0.5);
    expect(strokesOf(steps, "house").filter(isWall)).toEqual([]);
    expect(strokesOf(steps, "tree").length).toBeGreaterThan(10);
  });
  it("is painted only once it is built, however early its picture comes", () => {
    const plan = new WaitPlan(mapOf(), ["home at 0.3"]);
    plan.bring("home at 0.3", posed(portraitOf()));
    expect(blueIn(paintedAt(plan, 0.1))).toBe(0);
  });
});
