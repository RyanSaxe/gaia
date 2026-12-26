import type { Plan } from "@gaia/plan";
import { describe, expect, it } from "vitest";
import { widthOf } from "../letterer.ts";
import { type Eye, projection } from "./eye.ts";
import { type WrittenName, placeNames } from "./names.ts";
import type { Pixels } from "./pixels.ts";

const [WIDTH, HEIGHT] = [1200, 675];
const eye: Eye = { x: 0, y: 170, z: 250, yaw: 0, pitch: -0.6, lens: 0.7 };
const see = projection(eye, WIDTH / HEIGHT);
const flat = (): number => 0;

type World = Pick<Plan, "placed" | "regions">;
/** Villages by their folders, each with a landmark at a place. */
function worldOf(
  villages: Readonly<Record<string, readonly [number, number]>>,
): World {
  const all = Object.entries(villages);
  return {
    placed: all.map(([path, [x, z]]) => ({
      kind: "landmark",
      x,
      z,
      scale: 1,
      entity: { id: `dir:${path}` },
    })),
    regions: all.map(([path], i) => ({
      lead: `dir:${path}`,
      name: path,
      importance: 1 - i / 100,
    })),
  } as unknown as World;
}
/** A green meadow, with a white field where one is wanted. */
function meadow(isPale: (u: number, v: number) => boolean): Pixels {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    const [u, v] = [(i % WIDTH) / WIDTH, Math.floor(i / WIDTH) / HEIGHT];
    data.set(isPale(u, v) ? [230, 235, 210, 255] : [80, 120, 70, 255], i * 4);
  }
  return { width: WIDTH, height: HEIGHT, data };
}
/** The room that something takes in the picture, from 0 to 1. */
interface Room {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
const roomOf = ({ text, x, y, size, seed }: WrittenName): Room => {
  const half = widthOf(text, size * HEIGHT, seed) / 2 / WIDTH;
  const [top, bottom] = [y - 1.4 * size, y + 0.4 * size];
  return { left: x - half, top, right: x + half, bottom };
};
const isApart = (a: Room, b: Room): boolean =>
  a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top;

describe("the names on the map", () => {
  const world = worldOf({ engine: [-70, 0], app: [60, 30], tools: [10, -60] });
  const names = placeNames(
    world,
    flat,
    eye,
    meadow(() => false),
  );

  it("stand once for every village, the most important first", () => {
    expect(names.map(({ text }) => text)).toEqual(["engine", "app", "tools"]);
  });

  it("stand nearer to their own landmark than to any other", () => {
    for (const { id, x, y } of names) {
      const far = world.placed.map((p) => {
        const at = see(p.x, 0, p.z);
        return {
          id: p.entity.id,
          off: Math.hypot(((at.u - x) * WIDTH) / HEIGHT, at.v - y),
        };
      });
      const [nearest] = far.toSorted((a, b) => a.off - b.off);
      expect(nearest?.id).toBe(id);
    }
  });

  it("cover no landmark and no other name, even where villages stand close", () => {
    const close = worldOf(
      Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [
          `village${i}`,
          [((i % 4) - 1.5) * 45, (Math.floor(i / 4) - 1) * 50] as const,
        ]),
      ),
    );
    const boxes = placeNames(
      close,
      flat,
      eye,
      meadow(() => false),
    ).map(roomOf);
    expect(boxes).toHaveLength(12);
    boxes.forEach((box, i) => {
      for (const other of boxes.slice(i + 1)) {
        expect(isApart(box, other)).toBe(true);
      }
      for (const { x, z } of close.placed) {
        const [foot, head] = [see(x, 0, z), see(x, 20, z)];
        const wall = {
          left: foot.u - 0.002,
          top: head.v,
          right: foot.u + 0.002,
          bottom: foot.v,
        };
        expect(isApart(box, wall)).toBe(true);
      }
    });
  });

  it("go where the ground is dark enough to read them", () => {
    const alone = worldOf({ engine: [0, 0] });
    const { u } = see(0, 0, 0);
    const placed = (isPale: (at: number) => boolean): WrittenName =>
      placeNames(alone, flat, eye, meadow(isPale))[0] as WrittenName;
    expect(placed((at) => at < u).x).toBeGreaterThan(u);
    expect(placed((at) => at > u).x).toBeLessThan(u);
  });
});
