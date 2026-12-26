import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DyedGlimpse } from "../../painter.ts";
import type { PictureOrder } from "../../picture.ts";
import type { Eye } from "./eye.ts";
import { Maps } from "./maps.ts";
import { Sides } from "./sides.ts";
import { smaller } from "./wall.ts";
import type { PaintedMap } from "./page.ts";
import type { FromStudio, MapWorld, ToStudio } from "./studio.ts";

const EYE: Eye = { x: 1, y: 90, z: 2, yaw: 0.5, pitch: -0.5, lens: 0.7 };
const WORLD = { plan: { size: 600 } } as unknown as MapWorld;

/** Answers at once, as the worker does after a while. */
class Studio extends EventTarget {
  isOver = false;
  readonly #isBroken: () => boolean;

  constructor(isBroken: () => boolean) {
    super();
    this.#isBroken = isBroken;
  }
  postMessage(message: ToStudio): void {
    void this.#answerTo(message).then((data) =>
      this.dispatchEvent(new MessageEvent("message", { data })),
    );
  }
  terminate(): void {
    this.isOver = true;
  }
  async #answerTo(message: ToStudio): Promise<FromStudio> {
    const { type } = message;
    if (this.#isBroken()) return { type: "failed", reason: "no paint" };
    if (type === "world") return { type: "eye", eye: EYE };
    if (type === "small") {
      return { type: "small", file: await smaller(message.painting) };
    }
    if (type === "glimpse") {
      const { width, height, colors, distances } = message.glimpse;
      const kinds = new Uint8Array(width * height);
      return {
        type: "seen",
        seen: { width, height, colors, distances, kinds },
      };
    }
    const painted = { file: new Blob(["painting"]), names: [] };
    return { type: "painted", painted };
  }
}

/** Pictures are only told apart by what is in their files here. */
interface Bench {
  readonly maps: Maps;
  readonly orders: PictureOrder[];
  readonly studios: Studio[];
  readonly hung: PaintedMap[];
  /** For each map that was begun its form, and the size of what a painter sees of it. */
  readonly begun: Promise<number[]>[];
  readonly kept: Map<string, string>;
  isBroken: boolean;
}
const keepIn =
  (kept: Map<string, string>) =>
  (name: string, bytes: Uint8Array): void => {
    kept.set(name, new TextDecoder().decode(bytes));
  };
function benchWith(pictures: Readonly<Record<string, string>> = {}): Bench {
  const orders: PictureOrder[] = [];
  const studios: Studio[] = [];
  const hung: PaintedMap[] = [];
  const begun: Promise<number[]>[] = [];
  const kept = new Map<string, string>();
  const maps = new Maps({
    world: WORLD,
    studio: (): Worker => {
      const studio = new Studio(() => bench.isBroken);
      studios.push(studio);
      return studio as unknown as Worker;
    },
    take: async (order): Promise<void> => {
      orders.push(order);
    },
    survey: async ({ width, height }): Promise<DyedGlimpse> => {
      const count = width * height;
      return {
        width,
        height,
        colors: new Float32Array(3 * count),
        distances: new Float32Array(count),
        dyes: new Uint8Array(count),
      };
    },
    sides: new Sides({ kept: pictures, keep: keepIn(kept) }),
    begun: (form, seen): void => {
      begun.push(seen.then(({ width, height }) => [form, width, height]));
    },
    kept: pictures,
    keep: keepIn(kept),
    hang: (map): void => {
      hung.push(map);
    },
  });
  const bench = { maps, orders, studios, hung, begun, kept, isBroken: false };
  return bench;
}
const addressOf = (text: string): string => `data:,${encodeURIComponent(text)}`;

