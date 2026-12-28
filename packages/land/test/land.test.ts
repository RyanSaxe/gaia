import { PER_MARK, Parts, type Placed, R } from "@gaia/forms";
import {
  CHUNK,
  type Paints,
  type Signs,
  type Square,
  type Water,
  careFrom,
  decksOf,
  footfallOn,
  gatesOf,
  landMaps,
  landOf,
  landWith,
  measured,
  onDeck,
  startOf,
  paintsOf,
} from "@gaia/land";
import { type Vec3, dot, sub } from "@gaia/numbers";
import { NO_NOTES } from "@gaia/plan";
import { type OutputFile, build } from "esbuild";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { describe, expect, it } from "vitest";
import { type Place, readOf } from "./reading.ts";
import { planOf } from "./world.ts";

/** Laying out a world and its ground takes some seconds, and many times that on a busy machine. */
const SLOW = 120_000;

/** Where a mark says how far the wind moves it, and its ramp. */
const [SWAY, ROW] = [11, 13];

const plan = planOf(60);
const held = measured(plan);
const land = landOf(plan, held);
const homes = plan.placed.filter(
  (p) => p.stature === "walls" && p.seat !== "heart",
);

const inside = (x: number, z: number): boolean => land.past(x, z) < 0;

/** Places all over the land, some eleven meters apart. */
const places = Array.from({ length: 60 * 60 }, (_, k): [number, number] => [
  ((k % 60) - 30) * 11.3,
  (Math.floor(k / 60) - 30) * 11.3,
]).filter(([x, z]) => inside(x, z));

/** Places inside the shore of still water that lie dry. Where a brook runs in, its own banks may. */
const dryIn = ({
  at,
  radius,
}: (typeof land.stills)[number]): (readonly [number, number])[] =>
  places
    .map(([x, z]) => {
      const by = (2 * radius) / plan.size;
      return [at[0] + x * by, at[1] + z * by] as const;
    })
    .filter(([x, z]) => land.shore(x, z) < -0.3 && land.brook(x, z) > 9)
    .filter(([x, z]) => land.water(x, z) === undefined);

/** What each of several threads reads of the same squares, when all of them ask at the same moment. */
async function readTogether(
  threads: number,
  squares: readonly Place[],
): Promise<number[][][]> {
  // Node runs a thread only from plain JavaScript.
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("./walker.ts", import.meta.url))],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
  });
  const code = (outputFiles[0] as OutputFile).text;
  const waiting = new Int32Array(new SharedArrayBuffer(4)).fill(threads);
  const workerData = { plan, held: measured(plan), squares, waiting };
  const all = Array.from({ length: threads }, async () => {
    const thread = new Worker(code, { eval: true, workerData });
    const [read] = (await once(thread, "message")) as [number[][]];
    return read;
  });
  return Promise.all(all);
}

type Numbers = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

type Reach = (typeof land.brooks)[number][number];

const meetsAnother = (
  brooks: typeof land.brooks,
  own: readonly Reach[],
  { x, z }: Reach,
): boolean =>
  brooks.some(
    (brook) =>
      brook !== own && brook.some((p) => Math.hypot(p.x - x, p.z - z) < 1),
  );

/** How far from the shore one gets who starts at a place and stays in the water, in steps of half a meter. Below zero is out in still water. */
function farthestOut(of: typeof land, { x, z }: Reach): number {
  const seen = new Set<string>();
  const next: [number, number][] = [[x, z]];
  let out = 0;
  for (let at = next.pop(); at !== undefined; at = next.pop()) {
    const [px, pz] = at;
    const key = `${Math.round(2 * px)} ${Math.round(2 * pz)}`;
    if (seen.has(key) || Math.hypot(px - x, pz - z) > 20) continue;
    seen.add(key);
    if ((of.water(px, pz)?.depth ?? 0) < 0.03) continue;
    out = Math.min(out, of.shore(px, pz));
    next.push([px + 0.5, pz], [px - 0.5, pz], [px, pz + 0.5], [px, pz - 0.5]);
  }
  return out;
}

/** One mark, as its numbers say. */
interface Mark {
  readonly p: Vec3;
  readonly half: number;
  readonly way: Vec3;
  readonly sway: number;
  readonly row: number;
}

