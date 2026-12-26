import type { Vec3 } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import { type Glade, Light, type LitLand, crossroadsIn } from "@gaia/draw";
import { PaperChip } from "./chip.ts";

const N = 64;
const SPAN = 480;
/** For each point of a plan of the land the place it stands for, row by row. */
const points = Array.from({ length: N * N }, (_, k) => {
  const at = (i: number): number => ((i + 0.5) / N - 0.5) * SPAN;
  return [at(k % N), at(Math.floor(k / N))] as const;
});
const HOMES: readonly Glade[] = Array.from({ length: 12 }, (_, i) => [
  Math.sin(i * 2.4) * 14 * i,
  Math.cos(i * 2.4) * 14 * i,
  12,
  12,
]);

/** The first country in the west and the second in the east, with a third in the far south. Its north has failed. */
const LAND: LitLand = {
  size: 400,
  glades: HOMES,
  lamps: HOMES.map(([x, z]) => [x, 2, z, 6]),
  dry: {
    n: N,
    span: SPAN,
    data: Uint8Array.from(points, ([, z]) => (z < -100 ? 255 : 0)),
  },
  countries: {
    n: N,
    span: SPAN,
    shares: Uint8Array.from(
      points.flatMap(([x, z]) => {
        if (z > 150) return [0, 0, 255, 0];
        const east = Math.min(255, Math.max(0, Math.round(128 + x * 8)));
        return [255 - east, east, 0, 0];
      }),
    ),
  },
};

const light = new Light(new PaperChip().gl, LAND);
const seen = (
  eye: Vec3,
  { clock = 13, seconds = 0 } = {},
): ReturnType<Light["at"]>["values"] =>
  light.at({ moment: { clock, seconds }, eye, colors: [0, 1, 0.3], haze: 1 })
    .values;

/** The ramps that whoever asks finds at an hour. */
function rampsAt(own: Light, clock: number, isExact: boolean): Uint8Array {
  const moment = { clock, seconds: 0 };
  const asked = { moment, eye: [0, 2, 0], colors: [0, 1, 0.3] } as const;
  return Uint8Array.from(own.at({ ...asked, haze: 1, isExact }).ramps);
}

/** How much the sun shines on each home for its own sake. */
function homesLit(eye: Vec3): Map<string, number> {
  const { uGlade, uGladeW } = seen(eye);
  const glades = Array.from(uGlade as Float32Array);
  return new Map(
    Array.from(uGladeW as Float32Array, (lit, i) => [
      glades.slice(i * 4, i * 4 + 2).join(),
      lit,
    ]),
  );
}

const crossroads = crossroadsIn(LAND.countries);
const thickness = (z: number): number => seen([0, 2, z]).uAirK as number;
const isCrossroads = (x: number, z: number): boolean =>
  crossroads({ x: [x - 20, x + 20], z: [z - 20, z + 20] });

describe("the light of a picture", () => {
  it("never lets a home flash up or go dark at once while somebody walks", () => {
    let before = homesLit([-150, 2, -150]);
    for (let step = 1; step <= 3000; step++) {
      const now = homesLit([-150 + step * 0.1, 2, -150 + step * 0.1]);
      for (const home of new Set([...before.keys(), ...now.keys()])) {
        const change = (now.get(home) ?? 0) - (before.get(home) ?? 0);
        expect(Math.abs(change)).toBeLessThan(0.05);
      }
      before = now;
    }
  });

  it("is the same again after a picture of another place at another hour", () => {
    const first = seen([10, 2, 20], { clock: 17.2, seconds: 40 });
    seen([-180, 60, 120], { clock: 2, seconds: 7000 });
    expect(seen([10, 2, 20], { clock: 17.2, seconds: 40 })).toEqual(first);
  });

  it("shows the very hour to whoever asks for it, though one close to it was shown", () => {
    const fresh = rampsAt(new Light(new PaperChip().gl, LAND), 6.5, false);
    const shown = (isExact: boolean): Uint8Array[] =>
      Array.from({ length: 12 }, () => {
        rampsAt(light, 6.493, true);
        return rampsAt(light, 6.5, isExact);
      });
    expect(new Set(shown(false).map(String)).size).toBeGreaterThan(1);
    for (const ramps of shown(true)) expect(ramps).toEqual(fresh);
  });

  it("shows lamps from dusk on and none by day", () => {
    const [byDay] = seen([0, 2, 0], { clock: 12 }).uLampPlan as number[];
    const [byNight] = seen([0, 2, 0], { clock: 22 }).uLampPlan as number[];
    expect(byDay).toBe(0);
    expect(byNight).toBeGreaterThan(0);
  });

  it("has thicker air over land that has failed, which comes over the length of a walk", () => {
    expect(thickness(-190)).toBeGreaterThan(1.4 * thickness(0));
    for (let z = -190; z < 0; z++) {
      expect(thickness(z) / thickness(z + 1)).toBeLessThan(1.02);
    }
  });

  it("knows where more than two countries meet", () => {
    expect(isCrossroads(-150, 0)).toBe(false);
    expect(isCrossroads(0, 0)).toBe(false);
    expect(isCrossroads(0, 150)).toBe(true);
  });
});
