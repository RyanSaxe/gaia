import {
  BAGS,
  type Block,
  type Form,
  type Growth,
  type HomeAsked,
  type HomePlan,
  MARK,
  type Mesh,
  PER_MARK,
  type Paint,
  Parts,
  type Post,
  R,
  TRADITIONS,
  type Volume,
  type Weight,
  home,
  planHome,
  vertexOf,
} from "@gaia/forms";
import {
  type Vec3,
  cross,
  distance,
  dot,
  mix,
  streamOf,
  sub,
  totalOf,
} from "@gaia/numbers";
import { beforeAll, describe, expect, it } from "vitest";

const GROWTHS = [
  "gathered",
  "strung",
  "elbow",
  "climbed",
] as const satisfies readonly Growth[];
const WEIGHTS = [0, 1, 2, 3, 4] as const satisfies readonly Weight[];
const WAYS = Object.values(TRADITIONS).flatMap((tradition) =>
  GROWTHS.map((growth) => ({ tradition, growth })),
);

const plansOf = (seed: string): HomePlan[] =>
  WAYS.flatMap(({ tradition, growth }) =>
    WEIGHTS.map((weight) =>
      planHome(streamOf(seed), weight, growth, tradition),
    ),
  );

const isIndoors = ({ volumes }: HomePlan, x: number, z: number): boolean =>
  volumes.some((v) => v.covers(x, z));

/** The ground a home covers, in square meters. */
const groundOf = (plan: HomePlan): number => {
  const steps = Array.from({ length: 80 }, (_, i) => i - 39.5);
  const covered = steps.map(
    (x) => steps.filter((z) => isIndoors(plan, x, z)).length,
  );
  return totalOf(covered);
};

describe("plans of homes", () => {
  it("open their door to the garden, under their porch", () => {
    for (const plan of ["one", "two", "three"].flatMap(plansOf)) {
      const { door, porch } = plan;
      expect(isIndoors(plan, door.x, door.z - 0.2)).toBe(true);
      expect(isIndoors(plan, door.x, door.z + 0.6)).toBe(false);
      if (porch === undefined) continue;
      expect(door.x).toBeGreaterThan(porch.x0);
      expect(door.x).toBeLessThan(porch.x1);
      expect(porch.front).toBeGreaterThan(door.z);
    }
  });

  it("cover more ground the more a home weighs", () => {
    for (const { tradition, growth } of WAYS) {
      const grounds = WEIGHTS.map((weight) =>
        groundOf(planHome(streamOf("a home"), weight, growth, tradition)),
      );
      expect([...new Set(grounds)].toSorted((a, b) => a - b)).toEqual(grounds);
    }
  });

  it("are the same whenever they are drawn", () => {
    expect(plansOf("a home")).toEqual(plansOf("a home"));
    expect(plansOf("another")).not.toEqual(plansOf("a home"));
  });
});

/** A whole home takes a second, and many times that on a busy machine. */
const SLOW = 120_000;

type Asked = Omit<HomeAsked, "rand">;
const COTTAGE = {
  tradition: "thatch",
  growth: "gathered",
  climber: "roses",
  weight: 1,
  age: 1,
} as const satisfies Asked;

const built = (asked: Asked, seed: string, parts = new Parts()): Form =>
  home({ ...asked, rand: streamOf(seed) }, parts);

/** All numbers a home is painted with. */
const numbersOf = ({ paints }: Form): unknown =>
  paints.map(({ bags, built: planks, wood, washes, placed }) => [
    BAGS.map((name) => bags[name].numbers),
    planks.positions,
    wood.positions,
    washes,
    placed,
  ]);

/** The lowest its walls go. */
const footOf = ({ paints }: Form): number =>
  paints
    .flatMap(({ washes }) => washes)
    .flatMap(({ mesh }) =>
      Array.from(mesh.positions).filter((_, i) => i % 3 === 1),
    )
    .reduce((a, b) => Math.min(a, b));

