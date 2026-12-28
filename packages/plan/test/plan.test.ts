import {
  CATALOG,
  NO_NOTES,
  type Landform,
  type OutskirtsChosen,
  type Placed,
  type Plan,
  type Point,
  type Question,
  type Wild,
  bareLandOf,
  compose,
  rastersFor,
} from "@gaia/plan";
import { describe, expect, it } from "vitest";
import { project } from "./project.ts";

/** Laying out a world takes about a second, and many times that on a busy machine. */
const SLOW = 60_000;

const PATHS = Array.from({ length: 60 }, (_, i) => {
  const folder = ["", "guide/", "guide/start/", "shop/", "shop/till/"][i % 5];
  return `${folder}f${i}.py`;
});
const graph = project(PATHS);
const { plan } = compose(graph, CATALOG);

const between = (a: Placed, b: Placed): number =>
  Math.hypot(a.x - b.x, a.z - b.z);
const houses = plan.placed.filter((p) => p.stature === "walls");

/** Whether a point lies in still water, told by how many times a line from it crosses the shore. */
const isIn = (shore: readonly Point[], x: number, z: number): boolean =>
  shore.filter(([ax, az], i) => {
    const [bx, bz] = shore[(i + 1) % shore.length] as Point;
    return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax;
  }).length %
    2 ===
  1;

/** How many groups the regions fall into when one walks only on ways. */
function groupsOnFoot({ regions, ways }: Plan): number {
  const next = new Map<string, string>();
  const end = (id: string): string => {
    const to = next.get(id);
    return to === undefined ? id : end(to);
  };
  for (const { from, to } of ways) {
    if (end(from) !== end(to)) next.set(end(from), end(to));
  }
  return new Set(regions.map((r) => end(r.lead))).size;
}

function wildFor(outskirts: OutskirtsChosen): Wild {
  const planned = {
    seed: plan.seed,
    size: 720,
    outskirts,
    n: plan.ground.grid.n,
    step: plan.ground.grid.step,
    min: plan.ground.grid.min,
    waters: plan.ground.waters,
    streams: plan.ground.streams,
    crossings: plan.ground.crossings,
  };
  const rasters = rastersFor(
    planned,
    plan.ground.grid,
    plan.regions.map((r) => r.chosen.landform as Landform),
  );
  return bareLandOf(planned, rasters, NO_NOTES).wild;
}

function biasedRegionJudge({
  name,
  options,
}: Question): Record<string, number> {
  const keys = Object.keys(options).toSorted();
  if (name === "region.ground") {
    return {
      "tall-meadow": 0.52,
      "dry-grass": 0.16,
      "short-turf": 0.12,
      "moss-floor": 0.08,
      heath: 0.07,
      sedge: 0.05,
    };
  }
  if (name === "region.settling") {
    return { hamlet: 0.72, hillside: 0.14, apart: 0.08, waterside: 0.06 };
  }
  return Object.fromEntries(keys.map((k) => [k, 1 / keys.length]));
}

