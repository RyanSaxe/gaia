import { describe, expect, it } from "vitest";
import type { Place } from "../owner.ts";
import type { Destination } from "../piece.ts";
import type { Country, Thing } from "./land.ts";
import { type Sight, findPlace } from "./standpoint.ts";

const LENS = 0.593;
const SIZES: Readonly<Record<string, { radius: number; height: number }>> = {
  tree: { radius: 5, height: 14 },
  rock: { radius: 2, height: 1.6 },
  home: { radius: 12, height: 14 },
};
const sizeOf = ({ kind }: Thing): { radius: number; height: number } =>
  SIZES[kind] as { radius: number; height: number };

const thing = (id: string, kind: string, x: number, z: number): Thing => ({
  entity: { id },
  kind,
  x,
  z,
  scale: 1,
  turn: 0,
});
const countryWith = (
  placed: readonly Thing[],
  more: Partial<Country> = {},
): Country => ({
  size: 1000,
  placed,
  ways: [],
  signs: [],
  ground: { waters: [], streams: [] },
  isGarden: () => false,
  height: () => 0,
  ...more,
});

/** Meets a thing as an upright post, as wide as it is said to be, and thinks all of it free unless told otherwise. */
function sightOf(
  { height }: Country,
  { form = 1.78, freeShare = (): number => 1 }: Partial<Sight> = {},
): Sight {
  return {
    lens: LENS,
    form,
    sizeOf,
    freeShare,
    meets: (eye, [u, v], things, reach): Thing | undefined => {
      const across = (2 * u - 1) * Math.tan(LENS / 2) * form;
      const angle = eye.yaw - Math.atan(across);
      const slope = eye.pitch + Math.atan((1 - 2 * v) * Math.tan(LENS / 2));
      const met = things.flatMap((post) => {
        const [dx, dz] = [post.x - eye.x, post.z - eye.z];
        const ahead = -dx * Math.sin(angle) - dz * Math.cos(angle);
        const side = dx * Math.cos(angle) - dz * Math.sin(angle);
        const { radius, height: tall } = sizeOf(post);
        const up = eye.y + Math.tan(slope) * ahead - height(post.x, post.z);
        const isMet =
          ahead > 0 &&
          ahead < reach &&
          Math.abs(side) < radius / 2 &&
          up > 0 &&
          up < tall;
        return isMet ? [{ post, ahead }] : [];
      });
      return met.toSorted((a, b) => a.ahead - b.ahead)[0]?.post;
    },
  };
}
function standFor(
  country: Country,
  to: Destination,
  more?: Partial<Sight>,
): Place | undefined {
  const search = findPlace(country, to, sightOf(country, more));
  let step = search.next();
  while (step.done !== true) step = search.next();
  return step.value;
}
const middleOf = (country: Country, place: Place | undefined): unknown =>
  place &&
  sightOf(country).meets(
    { ...place, lens: LENS },
    [0.5, 0.5],
    country.placed,
    400,
  )?.entity.id;
const farFrom = (place: Place | undefined, x: number, z: number): number =>
  place ? Math.hypot(place.x - x, place.z - z) : NaN;

const lake = (radius: number): Country["ground"] => ({
  waters: [
    {
      at: [0, 0],
      radius,
      shore: Array.from({ length: 24 }, (_, i) => [
        radius * Math.cos((i * Math.PI) / 12),
        radius * Math.sin((i * Math.PI) / 12),
      ]),
    } as unknown as Country["ground"]["waters"][number],
  ],
  streams: [],
});

