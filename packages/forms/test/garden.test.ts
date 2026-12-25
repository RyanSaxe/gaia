import {
  BAGS,
  type Marks,
  PER_MARK,
  Paint,
  Parts,
  Planter,
  R,
  type Spot,
  type Wash,
  beds,
  board,
  fern,
  spaced,
  stand,
} from "@gaia/forms";
import { type Vec3, drawsFrom } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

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