const marksOf = ({ numbers }: { numbers: readonly number[] }): Mark[] =>
  Array.from({ length: numbers.length / PER_MARK }, (_, k) => {
    const own = numbers.slice(k * PER_MARK, (k + 1) * PER_MARK);
    const [x, y, z, half, , , , , a, b, c] = own as unknown as Numbers;
    const long = Math.hypot(a, b, c);
    return {
      p: [x, y, z],
      half,
      way: [a / long, b / long, c / long],
      sway: own[SWAY] as number,
      row: own[ROW] as number,
    };
  });

/** Whether a mace sits on a blade: the blade passes through its middle and sways as far. */
const sitsOn =
  (mace: Mark) =>
  (blade: Mark): boolean => {
    const by = sub(mace.p, blade.p);
    const along = dot(by, blade.way);
    const off = Math.sqrt(Math.max(0, dot(by, by) - along * along));
    return off < 0.01 && along < blade.half && blade.sway === mace.sway;
  };

/** The maces among the reeds of some squares by the water that no blade carries, and how many there are in all. */
function macesOf(paints: Paints): { all: Mark[]; bare: Mark[] } {
  const all: Mark[] = [];
  const bare: Mark[] = [];
  const byWater = paints.squares.filter(
    ([i, j]) =>
      Math.abs(land.shore((i + 0.5) * CHUNK, (j + 0.5) * CHUNK)) < CHUNK / 4,
  );
  for (const [i, j] of byWater) {
    if (all.length > 20) break;
    const { solids, grass } = paints.square(i, j, 0).bags;
    const blades = marksOf(grass);
    const maces = marksOf(solids).filter(
      ({ row, half }) => row === R.bark && half === 0.075,
    );
    all.push(...maces);
    bare.push(...maces.filter((mace) => !blades.some(sitsOn(mace))));
  }
  return { all, bare };
}

/** The places of all points of a sheet of water. */
const pointsOf = ({ mesh: { positions } }: Water): [number, number, number][] =>
  Array.from({ length: positions.length / 3 }, (_, k) => [
    positions[3 * k] as number,
    positions[3 * k + 1] as number,
    positions[3 * k + 2] as number,
  ]);

/** Where the points of a pond's sheet lie, on a grid as wide as its cells. */
const spotOf = (x: number, z: number): string =>
  [x, z].map((v) => Math.round(v / 0.75)).join(" ");

const firstSheet = ({ paint }: Paints["waters"][number]): Water[] =>
  paint().water.slice(0, 1);

/** How far a brook lies over ponds wherever both have water, and how deep the pond is there. Where the brook's own sheet runs on under its bank nobody sees either. */
function heightsOver(
  brook: Water,
  ponds: readonly Water[],
): { over: number; deep: number }[] {
  const found: { over: number; deep: number }[] = [];
  const points = pointsOf(brook).filter((_, k) => (brook.depth[k] ?? 0) > 0);
  for (const pond of ponds) {
    const own = new Map(
      pointsOf(pond).map(([x, y, z], k) => [
        spotOf(x, z),
        { y, deep: pond.depth[k] as number },
      ]),
    );
    for (const [x, y, z] of points) {
      const under = own.get(spotOf(x, z));
      if (under === undefined || Math.abs(y - under.y) > 0.2) continue;
      found.push({ over: y - under.y, deep: under.deep });
    }
  }
  return found;
}

