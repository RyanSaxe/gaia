import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Destination, Gesture, Hand, Pointed } from "../piece.ts";
import type { Place } from "../owner.ts";
import type { Eye } from "./eye.ts";
import { type MapEasel, type MapOrder, MapPage } from "./page.ts";
import { type MapPlace, placesIn } from "./places.ts";
import { lived } from "./small.ts";

const FORM = 1.6;
const eye: Eye = { x: 0, y: 160, z: 220, yaw: 0, pitch: -0.62, lens: 0.7 };
const flat = (): number => 0;
const placed = [
  ["file:a.ts", "home", -40, 0, "file"],
  ["file:b.ts", "home", 50, 20, "file"],
  ["file:c.ts", "tree", 30, 60, "file"],
  ["file:d.md", "flowers", -30, 60, "file"],
  ["dir:src", "landmark", 5, -40, "directory"],
  ["tree", "tree", 0, 60, "definition"],
].map(([id, kind, x, z, of]) => ({
  kind,
  x,
  z,
  scale: 1,
  region: 0,
  entity: { id, of },
})) as unknown as MapOrder["placed"];
const places = placesIn(placed, flat, eye, FORM);
const placeOf = (id: string): MapPlace =>
  places.find((place) => place.id === id) as MapPlace;

/** A canvas that is painted on and never looked at. */
class Paper {
  readonly width: number;
  readonly height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  getContext(): unknown {
    const nothing = { addColorStop: (): void => {} };
    return new Proxy(
      { canvas: this },
      {
        get: (own, key) =>
          key in own ? own[key as "canvas"] : (): unknown => nothing,
        set: () => true,
      },
    );
  }
}
beforeAll(() => {
  vi.stubGlobal("OffscreenCanvas", Paper);
  vi.stubGlobal("HTMLElement", Paper);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

/** A map that hangs there, what is written on it, how brightly it glows and where one was sent. */
class Hanging {
  readonly page: MapPage;
  readonly named: string[] = [];
  readonly went: Destination[] = [];
  /** How far down the last name stands. */
  line: number | undefined;
  strongest = 0;
  /** How often its light has changed since it was opened. */
  glowed = -1;
  /** How many times the vermilion footpath overlay was painted (non-undefined). */
  trails = 0;

  constructor(
    lights: readonly { id: string; strength: number }[] = [],
    written = { x: 0.5, y: 0.2 },
  ) {
    const easel: Partial<MapEasel> = {
      size: (): ReturnType<MapEasel["size"]> => ({ width: 1600, height: 1000 }),
      hang: () => {},
      figure: () => {},
      trail: (picture) => {
        if (picture !== undefined) this.trails++;
      },
      glow: (_, strongest) => {
        this.strongest = strongest;
        this.glowed++;
      },
      note: (name, _, y) => void (this.line = name && y),
    };
    this.page = new MapPage({
      map: {
        painting: new Paper(160, 100) as unknown as OffscreenCanvas,
        form: FORM,
        eye,
        names: [
          {
            id: "dir:src",
            text: "src",
            x: written.x,
            y: written.y,
            size: 0.03,
            seed: 3,
            ground: 0.4,
          },
        ],
      },
      placed,
      height: flat,
      easel: easel as MapEasel,
      nameOf: (id): string => {
        this.named.push(id);
        return id.replace(/.*:/, "");
      },
      here: (): Place => ({ x: 0, y: 2, z: 0, yaw: 0, pitch: 0 }),
    });
    const hand = { go: (to: Destination): void => void this.went.push(to) };
    this.page.open({ lights }, hand as unknown as Hand);
  }

  send(
    gesture: Gesture,
    { x, y }: { x: number; y: number },
    pointerType = "mouse",
  ): boolean {
    const isOnPicture = x >= 0 && x <= 1 && y >= 0 && y <= 1;
    const event = { pointerType, target: null } as unknown as PointerEvent;
    return this.page.pointer(gesture, {
      u: x,
      v: y,
      isOnPicture,
      event,
    } satisfies Pointed);
  }
}

describe("the map on the easel", () => {
  it("says the name of a house one points at, once, and takes it away", () => {
    const map = new Hanging();
    map.send("move", placeOf("file:a.ts"));
    map.send("move", placeOf("file:a.ts"));
    expect(map.named).toEqual(["file:a.ts"]);
    expect(map.line).toBeLessThan(placeOf("file:a.ts").top);
    map.send("move", { x: 0.5, y: 0.98 });
    expect(map.line).toBeUndefined();
  });

  it("doesn't repeat a name that stands in the painting", () => {
    const map = new Hanging();
    map.send("move", placeOf("dir:src"));
    expect(map.named).toEqual([]);
  });

  it("goes to a village from its name", () => {
    const map = new Hanging();
    map.send("click", { x: 0.51, y: 0.19 });
    expect(map.went).toEqual([{ id: "dir:src" }]);
  });

  it("lets everything one points at glow, and the rest stays as bright as it was", () => {
    const lit = ["file:a.ts", "file:c.ts", "dir:src"].map((id) => {
      const map = new Hanging();
      map.send("move", placeOf(id));
      map.page.frame(20);
      return [map.glowed, map.strongest];
    });
    expect(lit).toEqual([
      [1, 0],
      [1, 0],
      [1, 0],
    ]);
  });

  it("goes to the house or the ground that one clicks", () => {
    const map = new Hanging();
    map.send("click", placeOf("file:b.ts"));
    map.send("click", { x: 0.5, y: 0.98 });
    const [house, ground] = map.went;
    expect(house).toEqual({ id: "file:b.ts" });
    expect(ground).toEqual({ x: expect.closeTo(0, 6), z: expect.any(Number) });
  });

  it("goes to a file that grew into a plant, even a little beside it", () => {
    const map = new Hanging();
    const { x, y } = placeOf("file:d.md");
    map.send("click", placeOf("file:c.ts"));
    map.send("click", { x: x + 0.007, y });
    expect(map.went).toEqual([{ id: "file:c.ts" }, { id: "file:d.md" }]);
  });

  it("takes a name for the village and not for the plant under it, unless that glows", () => {
    const plant = placeOf("file:d.md");
    const [dark, lit] = [[], [{ id: "file:d.md", strength: 1 }]].map(
      (lights) => new Hanging(lights, plant),
    ) as [Hanging, Hanging];
    dark.send("click", plant);
    lit.send("click", plant);
    expect(dark.went).toEqual([{ id: "dir:src" }]);
    expect(lit.went).toEqual([{ id: "file:d.md" }]);
  });

  it("goes nowhere for the sky, a tree's crown or beside the picture", () => {
    const map = new Hanging();
    expect(map.send("click", { x: -0.2, y: 0.5 })).toBe(false);
    expect(map.went).toEqual([]);
    map.send("click", placeOf("tree"));
    expect(map.went[0]).not.toHaveProperty("id");
  });

  it("travels directly on a finger tap, painting the vermilion footpath + X without lighting up a glow", () => {
    const map = new Hanging();
    const glowBefore = map.glowed;
    map.send("click", placeOf("file:a.ts"), "touch");
    expect(map.went).toEqual([{ id: "file:a.ts" }]);
    expect(map.trails).toBe(1);
    expect(map.glowed).toBe(glowBefore);
    map.page.frame(120);
    map.page.frame(200);
    expect(map.trails).toBeGreaterThanOrEqual(3);
  });

  it("lets a light come up softly and then rest", () => {
    const map = new Hanging([{ id: "file:a.ts", strength: 0.6 }]);
    map.page.frame(20);
    expect(map.strongest).toBeGreaterThan(0);
    expect(map.strongest).toBeLessThan(0.3);
    for (let i = 0; i < 50; i++) map.page.frame(20);
    expect(map.strongest).toBe(0.6);
  });

  it("gives the lights it was opened with, to open it again as it was", () => {
    const lights = [{ id: "file:a.ts", strength: 1 }];
    expect(new Hanging(lights).page.view).toEqual({ lights });
  });
});

describe("the small map beside a board", () => {
  it("shows the part in which the houses are, and no more than the painting", () => {
    const { x, y, size } = lived(places);
    expect(size).toBeLessThan(1);
    for (const place of places.filter(({ isBuilt }) => isBuilt)) {
      expect(place.x).toBeGreaterThan(x);
      expect(place.x).toBeLessThan(x + size);
      expect(place.y).toBeGreaterThan(y);
      expect(place.y).toBeLessThan(y + size);
    }
    const corners = [0.01, 0.99].map((at) => ({
      ...placeOf("file:a.ts"),
      x: at,
      y: at,
    }));
    expect(lived(corners)).toEqual({ x: 0, y: 0, size: 1 });
  });

  it("shows all of a painting without houses", () => {
    expect(lived([placeOf("tree")])).toEqual({ x: 0, y: 0, size: 1 });
  });
});
