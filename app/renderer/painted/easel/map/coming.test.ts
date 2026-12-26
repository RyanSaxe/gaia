import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Seen } from "../../arrive/seen.ts";
import type { Cover, HourLight, Leaving } from "../owner.ts";
import type { Easel } from "../piece.ts";
import { ComingMap } from "./coming.ts";

const land = (light: number): Seen => ({
  width: 40,
  height: 20,
  colors: Float32Array.from({ length: 2400 }, (_, i) =>
    i % 3 === 1 ? light : light * (0.5 + (i % 7) / 14),
  ),
  kinds: new Uint8Array(800),
  distances: new Float32Array(800),
});

/** A painter whose strokes dry, and are away, when the test says so. */
class Painter implements Cover {
  readonly log: string[] = [];
  readonly seen: Promise<Seen>;
  isDry = false;
  isAway = false;
  constructor(seen: Promise<Seen>) {
    this.seen = seen;
  }
  ready = (): void => void this.log.push("ready");
  hurry = (): void => {};
  drop = (): void => void this.log.push("drop");
  leave(): Leaving {
    throw new Error("His canvas stays where it is.");
  }
  melt(): Leaving {
    this.log.push("melt");
    const isAway = (): boolean => this.isAway;
    return {
      get isAway(): boolean {
        return isAway();
      },
      hurry: (): void => {},
      finish: (): void => {},
    };
  }
}

interface Bench {
  readonly map: ComingMap;
  readonly painters: Painter[];
  readonly hung: { readonly width: number; readonly height: number }[];
}
function bench(): Bench {
  const painters: Painter[] = [];
  const hung: Bench["hung"] = [];
  const easel = {
    hang: (picture: OffscreenCanvas): void => void hung.push(picture),
  } as unknown as Easel;
  const map = new ComingMap({
    easel,
    cover: (look): Cover => {
      const all = { left: 0, right: 1, top: 0, bottom: 1 };
      const painter = new Painter(look(all));
      painters.push(painter);
      return painter;
    },
    land: { light: (): HourLight => [1, 1, 1], isCalm: (): boolean => false },
  });
  return { map, painters, hung };
}
const seenSoon = async (light = 0.4): Promise<Seen> => land(light);
const mean = ({ colors }: Seen): number =>
  colors.reduce((sum, c) => sum + c, 0) / colors.length;
const VIEW = { lights: [] };

beforeEach(() => {
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      readonly width: number;
      readonly height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
      }
      getContext(): object {
        return { fillRect: (): void => {} };
      }
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it("shows linen in the form of the map, then the painter, whose strokes melt into the finished one", async () => {
  const { map, painters, hung } = bench();
  map.begin(2, seenSoon());
  map.open(VIEW);
  expect(hung.map(({ width, height }) => width / height)).toEqual([2]);
  expect(painters).toHaveLength(0);
  await vi.waitFor(() => expect(painters).toHaveLength(1));
  const [painter] = painters as [Painter];

  map.frame();
  map.giveWay();
  map.frame();
  expect(painter.log).toEqual(["ready"]);
  painter.isDry = true;
  map.frame();
  map.frame();
  expect(painter.log).toEqual(["ready", "melt"]);
  painter.isAway = true;
  map.frame();
  expect(painter.log).toEqual(["ready", "melt", "drop"]);
});

it("has the painter see the land in the tone of the finished map", async () => {
  const { map, painters } = bench();
  map.begin(2, seenSoon(0.15));
  map.open(VIEW);
  await vi.waitFor(() => expect(painters).toHaveLength(1));
  expect(mean(await (painters[0] as Painter).seen)).toBeGreaterThan(
    2 * mean(land(0.15)),
  );
});

it("shows him the whole land again when somebody opens it once more", async () => {
  const { map, painters } = bench();
  map.begin(2, seenSoon());
  for (const count of [1, 2]) {
    map.open(VIEW);
    await vi.waitFor(() => expect(painters).toHaveLength(count));
    const seen = await (painters.at(-1) as Painter).seen;
    const { colors, kinds, distances } = seen;
    // He gives them to a worker, and then they are gone here.
    const given = [colors, kinds, distances].map((list) => list.buffer);
    expect(given.every(({ byteLength }) => byteLength > 0)).toBe(true);
    structuredClone(given, { transfer: given as ArrayBuffer[] });
    map.close();
  }
});

it("calls no painter for whoever has closed it by the time he can see", async () => {
  const { map, painters } = bench();
  const seen = seenSoon();
  map.begin(2, seen);
  map.open(VIEW);
  map.close();
  await seen;
  expect(painters).toHaveLength(0);

  map.open(VIEW);
  await vi.waitFor(() => expect(painters).toHaveLength(1));
  map.close();
  expect(painters[0]?.log).toEqual(["drop"]);
});