describe("the land as it is painted", () => {
  const near = homes[0] ?? { x: 0, z: 0 };
  const [i, j] = [Math.floor(near.x / 48), Math.floor(near.z / 48)];

  it(
    "gives a square the same paint whatever was painted before it",
    () => {
      const alone = paintsOf(land, new Parts()).square(i, j, 1);
      const paints = paintsOf(land, new Parts());
      paints.square(i + 1, j, 0);
      paints.hills();
      const after = paints.square(i, j, 1);
      expect(after.placed).toEqual(alone.placed);
      expect(after.washes).toEqual(alone.washes);
      expect(after.bags).toEqual(alone.bags);
    },
    SLOW,
  );

  it(
    "lays every lake and pond at its level, as deep as the ground under it",
    () => {
      const { waters } = paintsOf(land, new Parts());
      for (const { level, at } of land.stills) {
        const own = waters.find((w) => w.at === at);
        const [sheet] = own?.paint().water ?? [];
        expect(sheet?.mesh.index.length).toBeGreaterThan(0);
        for (const [k, deep] of (sheet?.depth ?? []).entries()) {
          const [x, y, z] = [0, 1, 2].map(
            (axis) => sheet?.mesh.positions[k * 3 + axis],
          ) as [number, number, number];
          expect(y).toBeLessThanOrEqual(level);
          if (deep > 0 && land.shore(x, z) < 0) {
            expect(y).toBe(level);
            expect(land.height(x, z)).toBeCloseTo(level - deep, 4);
          }
        }
      }
    },
    SLOW,
  );

  it(
    "lets a brook run out over the rim of a pond, and end under its water",
    () => {
      const { waters } = paintsOf(land, new Parts());
      const stills = new Set<unknown>(land.stills.map(({ at }) => at));
      const sheetsOf = (isStill: boolean): Water[] =>
        waters
          .filter(({ at }) => stills.has(at) === isStill)
          .flatMap(firstSheet);
      const ponds = sheetsOf(true);
      const heights = sheetsOf(false).flatMap((brook) =>
        heightsOver(brook, ponds),
      );
      const rim = heights.filter(({ deep }) => deep < 0);
      expect(rim.length).toBeGreaterThan(0);
      expect(Math.min(...rim.map(({ over }) => over))).toBeGreaterThan(0.02);
      expect(Math.min(...heights.map(({ over }) => over))).toBeLessThan(-0.01);
    },
    SLOW,
  );
});

/** Every part that stands on a square, by its name and place. */
const standing = (paints: Paints, q: Square): string[] =>
  paints.cell(q).placed.map(({ id, p }) => `${id} ${p.join(" ")}`);

/** How far the wind moves each mark of a part. */
const swaysOf = (numbers: readonly number[] = []): number[] =>
  numbers.filter((_, i) => i % PER_MARK === SWAY);

/** The same for all variants of a part. */
const swaysIn = ({ all }: Parts, name: string): number[][] =>
  [...all]
    .filter(([id]) => id.startsWith(`${name}|`))
    .map(([, numbers]) => swaysOf(numbers));

/** Every bunch of flower heads in a cell, without their leaves. */
const headsOf = ({ placed }: ReturnType<Paints["cell"]>): Placed[] =>
  placed.filter(({ id }) => /^ground:\w+-\d+-\d+\|/.test(id));

describe("what grows on the land", () => {
  const { x, z } = homes[0] ?? { x: 0, z: 0 };
  const cell: Square = { x, z, size: 32, detail: 1 };

  it(
    "stands where it stands, however the ground is cut into squares",
    () => {
      const paints = paintsOf(land, new Parts());
      const quarters = [
        [-8, -8],
        [-8, 8],
        [8, -8],
        [8, 8],
      ].flatMap(([dx = 0, dz = 0]) =>
        standing(paints, { x: x + dx, z: z + dz, size: 16, detail: 1 }),
      );
      const whole = standing(paints, cell);
      expect(whole.length).toBeGreaterThan(100);
      expect(quarters.toSorted()).toEqual(whole.toSorted());
    },
    SLOW,
  );

  it(
    "stands on the ground, and never in deep water",
    () => {
      const { placed } = paintsOf(land, new Parts()).cell(cell);
      for (const { p } of placed) {
        expect(Math.abs(p[1] - land.height(p[0], p[2]))).toBeLessThan(0.3);
        expect(land.water(p[0], p[2])?.depth ?? 0).toBeLessThan(0.4);
      }
    },
    SLOW,
  );

  it(
    "bends the heads of cattails as far as their stems",
    () => {
      const parts = new Parts();
      const paints = paintsOf(land, parts);
      for (const [px, pz] of places.filter((p) => land.damp(...p) > 0.5)) {
        if (swaysIn(parts, "ground:mace-stem").length > 2) break;
        paints.cell({ x: px, z: pz, size: 12, detail: 1 });
      }
      const stems = swaysIn(parts, "ground:mace-stem");
      expect(stems.length).toBeGreaterThan(0);
      expect(swaysIn(parts, "ground:mace")).toEqual(stems);
    },
    SLOW,
  );

  it(
    "sets every mace among the reeds on a blade that stands under it",
    () => {
      const { all, bare } = macesOf(paintsOf(land, new Parts()));
      expect(all.length).toBeGreaterThan(0);
      expect(bare).toEqual([]);
    },
    SLOW,
  );

  it(
    "gives every head of a flower the stalk it sways with",
    () => {
      const parts = new Parts();
      const paints = paintsOf(land, parts);
      const cells = homes
        .slice(0, 6)
        .map((home) =>
          paints.cell({ x: home.x, z: home.z, size: 32, detail: 1 }),
        );
      const heads = cells.flatMap(headsOf);
      expect(heads.length).toBeGreaterThan(0);
      expect(heads.filter(({ full = 1 }) => full < 1)).toEqual([]);
      for (const id of new Set(heads.map((head) => head.id))) {
        const stalks = new Set(
          swaysOf(parts.all.get(id.replace("|", "-leaf|"))),
        );
        const bare = swaysOf(parts.all.get(id)).filter((s) => !stalks.has(s));
        expect(bare, id).toEqual([]);
      }
    },
    SLOW,
  );

  it(
    "plants no far woods inside the land's edge",
    () => {
      const { numbers, count } = paintsOf(land, new Parts()).farWoods().bags
        .far;
      expect(count).toBeGreaterThan(10_000);
      const nearest = Array.from({ length: count }, (_, k) =>
        land.past(
          numbers[k * PER_MARK] as number,
          numbers[k * PER_MARK + 2] as number,
        ),
      ).reduce((a, b) => Math.min(a, b));
      expect(nearest).toBeGreaterThan(0);
    },
    SLOW,
  );
});