/** A canvas that says in its file how large it is. */
class Canvas {
  readonly #size: string;
  constructor(width: number, height: number) {
    this.#size = `${width} x ${height}`;
  }
  getContext(): undefined {
    return undefined;
  }
  async convertToBlob(): Promise<Blob> {
    return new Blob([this.#size]);
  }
}
const close = (): void => {};
/** A bitmap of a whole painting is only its text, as wide as twice its height. */
async function bitmapOf(
  from: unknown,
  size?: { readonly resizeWidth: number; readonly resizeHeight: number },
): Promise<unknown> {
  if (size === undefined) {
    const text = await (from as Blob).text();
    return { text, width: 2000, height: 1000, close };
  }
  return { width: size.resizeWidth, height: size.resizeHeight };
}

beforeEach(() => {
  vi.stubGlobal("createImageBitmap", bitmapOf);
  vi.stubGlobal("OffscreenCanvas", Canvas);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it("paints a map once in each form, and hangs it whenever that is wanted", async () => {
  const { maps, orders, studios, hung, begun } = benchWith();
  await maps.want("wide");
  await maps.want("tall");
  await maps.want("wide");
  expect(orders.map(({ width, height }) => [width, height])).toEqual([
    [2400, 1350],
    [1280, 1338],
  ]);
  expect(hung).toHaveLength(3);
  expect(hung[2]).toBe(hung[0]);
  await vi.waitFor(() =>
    expect(studios.every(({ isOver }) => isOver)).toBe(true),
  );
  const seen = await Promise.all(begun);
  expect(seen.map(([form]) => (form as number) > 1)).toEqual([true, false]);
  for (const [form, width = 0, height = 0] of seen) {
    expect(width / height).toBeCloseTo(form as number, 1);
  }
});

it("hangs only what is still wanted when it is done", async () => {
  const { maps, hung } = benchWith();
  await Promise.all([maps.want("wide"), maps.want("tall")]);
  expect(hung.map(({ form }) => form < 1)).toEqual([true]);
});

it("needs no painting for a world whose map was kept", async () => {
  const first = benchWith();
  await first.maps.want("wide");
  const pictures = Object.fromEntries(
    [...first.kept].map(([name, text]) => [name, addressOf(text)]),
  );
  const second = benchWith(pictures);
  await second.maps.want("wide");
  expect(second.orders).toEqual([]);
  expect(second.hung).toEqual(first.hung);
});

it("paints a map anew that was kept from another side than the last one", async () => {
  const first = benchWith();
  await first.maps.want("wide");
  const pictures = Object.fromEntries(
    [...first.kept].map(([name, text]) => [name, addressOf(text)]),
  );
  const side = addressOf(JSON.stringify({ yaw: 3, pitch: -0.5 }));
  const second = benchWith({ ...pictures, sidewide: side });
  await second.maps.want("wide");
  expect(second.orders).toHaveLength(1);
});

it("keeps a smaller copy for the wall, also of a map that was kept without one", async () => {
  const first = benchWith();
  await first.maps.want("wide");
  await vi.waitFor(() => expect(first.kept.has("wallwide")).toBe(true));
  const [wide = 0, high = 0] = (first.kept.get("wallwide") ?? "")
    .split(" x ")
    .map(Number);
  expect(wide / high).toBe(2);
  expect(wide).toBeLessThan(2000);

  const { wallwide = "", ...others } = Object.fromEntries(
    [...first.kept].map(([name, text]) => [name, addressOf(text)]),
  );
  const [without, having] = [
    benchWith(others),
    benchWith({ ...others, wallwide }),
  ];
  await Promise.all([without.maps.want("wide"), having.maps.want("wide")]);
  await vi.waitFor(() =>
    expect([...without.kept.keys()]).toEqual(["wallwide"]),
  );
  expect([...having.kept.keys()]).toEqual([]);
});

it("tries again after it failed", async () => {
  const bench = benchWith();
  bench.isBroken = true;
  await expect(bench.maps.want("wide")).rejects.toThrow("no paint");
  bench.isBroken = false;
  await bench.maps.want("wide");
  expect(bench.hung).toHaveLength(1);
});
