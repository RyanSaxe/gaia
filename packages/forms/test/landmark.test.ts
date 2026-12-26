import {
  BAGS,
  type Block,
  type Form,
  type Lamp,
  type LandmarkAsked,
  type Paint,
  Parts,
  type Placed,
  type Post,
  R,
  type Wash,
  type Weight,
  landmark,
  vertexOf,
} from "@gaia/forms";
import { type Vec3, distance, mix, streamOf, totalOf } from "@gaia/numbers";
import { Box3, Triangle, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";

const FORMS = [
  "tower",
  "mill",
  "keep",
  "arcade",
  "hall",
  "bridge",
  "tree",
] as const satisfies readonly LandmarkAsked["form"][];

/** A landmark takes a second, and many times that on a busy machine. */
const SLOW = 120_000;

type Asked = Omit<LandmarkAsked, "rand">;
const TOWER = {
  form: "tower",
  stone: "honey",
  roof: "slate",
  build: "slender",
  weight: 1,
  age: 0,
} as const satisfies Asked;

const built = (asked: Asked, seed: string, parts = new Parts()): Form =>
  landmark({ ...asked, rand: streamOf(seed) }, parts);

/** Everything a landmark is painted with. */
const numbersOf = ({ paints }: Form): unknown =>
  paints.map(({ bags, built: planks, wood, washes, placed }) => [
    BAGS.map((name) => bags[name].numbers),
    planks.positions,
    wood.positions,
    washes,
    placed,
  ]);

const marksOf = ({ paints }: Form): number =>
  totalOf(paints.map(({ marks }) => marks));

/** How far a place on the ground is from what a walker can't go through. */
function roomBeside(solid: Post | Block, x: number, z: number): number {
  const [dx, dz] = [x - solid.at[0], z - solid.at[2]];
  if ("radius" in solid) return Math.hypot(dx, dz) - solid.radius;
  const [sin, cos] = [Math.sin(solid.turn), Math.cos(solid.turn)];
  const off = [
    Math.abs(dx * cos - dz * sin) - solid.half[0],
    Math.abs(dx * sin + dz * cos) - solid.half[2],
  ];
  return Math.hypot(...off.map((far) => Math.max(0, far)));
}

/** How much room there is where one arrives. */
const roomBefore = ({ front, solids }: Form): number => {
  const [x, , z] = front?.at ?? [0, 0, 0];
  return Math.min(...solids.map((solid) => roomBeside(solid, x, z)));
};

/** The corners of everything a lamp shines through. */
const litIn = ({ built: { rows, positions } }: Paint): Vec3[] =>
  rows.flatMap((row, i) => (row === R.lamp ? [vertexOf(positions, i)] : []));

/** How far out faces lie that look straight out at an end, along x. */
function reachOf(washes: readonly Wash[], end: number): number {
  let most = 0;
  for (const { mesh } of washes) {
    for (const i of mesh.index) {
      const isOut = vertexOf(mesh.normals, i)[0] === end;
      if (isOut) most = Math.max(most, end * vertexOf(mesh.positions, i)[0]);
    }
  }
  return most;
}

/** The planks and beams of bare wood, by their corners. */
function timbersOf({ paints }: Form): Vec3[][] {
  const each = 36;
  return paints.flatMap(({ built: { rows, positions } }) => {
    const found: Vec3[][] = [];
    for (let i = 0; i < rows.length; i++) {
      if (rows[i] !== R.timber) continue;
      found.push(
        Array.from({ length: each }, (_, k) => vertexOf(positions, i + k)),
      );
      i += each - 1;
    }
    return found;
  });
}

/** How far a beam is from the nearest wall. */
function gapToWalls(beam: readonly Vec3[], { paints }: Form): number {
  const [first] = beam as [Vec3];
  const last = beam.toSorted(
    (a, b) => distance(b, first) - distance(a, first),
  )[0] as Vec3;
  const line = Array.from(
    { length: 25 },
    (_, k) => new Vector3(...mix(first, last, k / 24)),
  );
  const box = new Box3().setFromPoints(line).expandByScalar(0.5);
  const near = new Vector3();
  let least = 0.5;
  for (const { mesh } of paints.flatMap(({ washes }) => washes)) {
    for (let i = 0; i < mesh.index.length; i += 3) {
      const [a, b, c] = mesh.index
        .slice(i, i + 3)
        .map((v) => new Vector3(...vertexOf(mesh.positions, v))) as [
        Vector3,
        Vector3,
        Vector3,
      ];
      const face = new Triangle(a, b, c);
      if (face.getArea() === 0 || !box.intersectsTriangle(face)) continue;
      for (const p of line) {
        face.closestPointToPoint(p, near);
        least = Math.min(least, near.distanceTo(p));
      }
    }
  }
  return least;
}

describe("landmarks", () => {
  let whole: Form;
  beforeAll(() => {
    whole = built(TOWER, "a landmark");
  }, SLOW);

  it(
    "are the same whenever they are built, whoever used the parts before",
    () => {
      const parts = new Parts();
      built({ ...TOWER, form: "mill" }, "another", parts);
      const again = numbersOf(built(TOWER, "a landmark", parts));
      expect(again).toEqual(numbersOf(whole));
      expect(again).not.toEqual(numbersOf(built(TOWER, "a second landmark")));
    },
    SLOW,
  );

  it.each(FORMS)(
    "make a %s larger the more it weighs, within its marks and with room to arrive",
    (form) => {
      const parts = new Parts();
      const [least, more] = ([0, 2] as const satisfies Weight[]).map((weight) =>
        built({ ...TOWER, form, weight }, "a landmark", parts),
      ) as [Form, Form];
      expect(more.height + more.radius).toBeGreaterThan(
        least.height + least.radius,
      );
      for (const one of [least, more]) {
        expect(one.solids).not.toEqual([]);
        expect(roomBefore(one)).toBeGreaterThan(0.4);
      }
      expect(marksOf(least)).toBeLessThanOrEqual(60_000);
      expect(marksOf(more)).toBeLessThanOrEqual(130_000);
    },
    SLOW,
  );

  it(
    "have a lit door at the head of their steps, even where their stair wants a window beside it",
    () => {
      const asked = { ...TOWER, weight: 3, age: 1 } as const;
      const { front, lamps = [] } = built(asked, "tower|3|12");
      const [x, , z] = front?.at ?? [0, 0, 0];
      const isAtDoor = ({ at }: Lamp): boolean =>
        Math.abs(at[0] - x) < 1 && at[2] > 0 && at[2] < z;
      expect(lamps.filter(isAtDoor)).toHaveLength(1);
    },
    SLOW,
  );

  it(
    "lay the grain of wood beside the lit pane of a door, and never over it",
    () => {
      const { paints } = built({ ...TOWER, weight: 2 }, "a landmark");
      const panes = paints.flatMap(litIn);
      const grain = paints
        .flatMap(({ placed }) => placed)
        .filter(({ id }) => id.startsWith("landmark grain"));
      expect(panes).not.toEqual([]);
      expect(grain).not.toEqual([]);
      const isOnPane = ({ p }: Placed): boolean =>
        panes.some((corner) => distance(corner, p) < 0.1);
      expect(grain.filter(isOnPane)).toEqual([]);
    },
    SLOW,
  );

  it("give every fern at the foot of their walls its fronds", () => {
    const placed = whole.paints.flatMap((paint) => paint.placed);
    const hearts = placed.filter(({ id }) => id.startsWith("fern-heart"));
    const fronds = placed.filter(({ id }) => id.startsWith("frond"));
    expect(hearts).not.toEqual([]);
    for (const { p } of hearts) {
      const own = fronds.filter((frond) => distance(frond.p, p) < 0.1);
      expect(own.length).toBeGreaterThan(3);
    }
  });

  it(
    "lay an aqueduct in stones at both its ends",
    () => {
      const asked = { ...TOWER, form: "arcade", weight: 2 } as const;
      const washes = built(asked, "a landmark").paints.flatMap(
        (paint) => paint.washes,
      );
      // Dressed stones throw no shadow of their own.
      const stones = washes.filter(({ cast }) => cast === false);
      const wall = washes.filter(({ cast }) => cast !== false);
      for (const end of [-1, 1]) {
        expect(reachOf(wall, end)).toBeGreaterThan(1);
        expect(reachOf(stones, end)).toBeGreaterThan(reachOf(wall, end) - 0.01);
      }
    },
    SLOW,
  );

  it(
    "leave no beam of a ruin in the air",
    () => {
      const ruin = built(
        {
          ...TOWER,
          stone: "rose",
          roof: "thatch",
          build: "stout",
          weight: 3,
          age: 4,
        },
        "landmark|major|ruined|form=tower|stone=rose|roof=thatch|build=stout|286199285",
      );
      const beams = timbersOf(ruin);
      expect(beams).not.toEqual([]);
      const gaps = beams.map((beam) => gapToWalls(beam, ruin));
      expect(Math.max(...gaps)).toBeLessThan(0.1);
    },
    SLOW,
  );

  it(
    "let the fallen sails of a mill stand on the ground",
    () => {
      const asked = {
        ...TOWER,
        form: "mill",
        roof: "tile",
        build: "stout",
      } as const;
      const mill = built({ ...asked, weight: 0, age: 4 }, "mill|4|0|1");
      const heights = timbersOf(mill)
        .flat()
        .map(([, y]) => y);
      expect(Math.min(...heights)).toBeLessThan(0);
    },
    SLOW,
  );

  it(
    "stand lower and dark once they are ruins",
    () => {
      const ruin = built({ ...TOWER, age: 4 }, "a landmark");
      expect(whole.lamps).not.toEqual([]);
      expect(ruin.lamps).toEqual([]);
      expect(ruin.height).toBeLessThan(whole.height);
    },
    SLOW,
  );
});