describe("the yards of homes and landmarks", () => {
  const { yards, yardSolids } = paintsOf(land, new Parts());

  it(
    "each have a named board clear of ways and water, and no two villages share a name",
    () => {
      expect(yards.length).toBe(
        plan.placed.filter((p) => p.stature === "walls").length,
      );
      for (const { signs } of yards) {
        const { x, z, text } = (signs as Signs).board;
        expect(text).not.toBe("");
        expect(land.worn(x, z)).toBeLessThan(0.5);
        expect(land.water(x, z)).toBeUndefined();
      }
      const names = new Map(
        yards.map(({ id, signs }) => [id, signs?.board.text]),
      );
      const villages = plan.regions.map(({ lead }) => names.get(lead));
      expect(new Set(villages).size).toBe(villages.length);
    },
    SLOW,
  );

  it(
    "leave the ground before every home open",
    () => {
      const solids = yards.flatMap(({ id }) => yardSolids(id));
      expect(solids.length).toBeGreaterThan(100);
      const doors = homes.map(({ x, z, turn, foot }) => [
        x + Math.sin(turn) * (foot + 1),
        z + Math.cos(turn) * (foot + 1),
      ]);
      for (const [x = 0, z = 0] of doors) {
        const near = solids.filter(
          ({ at }) => Math.hypot(at[0] - x, at[2] - z) < 0.4,
        );
        expect(near).toEqual([]);
      }
    },
    SLOW,
  );

  it(
    "keep landmark fingerposts outside front doorway sightlines and pad board widths",
    () => {
      const byId = new Map(plan.placed.map((p) => [p.entity.id, p]));
      for (const { id, signs } of yards) {
        const { board, post } = signs as Signs;
        expect(board.half * 2).toBeGreaterThan(0.35);
        if (post === undefined) continue;
        const p = byId.get(id);
        if (p === undefined) continue;
        const s = Math.sin(p.turn);
        const c = Math.cos(p.turn);
        const dx = p.x + s * p.foot;
        const dz = p.z + c * p.foot;
        const lateral = (post.x - dx) * c - (post.z - dz) * s;
        const ahead = (post.x - dx) * s + (post.z - dz) * c;
        const inWedge =
          ahead > 0 && ahead < 12 && Math.abs(lateral) < 1.8 + 0.2 * ahead;
        expect(inWedge).toBe(false);
      }
    },
    SLOW,
  );
});

