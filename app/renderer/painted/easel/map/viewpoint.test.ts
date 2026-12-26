import { describe, expect, it } from "vitest";
import { type Eye, groundUnder, projection } from "./eye.ts";
import { type Viewed, viewpoint } from "./viewpoint.ts";

const SIZES = {
  home: { tall: 11, wide: 9 },
  landmark: { tall: 27, wide: 12 },
} as const;
const flat = (): number => 1;

const thing = (
  kind: keyof typeof SIZES,
  x: number,
  z: number,
): Viewed["placed"][number] => ({
  kind,
  x,
  z,
  scale: 1,
  entity: { quality: 0.78 } as Viewed["placed"][number]["entity"],
});

const WORLDS: Readonly<Record<string, Viewed>> = {
  "one tower": { size: 84, placed: [thing("landmark", 4, -3)] },
  "a tower and two houses": {
    size: 100,
    placed: [
      thing("landmark", -11, 2),
      thing("home", 19, 29),
      thing("home", -7, -34),
    ],
  },
  "a tower among twenty houses": {
    size: 400,
    placed: [
      thing("landmark", 0, 0),
      ...Array.from({ length: 20 }, (_, i) =>
        thing("home", 150 * Math.cos(i * 2.4), 150 * Math.sin(i * 2.4)),
      ),
    ],
  },
};

describe("where the map is painted from", () => {
  describe.each(Object.entries(WORLDS))("%s", (_, world) => {
    it.each([1.78, 0.957])("has every house whole in a form of %d", (form) => {
      const eye = viewpoint(world, flat, form) as Eye;
      const see = projection(eye, form);
      for (const { kind, x, z } of world.placed) {
        const { tall, wide } = SIZES[kind as keyof typeof SIZES];
        for (const up of [0, tall]) {
          const { u, v, deep, meter } = see(x, 1 + up, z);
          const aside = (wide * meter) / form;
          expect(deep).toBeGreaterThan(0);
          expect(u - aside).toBeGreaterThanOrEqual(0);
          expect(u + aside).toBeLessThanOrEqual(1);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    });
  });

  describe("after a commit", () => {
    const town = WORLDS["a tower among twenty houses"] as Viewed;
    const best = viewpoint(town, flat, 1.78) as Eye;
    /** A ridge before the houses hides them from where the map was painted. */
    const ridge = (x: number, z: number): number => {
      const [toX, toZ] = [Math.sin(best.yaw), Math.cos(best.yaw)];
      const before = x * toX + z * toZ;
      return before > 165 && before < 215 ? 190 : 1;
    };

    it("keeps the side from which somebody knows the land", () => {
      const known = { yaw: best.yaw + 0.26, pitch: best.pitch };
      const more = {
        ...town,
        placed: [...town.placed, thing("home", 170, 60)],
      };
      const { yaw, pitch } = viewpoint(more, flat, 1.78, known) as Eye;
      expect({ yaw, pitch }).toEqual(known);
    });

    it("changes the side once when the land hides behind a ridge, and doesn't come back when that is gone", () => {
      const other = viewpoint(town, ridge, 1.78, best) as Eye;
      expect(other.yaw).not.toBe(best.yaw);
      const after = viewpoint(town, flat, 1.78, other) as Eye;
      expect(after.yaw).toBe(other.yaw);
    });
  });

  it("is nowhere for a world without buildings", () => {
    expect(viewpoint({ size: 100, placed: [] }, flat, 1.6)).toBeUndefined();
  });
});

const hills = (x: number, z: number): number =>
  6 * Math.sin(x / 40) * Math.cos(z / 55) + 7;

describe("the ground under a spot of the picture", () => {
  const eye: Eye = { x: 20, y: 90, z: 140, yaw: 0.4, pitch: -0.5, lens: 0.7 };
  it("is the place that is seen there", () => {
    const see = projection(eye, 1.6);
    for (const u of [0.1, 0.5, 0.9]) {
      const spot = groundUnder(eye, 1.6, [u, 0.6], hills);
      if (spot === undefined) throw new Error("No ground is there.");
      const seen = see(spot.x, hills(spot.x, spot.z), spot.z);
      expect(seen.u).toBeCloseTo(u, 2);
      expect(seen.v).toBeCloseTo(0.6, 2);
    }
  });

  it("is the water's face over a deep place, and nothing in the sky", () => {
    const sea = groundUnder(eye, 1.6, [0.5, 0.6], () => -20);
    const land = groundUnder(eye, 1.6, [0.5, 0.6], () => 0);
    expect(sea).toEqual(land);
    const up = { ...eye, pitch: 0.6 };
    expect(groundUnder(up, 1.6, [0.5, 0.2], hills)).toBeUndefined();
  });
});
