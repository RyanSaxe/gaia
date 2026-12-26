import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PictureOrder, Pictures } from "../../picture.ts";
import type { Eye } from "./eye.ts";
import { Maps } from "./maps.ts";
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
    const answer = this.#answerTo(message);
    queueMicrotask(() =>
      this.dispatchEvent(new MessageEvent("message", { data: answer })),
    );
  }
  terminate(): void {
    this.isOver = true;
  }
  #answerTo({ type }: ToStudio): FromStudio {
    if (this.#isBroken()) return { type: "failed", reason: "no paint" };
    if (type === "world") return { type: "eye", eye: EYE };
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
  readonly kept: Map<string, string>;
  isBroken: boolean;
}
function benchWith(pictures: Readonly<Record<string, string>> = {}): Bench {
  const orders: PictureOrder[] = [];
  const studios: Studio[] = [];
  const hung: PaintedMap[] = [];
  const kept = new Map<string, string>();
  const maps = new Maps({
    world: WORLD,
    studio: (): Worker => {
      const studio = new Studio(() => bench.isBroken);
      studios.push(studio);
      return studio as unknown as Worker;
    },
    take: async (order): Promise<Pictures> => {
      orders.push(order);
      const { width, height } = order;
      const taken = { width, height, data: new Uint8ClampedArray() };
      return { full: taken, bare: taken };
    },
    kept: pictures,
    keep: (name, bytes): void => {
      kept.set(name, new TextDecoder().decode(bytes));
    },
    hang: (map): void => {
      hung.push(map);
    },
  });
  const bench = { maps, orders, studios, hung, kept, isBroken: false };
  return bench;
}
const addressOf = (text: string): string => `data:,${encodeURIComponent(text)}`;

beforeEach(() => {
  vi.stubGlobal("createImageBitmap", async (file: Blob) => file.text());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it("paints a map once in each form, and hangs it whenever that is wanted", async () => {
  const { maps, orders, studios, hung } = benchWith();
  await maps.want("wide");
  await maps.want("tall");
  await maps.want("wide");
  expect(orders.map(({ width, height }) => [width, height])).toEqual([
    [2400, 1350],
    [1280, 1338],
  ]);
  expect(hung).toHaveLength(3);
  expect(hung[2]).toBe(hung[0]);
  expect(studios.every(({ isOver }) => isOver)).toBe(true);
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

it("tries again after it failed", async () => {
  const bench = benchWith();
  bench.isBroken = true;
  await expect(bench.maps.want("wide")).rejects.toThrow("no paint");
  bench.isBroken = false;
  await bench.maps.want("wide");
  expect(bench.hung).toHaveLength(1);
});
