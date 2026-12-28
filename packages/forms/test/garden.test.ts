import {
  BAGS,
  type Marks,
  PER_MARK,
  Paint,
  Parts,
  Planter,
  R,
  Site,
  type Spot,
  type Wash,
  beds,
  board,
  fence,
  fern,
  type Form,
  garden,
  gate,
  hedge,
  spaced,
  stand,
  vertexOf,
  wall,
  type Yard,
} from "@gaia/forms";
import { type Vec3, drawsFrom, streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import { SLOW, numbersOf } from "./plants.ts";

/** A hillside with a path along z = 0. */
const HILL: beds.Ground = {
  height: (x, z) => 5 + 0.2 * x - 0.1 * z,
  normal: () => [0, 1, 0],
  tone: () => -0.1,
  onPath: (_, z) => (Math.abs(z) < 0.3 ? 1 : 0),
};

const placesIn = ({ numbers, count }: Marks): Vec3[] =>
  Array.from({ length: count }, (_, i) => {
    const [x, y, z] = numbers.slice(i * PER_MARK, i * PER_MARK + 3) as [
      number,
      number,
      number,
    ];
    return [x, y, z];
  });

const cornersOf = ({ mesh: { positions } }: Wash): Vec3[] =>
  Array.from({ length: positions.length / 3 }, (_, i): Vec3 => [
    positions[i * 3] as number,
    positions[i * 3 + 1] as number,
    positions[i * 3 + 2] as number,
  ]);

/** Plants whose leaves are smooth sheets of paint, and not dabs alone. */
const SMOOTH: ReadonlySet<string> = new Set(["daylily", "hosta"]);

const ROW = 30;
type Planting = (
  plot: beds.Plot,
  draw: () => number,
  ground: beds.Ground,
) => void;
const AT = { x: 3, z: 2 };
const PLANTS: Readonly<Record<string, Planting>> = {
  daylily: (...on) => beds.daylily(...on, { ...AT, size: 1 }),
  hosta: (...on) => beds.hosta(...on, { ...AT, size: 1 }),
  drift: (...on) => beds.drift(...on, { ...AT, n: 5, h: 1, row: ROW }),
  bush: (...on) => beds.bush(...on, { ...AT, w: 0.5, h: 0.6, row: ROW }),
  hydrangea: (...on) =>
    beds.hydrangea(...on, { ...AT, w: 0.5, h: 0.6, row: ROW }),
  meadow: (...on) => beds.meadow(...on, { ...AT, w: 0.4, h: 0.5, row: ROW }),
  mat: (...on) => beds.mat(...on, { ...AT, w: 0.6, row: ROW }),
  lavender: (...on) => beds.lavender(...on, { ...AT, w: 0.4, h: 0.4 }),
};

function planted(plant: Planting): Paint {
  const plot = new beds.Plot(new Paint(new Parts()));
  plant(plot, drawsFrom(7), HILL);
  return plot.done();
}

describe("garden beds", () => {
  it.each(Object.entries(PLANTS))(
    "keep a %s on the ground where it was planted",
    (name, plant) => {
      const { bags, washes } = planted(plant);
      expect(washes.length > 0).toBe(SMOOTH.has(name));
      const places = [
        ...BAGS.flatMap((bag) => placesIn(bags[bag])),
        ...washes.flatMap(cornersOf),
      ];
      expect(places.length).toBeGreaterThan(50);
      for (const [x, y, z] of places) {
        expect(Math.hypot(x - AT.x, z - AT.z)).toBeLessThan(1.6);
        const above = y - HILL.height(x, z);
        expect(above).toBeGreaterThan(-0.35);
        expect(above).toBeLessThan(2);
      }
    },
  );

  it("leave a path free where a mat runs over it", () => {
    const { bags } = planted((...on) =>
      beds.mat(...on, { x: 0, z: 0, w: 1, row: ROW }),
    );
    const leaves = placesIn(bags.leaves);
    expect(leaves.length).toBeGreaterThan(20);
    expect(leaves.filter(([x, , z]) => HILL.onPath(x, z) > 0)).toEqual([]);
  });
});

describe("a planter", () => {
  it("never stands the same frond beside its twin", () => {
    const paint = new Paint(new Parts());
    const p: Vec3 = [0, 0, 0];
    fern(new Planter(paint), drawsFrom(3), { p, size: 1, fronds: 10 });
    const fronds = paint.placed.filter(({ id }) => id.startsWith("frond|"));
    expect(fronds).toHaveLength(10);
    expect(new Set(fronds.map(({ id }) => id)).size).toBe(10);
  });
});

interface Span {
  readonly least: number;
  readonly most: number;
}
/** From where to where places go along one axis. */
function spanOf(places: readonly number[], axis: number): Span {
  const all = places.filter((_, i) => i % 3 === axis);
  return { least: Math.min(...all), most: Math.max(...all) };
}

describe("yards", () => {
  it("walk round a corner in even steps", () => {
    const corner: readonly Spot[] = [
      [0, 0],
      [3, 0],
      [3, 2],
    ];
    const places = spaced(corner, 0.5);
    expect(places).toHaveLength(11);
    for (const [i, [x, z]] of places.entries()) {
      const walked = i * 0.5;
      expect(x).toBeCloseTo(Math.min(3, walked));
      expect(z).toBeCloseTo(Math.max(0, walked - 3));
    }
  });

  it("set a thing down where it is to stand, turned about its own foot", () => {
    const parts = new Parts();
    const yard = new Paint(parts);
    stand(yard, parts, [10, 5, -4], Math.PI / 2, (site) =>
      board(site, {
        from: [0, 0, 0],
        to: [2, 0, 0],
        wide: 0.2,
        thick: 0.04,
        across: [0, 1, 0],
        row: R.timber,
        tone: 0,
      }),
    );
    // What ran along x runs away from the eye after a quarter turn.
    const { positions } = yard.wood;
    const [x, y, z] = [0, 1, 2].map((axis) => spanOf(positions, axis)) as [
      Span,
      Span,
      Span,
    ];
    expect(x.least).toBeCloseTo(9.98);
    expect(y.most).toBeCloseTo(5.1);
    expect(z.least).toBeCloseTo(-6);
    expect(z.most).toBeCloseTo(-4);
    // Its grain comes along with it.
    for (const { p } of yard.placed) {
      expect(p[2]).toBeGreaterThan(-6);
      expect(p[2]).toBeLessThan(-4);
    }
    expect(yard.placed.length).toBeGreaterThan(0);
  });
});

/** Every place that a yard's wood and its washes go through, and where its parts stand. */
const placesOn = ({ firm: { paint } }: Yard): readonly Vec3[] => [
  ...Array.from({ length: paint.wood.positions.length / 3 }, (_, i): Vec3 => [
    paint.wood.positions[i * 3] as number,
    paint.wood.positions[i * 3 + 1] as number,
    paint.wood.positions[i * 3 + 2] as number,
  ]),
  ...paint.washes.flatMap(cornersOf),
  ...paint.placed.map(({ p }) => p),
];

const yardOn = (age: Yard["age"]): Yard => {
  const parts = new Parts();
  return {
    parts,
    firm: new Site(new Paint(parts)),
    loose: new Site(new Paint(parts)),
    draw: drawsFrom(5),
    height: (x, z) => HILL.height(x, z),
    age,
    seed: 5,
    detail: 0,
  };
};

/** How many edges of loose triangles don't meet one that runs the other way. A solid body whose faces all look outward has none. */
function openEdges({ positions }: Paint["wood"]): number {
  const corner = (i: number): string => vertexOf(positions, i).join();
  const over = new Map<string, number>();
  const count = (edge: string, by: number): void => {
    over.set(edge, (over.get(edge) ?? 0) + by);
  };
  for (let i = 0; i < positions.length / 3; i++) {
    const [from, to] = [corner(i), corner(i % 3 === 2 ? i - 2 : i + 1)];
    count(`${from} ${to}`, 1);
    count(`${to} ${from}`, -1);
  }
  return [...over.values()].filter((left) => left > 0).length;
}

const EDGE = {
  points: [
    [0, 0],
    [6, 1],
    [8, 6],
  ],
  front: false,
  seed: 5,
} as const;
const EDGES: Readonly<Record<string, (yard: Yard) => void>> = {
  pickets: (yard) => fence(yard, { ...EDGE, of: "picket" }),
  rails: (yard) => fence(yard, { ...EDGE, of: "rail" }),
  hazel: (yard) => fence(yard, { ...EDGE, of: "wattle" }),
  hedge: (yard) => hedge(yard, { ...EDGE, share: 3000 }),
  wall: (yard) => wall(yard, EDGE),
};

const THINGS = [
  "hives",
  "well",
  "bench",
  "washing",
  "vegetables",
  "woodpile",
  "barrow",
  "apple",
] as const;
const made = (
  thing: (typeof THINGS)[number],
  age: Yard["age"],
  parts = new Parts(),
): Form => garden({ thing, age, rand: streamOf("a yard") }, parts);

describe("garden things", () => {
  it.each(Object.entries(EDGES))(
    "that bound a yard follow its slope: %s",
    (_, painted) => {
      const yard = yardOn(1);
      painted(yard);
      const over = placesOn(yard).map(([x, y, z]) => y - HILL.height(x, z));
      const least = over.reduce((a, b) => Math.min(a, b));
      const most = over.reduce((a, b) => Math.max(a, b));
      expect(least).toBeLessThan(0);
      expect(least).toBeGreaterThan(-1);
      expect(most).toBeGreaterThan(0.6);
      expect(most).toBeLessThan(1.6);
    },
    SLOW,
  );

  it.each(["rail", "wattle"] as const)(
    "show solid wood where a %s fence is cut, and no hole",
    (of) => {
      const yard = yardOn(1);
      fence(yard, { ...EDGE, of });
      expect(openEdges(yard.firm.paint.wood)).toBe(0);
    },
  );

  it.each(["washing", "vegetables"] as const)(
    "show solid wood at the ends of every pole: %s",
    (thing) => {
      const open = made(thing, 1).paints.map(({ wood }) => openEdges(wood));
      expect(Math.max(...open)).toBe(0);
    },
  );

  it("fall apart when nobody comes", () => {
    const [kept, ruined] = ([0, 4] as const).map((age) => {
      const yard = yardOn(age);
      fence(yard, { ...EDGE, of: "picket" });
      return yard.firm.paint.wood.rows.length;
    }) as [number, number];
    expect(ruined).toBeLessThan(kept * 0.7);
  });

  it("leave the way through a gate free where it stands open", () => {
    const yard = yardOn(0);
    const at = { x: 0, z: 0, turn: 0, half: 0.7 };
    gate(yard, { ...at, of: "picket", hasArch: true });
    // A person walks along z past the open leaf, below the arch.
    const inWay = placesOn(yard).filter(([x, y, z]) => {
      const over = y - HILL.height(x, z);
      return x > 0 && x < 0.45 && over > 0.3 && over < 1.7;
    });
    expect(inWay).toEqual([]);
  });

  it.each(THINGS)(
    "are the same whenever they are made, and keep near where they stand: %s",
    (thing) => {
      const used = new Parts();
      made(thing === "well" ? "apple" : "well", 2, used);
      const form = made(thing, 2, used);
      expect(numbersOf(form)).toEqual(numbersOf(made(thing, 2)));
      const { radius, height, paints } = form;
      for (const { p } of paints.flatMap(({ placed }) => placed)) {
        expect(Math.hypot(p[0], p[2])).toBeLessThan(radius * 1.5 + 0.3);
        // Beans climb out of a bed that is low by its own account.
        expect(p[1]).toBeLessThan(height + 0.7);
      }
    },
    SLOW,
  );

  it("keeps apple blossom swing boughs inside the tree footprint and billows washing sheets grounded for slopes", () => {
    for (let s = 1; s <= 6; s++) {
      const blossom = garden(
        { thing: "apple", style: "blossom", age: 0, rand: streamOf(`ab-${s}`) },
        new Parts(),
      );
      let maxR = 0;
      for (const paint of blossom.paints) {
        for (const arr of [paint.wood.positions, paint.built.positions]) {
          for (let i = 0; i < arr.length; i += 3) {
            maxR = Math.max(
              maxR,
              Math.hypot(arr[i] as number, arr[i + 2] as number),
            );
          }
        }
      }
      expect(maxR).toBeLessThanOrEqual(blossom.radius);
    }

    const sheets = garden(
      { thing: "washing", style: "sheets", age: 0, rand: streamOf("ws-slope") },
      new Parts(),
    );
    expect(sheets.paints[0]?.washes.length ?? 0).toBeGreaterThanOrEqual(8);
    let minBuiltY = Infinity;
    let minWoodY = Infinity;
    for (const paint of sheets.paints) {
      for (let i = 1; i < paint.built.positions.length; i += 3) {
        minBuiltY = Math.min(minBuiltY, paint.built.positions[i] as number);
      }
      for (let i = 1; i < paint.wood.positions.length; i += 3) {
        minWoodY = Math.min(minWoodY, paint.wood.positions[i] as number);
      }
    }
    expect(minBuiltY).toBeLessThanOrEqual(-0.79);
    expect(minWoodY).toBeLessThanOrEqual(-0.59);
  });
});