/** Whether a walker is stopped at a place on the ground. */
const isBlocked = (
  solids: readonly (Post | Block)[],
  x: number,
  z: number,
): boolean =>
  solids.some((solid) => {
    const [dx, dz] = [x - solid.at[0], z - solid.at[2]];
    if ("radius" in solid) return Math.hypot(dx, dz) < solid.radius;
    if (solid.at[1] + solid.half[1] < 1) return false;
    const [sin, cos] = [Math.sin(solid.turn), Math.cos(solid.turn)];
    const isAcross = Math.abs(dx * cos - dz * sin) < solid.half[0];
    return isAcross && Math.abs(dx * sin + dz * cos) < solid.half[2];
  });

/** Whether a walker gets from the front of a home four meters in. */
const isWayIn = ({ solids, front }: Form): boolean => {
  const [x, , z] = front?.at ?? [0, 0, 0];
  const steps = Array.from({ length: 40 }, (_, i) => z - i / 10);
  return !steps.some((step) => isBlocked(solids, x, step));
};

/** The middle of every edge of the timber that was built in, once each. */
function timberOf({ paints }: Form): Vec3[] {
  const middles = paints.flatMap(({ built: { positions, rows } }) =>
    rows.flatMap((row, i) => {
      if (row !== R.timber) return [];
      const next = i % 3 === 2 ? i - 2 : i + 1;
      return [mix(vertexOf(positions, i), vertexOf(positions, next), 0.5)];
    }),
  );
  return [...new Map(middles.map((p) => [p.join(), p])).values()];
}

/** How high a triangle lies over a place on the ground, or below everything where it doesn't. */
function heightIn(
  [a, b, c]: readonly [Vec3, Vec3, Vec3],
  x: number,
  z: number,
): number {
  const twice = cross(sub(b, a), sub(c, a))[1];
  const share = (p: Vec3, q: Vec3): number =>
    ((p[2] - z) * (q[0] - x) - (p[0] - x) * (q[2] - z)) / twice;
  const [u, v, w] = [share(b, c), share(c, a), share(a, b)];
  if (Math.min(u, v, w) < 0) return -Infinity;
  return u * a[1] + v * b[1] + w * c[1];
}

/** How far some places of a home lie straight above the turf of its roof, at most. */
function overTurf({ paints }: Form, places: readonly Vec3[]): number {
  const turf = paints
    .flatMap(({ washes }) => washes.filter(({ row }) => row === R.lawn))
    .flatMap(({ mesh: { positions, index } }) => {
      const corners = Array.from(index, (i) => vertexOf(positions, i));
      return corners.flatMap((a, i) =>
        i % 3 === 0
          ? [[a, corners[i + 1] as Vec3, corners[i + 2] as Vec3] as const]
          : [],
      );
    });
  const over = places.map(([x, y, z]) => {
    const heights = turf.map((triangle) => heightIn(triangle, x, z));
    const top = heights.reduce((p, q) => Math.max(p, q), -Infinity);
    return top === -Infinity ? 0 : y - top;
  });
  return over.reduce((p, q) => Math.max(p, q), 0);
}

/** Every corner that a triangle of a mesh uses. */
const cornersOf = ({ positions, index }: Mesh): Vec3[] =>
  Array.from(index, (i) => vertexOf(positions, i));

const placesIn = (of: ArrayLike<number>): Vec3[] =>
  Array.from({ length: of.length / 3 }, (_, i) => vertexOf(of, i));

/** The corners of everything that was built in one color. */
const cornersIn = ({ paints }: Form, color: number): Vec3[] =>
  paints.flatMap(({ built: { positions, rows } }) =>
    rows.flatMap((row, i) => (row === color ? [vertexOf(positions, i)] : [])),
  );

