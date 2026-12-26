import type { Plan } from "@gaia/plan";
import { describe, expect, it } from "vitest";
import { widthOf } from "../letterer.ts";
import { type Eye, groundUnder, projection } from "./eye.ts";
import { type WrittenName, placeNames } from "./names.ts";
import type { Pixels } from "./pixels.ts";

const [WIDTH, HEIGHT] = [1200, 675];
const eye: Eye = { x: 0, y: 170, z: 250, yaw: 0, pitch: -0.6, lens: 0.7 };
const see = projection(eye, WIDTH / HEIGHT);
const flat = (): number => 0;

type World = Pick<Plan, "ground" | "placed" | "regions">;
type At = readonly [number, number];
/** A round pond. */
const pondAt = (at: At, radius: number): Plan["ground"]["waters"][number] => ({
  region: 0,
  level: 0,
  depth: 2,
  at,
  radius,
  shore: Array.from({ length: 24 }, (_, i) => {
    const angle = (i * Math.PI) / 12;
    return [
      at[0] + radius * Math.cos(angle),
      at[1] + radius * Math.sin(angle),
    ] as const;
  }),
});
/** Villages by their folders, each with a landmark at a place. */
function worldOf(
  villages: Readonly<Record<string, At>>,
  waters: Plan["ground"]["waters"] = [],
): World {
  const all = Object.entries(villages);
  return {
    ground: { waters },
    placed: all.map(([path, [x, z]], region) => ({
      kind: "landmark",
      region,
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

/** Where the name of the village "engine" stands on a green map. */
const engineIn = (of: World): WrittenName =>
  placeNames(
    of,
    flat,
    eye,
    meadow(() => false),
  ).find(({ text }) => text === "engine") as WrittenName;
/** How far a name is from the walls of a landmark, as a share of the picture's height. */
const gapOf = (name: WrittenName, [x, z]: At): number => {
  const { u, v, meter } = see(x, 0, z);
  const { left, right } = roomOf(name);
  const aside = Math.max(left - u, u - right, 0) * (WIDTH / HEIGHT);
  return Math.hypot(aside, name.y - name.size / 2 - (v - 9 * meter));
};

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

  it("leave no village out, however close they stand", () => {
    const crowd = worldOf(
      Object.fromEntries(
        Array.from({ length: 24 }, (_, i) => [
          `packages/village${i}`,
          [((i % 6) - 2.5) * 16, (Math.floor(i / 6) - 1.5) * 16] as const,
        ]),
      ),
    );
    const all = placeNames(
      crowd,
      flat,
      eye,
      meadow(() => false),
    );
    expect(all).toHaveLength(24);
  });

  it("become smaller before they go to the landmark of another village", () => {
    const rows = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [
        `packages/village${i}`,
        [((i % 5) - 2) * 45, (Math.floor(i / 5) - 1) * 50] as const,
      ]),
    );
    const all = placeNames(
      worldOf(rows),
      flat,
      eye,
      meadow(() => false),
    );
    for (const name of all) {
      const gaps = Object.entries(rows).map(([path, at]) => ({
        id: `dir:${path}`,
        gap: gapOf(name, at),
      }));
      const [nearest] = gaps.toSorted((one, other) => one.gap - other.gap);
      expect(nearest?.id).toBe(name.id);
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

  it("leave a pond of any color, but not the side of their village", () => {
    const villages = {
      engine: [0, 0],
      app: [55, 10],
      tools: [-55, 10],
    } as const;
    const dry = engineIn(worldOf(villages));
    const under = groundUnder(eye, WIDTH / HEIGHT, [dry.x, dry.y], flat);
    const { x, z } = under as { readonly x: number; readonly z: number };
    const wet = engineIn(worldOf(villages, [pondAt([x, z], 9)]));
    expect([wet.x, wet.y]).not.toEqual([dry.x, dry.y]);
    const [own, app, tools] = Object.values(villages).map(([a, c]) =>
      gapOf(wet, [a, c]),
    ) as [number, number, number];
    expect(own).toBeLessThanOrEqual(gapOf(dry, [0, 0]) + 0.01);
    expect(own).toBeLessThan(Math.min(app, tools));
  });

  it("stay on a lake that is all round their landmark", () => {
    const villages = { engine: [0, 0] } as const;
    const lake = pondAt([0, 0], 120);
    expect(engineIn(worldOf(villages, [lake]))).toEqual(
      engineIn(worldOf(villages)),
    );
  });
});