describe("the place where one stands before a thing", () => {
  const thicket = [
    thing("main", "tree", 0, 0),
    ...Array.from({ length: 26 }, (_, i) => {
      const off = 9 + i * 1.7;
      const angle = i * 2.4;
      return thing(
        `t${i}`,
        "tree",
        Math.sin(angle) * off,
        Math.cos(angle) * off,
      );
    }),
  ];

  it.each([0, 0.22])(
    "shows the tree itself in a thicket, slope %d",
    (slope) => {
      const country = countryWith(thicket, { height: (x) => x * slope });
      const place = standFor(country, { id: "main" });
      expect(middleOf(country, place)).toBe("main");
      // All of the tree has to fit, not only its trunk.
      expect(farFrom(place, 0, 0)).toBeGreaterThan(12);
    },
  );

  it("looks down at a small thing, and not at the tree behind it", () => {
    const country = countryWith([
      thing("stone", "rock", 0, 0),
      ...[-9, 0, 9].map((x) => thing(`t${x}`, "tree", x, -9)),
    ]);
    const place = standFor(country, { id: "stone" });
    expect(middleOf(country, place)).toBe("stone");
  });

  it("lies before the door of a house that stands free", () => {
    const country = countryWith([thing("house", "home", 0, 0)]);
    const place = standFor(country, { id: "house" });
    expect(place?.z).toBeGreaterThan(20);
    expect(Math.abs(place?.x ?? NaN)).toBeLessThan(5);
  });

  it("stays before the door while most of the house is free there, and is where most is free otherwise", () => {
    const country = countryWith([thing("house", "home", 0, 0)]);
    const placeWith = (south: number): Place | undefined => {
      const freeShare: Sight["freeShare"] = ({ x, z }) => {
        if (z > 0) return south;
        return x > 0 ? 0.9 : 0.5;
      };
      return standFor(country, { id: "house" }, { freeShare });
    };
    const usual = standFor(country, { id: "house" });
    expect(placeWith(0.8)).toEqual(usual);
    const freer = placeWith(0.4);
    expect(freer?.z).toBeLessThanOrEqual(0);
    expect(freer?.x).toBeGreaterThan(0);
    expect(farFrom(freer, 0, 0)).toBeCloseTo(farFrom(usual, 0, 0), -1);
  });

  it("lies farther off on a narrow screen, where less fits across", () => {
    const country = countryWith([thing("house", "home", 0, 0)]);
    const [wide, narrow] = [1.78, 0.6].map((form) =>
      farFrom(standFor(country, { id: "house" }, { form }), 0, 0),
    );
    expect(narrow).toBeGreaterThan(wide as number);
  });

  it("keeps out of gardens and water", () => {
    const garden = countryWith([thing("house", "home", 0, 0)], {
      isGarden: (_, z) => z > 0,
    });
    expect(standFor(garden, { id: "house" })?.z).toBeLessThanOrEqual(0);
    const isle = countryWith([thing("house", "home", 0, 0)], {
      ground: lake(45),
    });
    expect(farFrom(standFor(isle, { id: "house" }), 0, 0)).toBeGreaterThan(44);
  });

  it("is nowhere if all land round it is closed", () => {
    const country = countryWith([thing("house", "home", 0, 0)], {
      isGarden: () => true,
    });
    expect(standFor(country, { id: "house" })).toBeUndefined();
  });

  it("is nowhere if nothing has that name", () => {
    expect(standFor(countryWith([]), { id: "gone" })).toBeUndefined();
  });
});

describe("the place at a spot of the land", () => {
  it("is close by on open land", () => {
    const place = standFor(countryWith([]), { x: 60, z: -40 });
    expect(farFrom(place, 60, -40)).toBeLessThan(10);
  });

  it("is the shore for a spot in the middle of a lake", () => {
    const place = standFor(countryWith([], { ground: lake(80) }), {
      x: 0,
      z: 0,
    });
    expect(farFrom(place, 0, 0)).toBeGreaterThan(79);
    expect(farFrom(place, 0, 0)).toBeLessThan(140);
  });

  it("is the edge of the world for a hill beyond it", () => {
    const place = standFor(countryWith([]), { x: 3000, z: 0 });
    expect(farFrom(place, 430, 0)).toBeLessThan(15);
  });
});