/** The share of some places that lie behind the nearest stroke on a wall of logs. */
function behindLogs({ paints }: Form, places: readonly Vec3[]): number {
  const strokes = paints.flatMap(({ bags: { solids } }) =>
    Array.from({ length: solids.count }, (_, i) =>
      solids.numbers.slice(i * PER_MARK, (i + 1) * PER_MARK),
    ),
  );
  const logs = strokes
    .filter((mark) => mark[13] === R.bark || mark[13] === R.timber)
    .map((mark) => ({ p: vertexOf(mark, 0), n: vertexOf(mark.slice(4), 0) }));
  const behind = places.filter((place) => {
    const { p, n } = logs.reduce((a, b) =>
      distance(b.p, place) < distance(a.p, place) ? b : a,
    );
    return dot(sub(place, p), n) < 0;
  });
  return behind.length / places.length;
}

/** Whether each corner of a mesh is lit from the side that its triangle faces. */
function agreements({ positions, normals, index }: Mesh): boolean[] {
  const at = (i: number): Vec3 => vertexOf(positions, index[i] as number);
  return Array.from(index, (v, i) => {
    const first = i - (i % 3);
    const [a, b, c] = [at(first), at(first + 1), at(first + 2)];
    return dot(cross(sub(b, a), sub(c, a)), vertexOf(normals, v)) > 0;
  });
}

/** How high the plank walls of a home go at a place on its ground. */
function plankedAt({ paints }: Form, [x, , z]: Vec3): number {
  const walls = paints
    .flatMap(({ washes }) => washes)
    .filter(({ rows }) => rows?.[0] === R.timber);
  const heights = walls.flatMap(({ mesh: { positions, index } }) =>
    Array.from(index, (i) => vertexOf(positions, i))
      .filter((p) => Math.hypot(p[0] - x, p[2] - z) < 0.16)
      .map((p) => p[1]),
  );
  return Math.max(...heights);
}