describe("the land of a painted world", () => {
  it(
    "is the same for many threads that ask for the same ground at once",
    async () => {
      const middle = homes[0] ?? { x: 0, z: 0 };
      const squares = [0, 1, 2, 3, 4, 5].map((k): Place => [
        Math.floor(middle.x / 48) + (k % 3) - 1,
        Math.floor(middle.z / 48) + (k >> 1) - 1,
      ]);
      const alone = squares.map((square) => readOf(land, square));
      const all = await readTogether(4, squares);
      for (const read of all) expect(read).toEqual(alone);
    },
    SLOW,
  );

  it(
    "gives every home level ground, clear of the water",
    () => {
      for (const { x, z } of homes) {
        const h = land.height(x, z);
        for (const [dx, dz] of [
          [2, 0],
          [-2, 0],
          [0, 2],
          [0, -2],
        ] as const) {
          expect(Math.abs(land.height(x + dx, z + dz) - h)).toBeLessThan(0.3);
        }
        expect(land.water(x, z)).toBeUndefined();
      }
    },
    SLOW,
  );

  it(
    "fills every lake and pond to its shore, whatever was built beside it",
    () => {
      const dry = land.stills.flatMap(dryIn);
      expect(dry).toEqual([]);
    },
    SLOW,
  );

  it.each([20, 60, 120])(
    "runs every brook out into still water or another brook, in a project of %i files",
    (files) => {
      const other = files === 60 ? plan : planOf(files);
      const wet = files === 60 ? land : landOf(other, measured(other));
      expect(wet.brooks.length).toBeGreaterThan(0);
      for (const brook of wet.brooks) {
        const end = brook.at(-1) as Reach;
        if (meetsAnother(wet.brooks, brook, end)) continue;
        expect(farthestOut(wet, end)).toBeLessThan(-5);
      }
    },
    SLOW,
  );

  it(
    "keeps every brook in its bed, under open water",
    () => {
      for (const brook of land.brooks) {
        const dry = brook.filter(
          ({ x, z }) => inside(x, z) && land.water(x, z) === undefined,
        );
        expect(dry.length / brook.length).toBeLessThan(0.02);
      }
    },
    SLOW,
  );

  it(
    "is steeper than turf can hold only where there is rock or a bank by the water",
    () => {
      const steep = places.filter(([x, z]) => {
        const [, up] = land.normal(x, z);
        const isWet = land.damp(x, z) > 0 || land.brook(x, z) < 6;
        return up < 0.7 && land.cliff(x, z) === 0 && !isWet;
      });
      expect(steep).toEqual([]);
    },
    SLOW,
  );

  it(
    "is the same for a page that has only its tables",
    () => {
      const { rasters, palettes, calm, wild, floors, treads } = held;
      const shown = landWith(land.plan, {
        rasters,
        palettes,
        calm,
        wild,
        floors,
        treads,
      });
      for (const [x, z] of places.filter((_, k) => k % 40 === 0)) {
        expect(shown.height(x, z)).toBe(land.height(x, z));
        expect(shown.water(x, z)).toEqual(land.water(x, z));
      }
    },
    SLOW,
  );

  it(
    "says in its maps which palettes a place shows, and that open land is green",
    () => {
      const names = [...new Set(plan.regions.map((r) => r.palette))];
      const { dry, countries } = landMaps(land, names);
      const { n, span, shares } = countries;
      for (const point of [0, n * 40 + 9, (n * n + n) / 2]) {
        const at = (i: number): number => ((i + 0.5) / n - 0.5) * span;
        const here = land.paletteSharesAt(
          at(point % n),
          at(Math.floor(point / n)),
        );
        for (const [name, share] of here) {
          const k = names.indexOf(name);
          const byte =
            shares[(Math.floor(k / 4) * n * n + point) * 4 + (k % 4)];
          expect((byte ?? 0) / 255).toBeCloseTo(share, 2);
        }
      }
      expect(dry.data[0]).toBe(0);
      expect(dry.data.some((dryness) => dryness > 0)).toBe(true);
    },
    SLOW,
  );

  it(
    "shows a weathered dead pocket around poor code without drying healthy neighborhoods",
    () => {
      const target = homes[0] as NonNullable<(typeof homes)[number]>;
      const healthy = homes.find(
        (h) => Math.hypot(h.x - target.x, h.z - target.z) > 60,
      ) as NonNullable<(typeof homes)[number]>;
      const marked = {
        ...plan,
        regions: plan.regions.map((r) => ({ ...r, quality: 0.8 })),
        placed: plan.placed.map((p) => {
          const isWeak =
            Math.hypot(p.x - target.x, p.z - target.z) < 18 &&
            p.region === target.region;
          return {
            ...p,
            entity: { ...p.entity, quality: isWeak ? 0.47 : 0.82 },
          };
        }),
      };
      const care = careFrom(marked, measured(marked).care, NO_NOTES);
      const weakDry = care.dryness(target.x, target.z);
      const healthyDry = care.dryness(healthy.x, healthy.z);
      // Dryness past 0.5 enters bare dead earth; healthy code stays well below 0.1.
      expect(weakDry).toBeGreaterThan(0.62);
      expect(healthyDry).toBeLessThan(0.1);
    },
    SLOW,
  );
});