describe("the plan of a painted world", () => {
  it(
    "keeps buildings and terraced fixtures clear of rock outcrops",
    () => {
      const rocks = plan.placed.filter((p) => p.kind === "rock");
      const structures = plan.placed.filter(
        (p) =>
          p.stature === "walls" ||
          p.kind === "yardcraft" ||
          p.kind === "vegetables" ||
          (p.kind === "wilding" && p.chosen["kind"] === "sunflower-scarecrow"),
      );
      for (const s of structures) {
        for (const r of rocks) {
          const clearance = between(s, r) - s.foot - Math.max(r.foot, r.reach);
          const minClear = s.stature === "walls" ? 2.4 : 1.5;
          expect(clearance).toBeGreaterThanOrEqual(minClear);
        }
      }
    },
    SLOW,
  );

  it(
    "is the same whenever it is made, and another project's with the same files is not",
    () => {
      expect(compose(graph, CATALOG).plan).toEqual(plan);
      const other = compose(project(PATHS, "another"), CATALOG).plan;
      expect(other.regions.map((r) => r.chosen)).not.toEqual(
        plan.regions.map((r) => r.chosen),
      );
    },
    SLOW,
  );

  it("gives every file and definition one place on the land", () => {
    const stands = plan.placed.map((p) => p.entity.id);
    expect(new Set(stands).size).toBe(stands.length);
    const code = graph.nodes.filter((n) => n.kind !== "dir").map((n) => n.id);
    expect(code.filter((id) => !stands.includes(id))).toEqual([]);
  });

  it("builds no house in the water, on a way or in another house", () => {
    const { waters } = plan.ground;
    const steps = plan.ways.flatMap((way) => way.points);
    for (const house of houses) {
      const { x, z, foot } = house;
      expect(waters.filter((w) => isIn(w.shore, x, z))).toEqual([]);
      const nearest = Math.min(
        ...steps.map((step) => Math.hypot(step[0] - x, step[1] - z)),
      );
      expect(nearest).toBeGreaterThan(foot);
      const crowding = houses.filter(
        (h) => h !== house && between(h, house) < h.foot + foot,
      );
      expect(crowding).toEqual([]);
    }
  });

  it(
    "leads to every region on foot, also where no code links to any other",
    () => {
      expect(plan.regions.length).toBeGreaterThan(1);
      expect(groupsOnFoot(plan)).toBe(1);
      expect(groupsOnFoot(compose({ ...graph, edges: [] }, CATALOG).plan)).toBe(
        1,
      );
    },
    SLOW,
  );

  it(
    "follows whoever judges wherever there is a choice",
    () => {
      const offered = new Set<string>();
      const judge = ({ options, about }: Question): Record<string, number> => {
        if ("rock" in options) offered.add(about);
        const [first] = Object.keys(options);
        return { ["rock" in options ? "rock" : (first as string)]: 1 };
      };
      const { placed } = compose(graph, CATALOG, judge).plan;
      const stones = placed.filter(
        (p) => p.seat === "company" && offered.has(p.entity.id),
      );
      expect(stones.length).toBeGreaterThan(0);
      expect(new Set(stones.map((p) => p.kind))).toEqual(new Set(["rock"]));
    },
    SLOW,
  );

  it(
    "composes distinct coastlines and horizons from its outskirts axes",
    () => {
      const coveLow = wildFor({
        exposure: "cove",
        shore: "beaches",
        horizon: "low-downs",
        waters: "spare",
      });
      const twinHigh = wildFor({
        exposure: "twin-bays",
        shore: "cliffs",
        horizon: "highlands",
        waters: "abundant",
      });
      expect(coveLow.seaward).toBeDefined();
      expect(twinHigh.seaward).toBeDefined();
      expect(coveLow.shoreAt(0)).not.toEqual(twinHigh.shoreAt(0));
      // Opposite the sea, highlands climb noticeably higher than low-downs.
      const inland = (coveLow.seaward as number) + Math.PI;
      const [ix, iz] = [Math.sin(inland) * 1600, Math.cos(inland) * 1600];
      expect(twinHigh.join(ix, iz, 1240, 10)).toBeGreaterThan(
        coveLow.join(ix, iz, 1240, 10) + 10,
      );
    },
    SLOW,
  );

  it(
    "keeps neighboring regions distinct even when a judge leans toward one answer",
    () => {
      const varied = compose(graph, CATALOG, biasedRegionJudge).plan;
      const grounds = new Set(varied.regions.map((r) => r.chosen.ground));
      const settlings = new Set(varied.regions.map((r) => r.chosen.settling));
      expect(grounds.size).toBeGreaterThanOrEqual(3);
      expect(settlings.size).toBeGreaterThanOrEqual(3);
    },
    SLOW,
  );

  it(
    "only places waterfront pieces within 3.5m of a lake, pond or wide brook and never places covered bridges on dry land",
    () => {
      const coveredBridges = plan.placed.filter(
        (p) => p.kind === "civic" && p.chosen.kind === "covered-bridge",
      );
      expect(coveredBridges).toEqual([]);

      const distanceToQualifyingWater = (x: number, z: number): number => {
        let nearest = Infinity;
        for (const water of plan.ground.waters) {
          for (const [sx, sz] of water.shore) {
            nearest = Math.min(nearest, Math.hypot(x - sx, z - sz));
          }
        }
        for (const stream of plan.ground.streams) {
          for (let i = 0; i < stream.points.length; i++) {
            if ((stream.half[i] as number) < 1.8) continue;
            const [px, pz] = stream.points[i] as Point;
            nearest = Math.min(nearest, Math.hypot(x - px, z - pz));
          }
        }
        return nearest;
      };
      const waterfront = plan.placed.filter((p) => p.kind === "waterfront");
      expect(waterfront.length).toBeGreaterThan(0);
      for (const piece of waterfront) {
        expect(distanceToQualifyingWater(piece.x, piece.z)).toBeLessThanOrEqual(
          3.5,
        );
        expect(
          plan.ground.waters.some((w) => isIn(w.shore, piece.x, piece.z)),
        ).toBe(false);
      }
    },
    SLOW,
  );

  it("reserves region hearts for landmarks and keeps yardcraft in gardens", () => {
    const hearts = plan.placed.filter((p) => p.seat === "heart");
    expect(hearts.length).toBe(plan.regions.length);
    expect(hearts.every((h) => h.kind === "landmark")).toBe(true);

    const yardcraft = plan.placed.filter((p) => p.kind === "yardcraft");
    expect(yardcraft.every((p) => p.seat === "garden")).toBe(true);
  });

  it("bans ecological clashes across district habitats", () => {
    const bannedMushroomGrounds = new Set([
      "tall-meadow",
      "dry-grass",
      "short-turf",
      "heath",
    ]);
    const bannedMushroomWoods = new Set(["open", "orchard", "lone-trees"]);
    const mushrooms = plan.placed.filter(
      (p) => p.kind === "wilding" && p.chosen.kind === "mushroom-ring",
    );
    expect(
      mushrooms.every((p) => {
        const r = plan.regions[p.region];
        return (
          r !== undefined &&
          !bannedMushroomGrounds.has(r.chosen.ground ?? "") &&
          !bannedMushroomWoods.has(r.chosen.woodland ?? "")
        );
      }),
    ).toBe(true);

    const bannedSunflowerWoods = new Set(["old-wood", "pine-stand"]);
    const sunflowers = plan.placed.filter(
      (p) => p.kind === "wilding" && p.chosen.kind === "sunflower-scarecrow",
    );
    expect(
      sunflowers.every((p) => {
        const r = plan.regions[p.region];
        return (
          r !== undefined &&
          r.palette !== "forest" &&
          r.chosen.ground !== "moss-floor" &&
          !bannedSunflowerWoods.has(r.chosen.woodland ?? "") &&
          r.chosen.landform !== "stone-tor"
        );
      }),
    ).toBe(true);
  });
});
