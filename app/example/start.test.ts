import {
  type MeasuredLand,
  type YardShape,
  isInYard,
  landOf,
  measured,
  shapesOf,
} from "@gaia/land";
import { CATALOG, type Placed, compose } from "@gaia/plan";
import { beforeAll, describe, expect, it } from "vitest";
import { type ExampleStart, readExample } from "./read.ts";
import { wrongWith } from "./start.ts";

/** What belongs to the root and to one small folder with houses. */
const PART = /^\w+:(?:packages\/kernel.*)?$/;
/** Meters from which a house is looked at. */
const FAR = 30;

let land: MeasuredLand;
let yards: readonly YardShape[];
// Laying out a land and measuring it takes seconds, and longer on a busy computer.
beforeAll(async () => {
  const { graph } = await readExample(import.meta.dirname);
  const nodes = graph.nodes.filter(({ id }) => PART.test(id));
  const ids = new Set(nodes.map(({ id }) => id));
  const edges = graph.edges.filter(
    ({ from, to }) => ids.has(from) && ids.has(to),
  );
  const { plan } = compose({ ...graph, nodes, edges }, CATALOG);
  land = landOf(plan, measured(plan));
  yards = shapesOf(land.held.yards);
}, 180_000);

type Place = Omit<ExampleStart, "sees">;
const wrong = (place: Place, ...sees: string[]): string | undefined =>
  wrongWith(land, yards, { ...place, sees });

/** Places all round something, each with a look at it. */
const round = ({ x, z }: Placed): readonly Place[] =>
  Array.from({ length: 16 }, (_, k) => {
    const yaw = (k * Math.PI) / 8;
    return { x: x + Math.sin(yaw) * FAR, z: z + Math.cos(yaw) * FAR, yaw };
  });

it("one can begin where a house is seen, and not with one's back to it", () => {
  const home = land.plan.placed.find(
    ({ stature }) => stature === "walls",
  ) as Placed;
  const { id } = home.entity;
  const good = round(home).find((place) => wrong(place, id) === undefined);
  if (good === undefined) throw new Error("The house is hidden on all sides.");
  expect(wrong({ ...good, yaw: good.yaw + Math.PI }, id)).toContain(id);
  expect(wrong(good, "file:gone.ts")).toContain("file:gone.ts");
});

describe("nobody can begin", () => {
  it("in a yard, at a tree or past the edge", () => {
    const { placed, size } = land.plan;
    const [yard] = yards as [YardShape];
    expect(wrong({ x: yard.x, z: yard.z, yaw: 0 })).toContain("yard");
    const isOutside = ({ x, z }: Placed): boolean =>
      Math.hypot(x, z) < size / 3 &&
      land.shore(x, z) > 3 &&
      yards.every((own) => !isInYard(own, x + 1, z));
    const tree = placed.find(
      (own) => own.stature === "crown" && isOutside(own),
    ) as Placed;
    const { id } = tree.entity;
    expect(wrong({ x: tree.x + 1, z: tree.z, yaw: 0 })).toContain(id);
    expect(wrong({ x: size, z: 0, yaw: 0 })).toContain("edge");
  });

  it("in the water", () => {
    const { step, min, n } = land.plan.ground.grid;
    const wet = Array.from({ length: n * n }, (_, k) => ({
      x: min + (k % n) * step,
      z: min + Math.floor(k / n) * step,
      yaw: 0,
    })).find(({ x, z }) => land.brook(x, z) < -0.5 && land.past(x, z) < -2);
    if (wet === undefined) throw new Error("The land has no brook.");
    expect(wrong(wet)).toContain("water");
  });
});