describe("where a person first stands", () => {
  it(
    "is dry ground with a house before them and nothing at their feet",
    () => {
      const { x, z, yaw } = startOf(land);
      const [lookX, lookZ] = [-Math.sin(yaw), -Math.cos(yaw)];
      const isBefore = (home: {
        readonly x: number;
        readonly z: number;
      }): boolean => {
        const [dx, dz] = [home.x - x, home.z - z];
        const away = Math.hypot(dx, dz);
        return away > 10 && away < 45 && (dx * lookX + dz * lookZ) / away > 0.8;
      };
      expect(land.water(x, z)).toBeUndefined();
      expect(inside(x, z)).toBe(true);
      expect(homes.some(isBefore)).toBe(true);
      for (const { x: px, z: pz } of plan.placed) {
        expect(Math.hypot(px - x, pz - z)).toBeGreaterThan(2);
      }
    },
    SLOW,
  );
});

describe("what a foot comes down on", () => {
  const { under } = footfallOn(land);
  const { crossings, starts, x, z } = held.tracks;
  const isGreen = (px: number, pz: number): boolean =>
    ["grass", "leaves"].includes(under(px, pz));

  it(
    "is wood or stone where a way crosses water",
    () => {
      expect(crossings.length).toBeGreaterThan(0);
      for (const crossing of crossings) {
        const by = crossing.by === "planks" ? "wood" : "stone";
        expect(under(crossing.x, crossing.z)).toBe(by);
      }
    },
    SLOW,
  );

  it.each(["planks", "stones"] as const)(
    "is dry over the water on %s, from one bank to the other",
    (by) => {
      const own = crossings.map((crossing) => ({ ...crossing, by }));
      const tracks = { ...held.tracks, crossings: own };
      const decks = decksOf({ ...land, held: { ...held, tracks } });
      expect(decks.length).toBe(crossings.length);
      for (const deck of decks) {
        const middle = onDeck(deck, deck.x, deck.z) as number;
        expect(land.water(deck.x, deck.z, middle)).toBeUndefined();
        for (const [k, side] of [-1, 1].entries()) {
          const px = deck.x + Math.sin(deck.turn) * deck.reach * side;
          const pz = deck.z + Math.cos(deck.turn) * deck.reach * side;
          const bank = land.height(px, pz);
          expect(land.water(px, pz, bank)).toBeUndefined();
          const up = (deck.ends[k] as number) - bank;
          expect(up).toBeLessThan(0.8);
        }
      }
    },
    SLOW,
  );

  it(
    "is bare along the ways and green away from them",
    () => {
      const middles = Array.from(starts.slice(1), (end, way) =>
        Math.floor(((starts[way] as number) + end) / 2),
      );
      const bare = middles.filter(
        (k) => !isGreen(x[k] as number, z[k] as number),
      );
      expect(bare.length).toBeGreaterThan(middles.length / 3);
      const green = places
        .filter((_, k) => k % 8 === 0)
        .filter(([px, pz]) => isGreen(px, pz));
      expect(green.length).toBeGreaterThan(0.9 * (places.length / 8));
    },
    SLOW,
  );
});

it("finds the gate of every yard that has one, at its edge", () => {
  const gates = gatesOf(held.yards);
  expect(gates.length).toBeGreaterThan(0);
  for (const [x, z] of gates) {
    const near = held.yards.places.some(
      (yard) => Math.hypot(yard.x - x, yard.z - z) <= yard.radius,
    );
    expect(near).toBe(true);
  }
});