describe("homes", () => {
  let whole: Form;
  beforeAll(() => {
    whole = built(COTTAGE, "a home");
  }, SLOW);

  it(
    "are the same whenever they are built, whoever used the parts before",
    () => {
      const parts = new Parts();
      built({ ...COTTAGE, tradition: "slate" }, "another", parts);
      const again = numbersOf(built(COTTAGE, "a home", parts));
      expect(again).toEqual(numbersOf(whole));
      expect(again).not.toEqual(numbersOf(built(COTTAGE, "a second home")));
    },
    SLOW,
  );

  it(
    "leave the way to their door free, and grow with what they mean",
    () => {
      const { radius: least } = built({ ...COTTAGE, weight: 0 }, "a home");
      for (const tradition of ["halftimber", "villa"] as const) {
        const { front, solids, radius } = built(
          { ...COTTAGE, tradition, weight: 2 },
          "a home",
        );
        const [x, , z] = front?.at ?? [0, 0, 0];
        expect(isBlocked(solids, x, z)).toBe(false);
        expect(radius).toBeGreaterThan(least);
      }
    },
    SLOW,
  );

  it(
    "reach down to the land where it falls away",
    () => {
      const falls = { height: (x: number): number => -0.7 * Math.abs(x) };
      const sloped = footOf(built({ ...COTTAGE, land: falls }, "a home"));
      expect(sloped).toBeLessThan(footOf(whole) - 0.5);
    },
    SLOW,
  );

  it(
    "lay the poles of an old roof into its turf, however it sags",
    () => {
      const old = { ...COTTAGE, tradition: "turf", age: 2 } as const;
      for (const asked of [
        { ...old, growth: "climbed" },
        // This one has a steep square tower, too.
        { ...old, growth: "elbow", weight: 3 },
      ] as const) {
        const roofed = built(asked, "a home");
        const poles = overTurf(roofed, timberOf(roofed));
        expect(poles).toBeGreaterThan(0);
        expect(poles).toBeLessThan(0.25);
      }
    },
    SLOW,
  );

  it(
    "keep the flowers on a wild roof of turf down in its grass",
    () => {
      const wild = { ...COTTAGE, tradition: "turf", age: 3 } as const;
      const roofed = built({ ...wild, growth: "climbed" }, "a home");
      const patches = roofed.paints
        .flatMap(({ placed }) => placed)
        .filter(({ id }) => id.startsWith("home sown|"))
        .map(({ p }) => p);
      const over = overTurf(roofed, patches);
      expect(over).toBeGreaterThan(0.1);
      expect(over).toBeLessThan(0.32);
    },
    SLOW,
  );

  it(
    "hang their shutters before a wall of logs, and not in it",
    () => {
      const asked = { ...COTTAGE, tradition: "turf", age: 0 } as const;
      const logHouse = built(asked, "a home");
      const shutters = cornersIn(logHouse, R.canna);
      expect(shutters).not.toEqual([]);
      expect(behindLogs(logHouse, shutters)).toBeLessThan(0.2);
    },
    SLOW,
  );

  it(
    "let the light run smoothly along the torn edge of a roof",
    () => {
      const old = { ...COTTAGE, tradition: "turf", age: 3 } as const;
      const ways = new Map<string, Set<string>>();
      const facing: boolean[] = [];
      const washes = built(old, "a home").paints.flatMap(
        (paint) => paint.washes,
      );
      for (const { mesh } of washes) {
        // Every place of a torn edge faces up by the same.
        const up = Array.from(mesh.normals).filter((_, i) => i % 3 === 1);
        if (up.some((y) => y !== Math.fround(0.4))) continue;
        for (const i of mesh.index) {
          const p = vertexOf(mesh.positions, i).join();
          const n = vertexOf(mesh.normals, i).join();
          ways.set(p, (ways.get(p) ?? new Set()).add(n));
        }
        facing.push(...agreements(mesh));
      }
      expect(ways.size).toBeGreaterThan(20);
      expect(Math.max(...[...ways.values()].map(({ size }) => size))).toBe(1);
      // At a sharp fold a corner or two may lean the other way.
      const astray = facing.filter((agrees) => !agrees).length;
      expect(astray).toBeLessThan(facing.length * 0.02);
    },
    SLOW,
  );

  it(
    "close the gable of a shed up to its roof",
    () => {
      const asked = { ...COTTAGE, growth: "climbed", age: 0 } as const;
      const { weight, growth } = asked;
      const draw = streamOf("a home").fork("plan");
      const { volumes } = planHome(draw, weight, growth, TRADITIONS.thatch);
      const sheds = volumes.flatMap((v) =>
        v.round || v.skin !== "rough" ? [] : [v],
      );
      expect(sheds).not.toEqual([]);
      const cottage = built(asked, "a home");
      for (const v of sheds) {
        const [a, , b, , , , , , c, , d, , e, , f] = v.frame.elements;
        for (const k of [-0.3, -0.5, -0.7, 0.3, 0.5, 0.7]) {
          const [x, z] = [v.wide[1] * Math.abs(k), (Math.sign(k) * v.l) / 2];
          const at: Vec3 = [a * x + c * z + e, 0, b * x + d * z + f];
          const gap = v.roofY(x, z * 0.99) - plankedAt(cottage, at);
          expect(gap).toBeLessThan(0.15);
        }
      }
    },
    SLOW,
  );

  // On slate only the trim of the eave reaches far, on thatch the roof itself.
  it.each(["slate", "thatch"] as const)(
    "let no eave of a wing come out through the gable of the main house: %s",
    (tradition) => {
      const growth = "gathered";
      const draw = streamOf("a").fork("plan");
      const { volumes } = planHome(draw, 1, growth, TRADITIONS[tradition]);
      const main = volumes[0] as Volume;
      if (main.round) throw new Error("The main house is round");
      const [a, , b, , , , , , c, , d, , e, , f] = main.back.elements;
      const winged = built({ ...COTTAGE, tradition, growth }, "a");
      const { washes, built: solids } = winged.paints[0] as Paint;
      const sheets = washes.flatMap(({ mesh }) => cornersOf(mesh));
      const out = [...sheets, ...placesIn(solids.positions)].filter(
        ([x, y, z]) => {
          const across = a * x + c * z + e;
          const past = Math.abs(b * x + d * z + f) - main.l / 2;
          const isBeside = Math.abs(across) < main.w / 2 - 0.6;
          const isAtEave = y > main.h - 0.6 && y < main.h - 0.1;
          return isBeside && isAtEave && past > 0.2 && past < 1;
        },
      );
      expect(out).toEqual([]);
    },
    SLOW,
  );

  it(
    "let no end of a wing's roof come out through the part beside it",
    () => {
      const how = { tradition: "halftimber", growth: "gathered" } as const;
      const draw = streamOf("a").fork("plan");
      const { volumes } = planHome(draw, 3, how.growth, TRADITIONS.halftimber);
      const wing = volumes.find(({ id }) => id === "wing") as Volume;
      const slope = wing.round ? undefined : wing.slopes[-1];
      if (wing.round || !slope) throw new Error("The wing has no such slope");
      const [a, , b, , , , , , c, , d, , e, , f] = wing.back.elements;
      const winged = built({ ...COTTAGE, ...how, weight: 3 }, "a");
      const { washes, built: solids } = winged.paints[0] as Paint;
      const sheets = washes.flatMap(({ mesh }) => cornersOf(mesh));
      const out = [...sheets, ...placesIn(solids.positions)].filter(
        ([x, y, z]) => {
          const down = -(a * x + c * z + e) / slope.reach;
          const past = -(b * x + d * z + f) - wing.l / 2;
          const isLow = down > 0.86 && down < 1.02;
          const isPast = past > 0.15 && past < wing.oz + 0.1;
          return isLow && isPast && Math.abs(y - wing.onSlope(-1, down)) < 0.3;
        },
      );
      expect(out).toEqual([]);
    },
    SLOW,
  );

  it(
    "paint no mark of endless size, even where a climber has a stem without a leaf",
    () => {
      const falls = { height: (x: number): number => -0.7 * Math.abs(x) };
      const { paints } = built(
        {
          tradition: "shingle",
          growth: "strung",
          climber: "wisteria",
          weight: 0,
          age: 1,
          land: falls,
        },
        "another",
      );
      const bags = paints.flatMap((paint) => Object.values(paint.bags));
      const numbers = bags.flatMap((bag) => bag.numbers);
      expect(numbers.every(Number.isFinite)).toBe(true);
    },
    SLOW,
  );
  it(
    "grow no stem of a climber thicker below the floor than above it",
    () => {
      const land = {
        height: (x: number, z: number): number => -0.1 * Math.hypot(x, z),
      };
      const asked = { ...COTTAGE, tradition: "halftimber", land } as const;
      const { bags } = built(asked, "house 5").paints[0] as Paint;
      const strokes = Array.from({ length: bags.solids.count }, (_, k) =>
        bags.solids.numbers.slice(k * PER_MARK, (k + 1) * PER_MARK),
      );
      // Stems are streaks of timber of one length.
      const stems = strokes.filter(
        (mark) =>
          mark[3] === 0.11 && mark[12] === MARK.streak && mark[13] === R.timber,
      );
      expect(stems).not.toEqual([]);
      const heights = stems.map((mark) => mark[7] as number);
      expect(Math.max(...heights)).toBeLessThanOrEqual(0.11);
    },
    SLOW,
  );

  it(
    "go dark and stand open once they are ruins",
    () => {
      const ruin = built({ ...COTTAGE, age: 4 }, "a home");
      expect(whole.lamps).not.toEqual([]);
      expect(ruin.lamps).toEqual([]);
      expect(isWayIn(whole)).toBe(false);
      expect(isWayIn(ruin)).toBe(true);
    },
    SLOW,
  );
});
