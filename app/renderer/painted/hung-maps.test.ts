import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type Hanging, HungMaps, type Shown } from "./hung-maps.ts";
import type { MapPiece } from "./easel/piece.ts";

vi.mock("./easel/map/worker.ts?worker", () => {
  /** Paints a map in no time. Its names say which world it shows. */
  class Studio extends EventTarget {
    #seed = 0;
    postMessage(message: {
      readonly type: string;
      readonly world?: { readonly plan: { readonly seed: number } };
    }): void {
      const { type, world } = message;
      if (world !== undefined) this.#seed = world.plan.seed;
      const eye = { x: 0, y: 90, z: 90, yaw: 0, pitch: -0.7, lens: 0.7 };
      const file = new Blob([`${this.#seed}`]);
      const answer =
        type === "world"
          ? { type: "eye", eye }
          : { type: "painted", painted: { file, names: [] } };
      if (type !== "world" && type !== "paint") return;
      queueMicrotask(() =>
        this.dispatchEvent(new MessageEvent("message", { data: answer })),
      );
    }
    terminate(): void {}
  }
  return { default: Studio };
});

/** A page in which nothing is drawn. A picture is done when the test says so. */
class Page {
  is = "walking";
  readonly plugged: MapPiece[] = [];
  readonly renewed: MapPiece[] = [];
  readonly pictures: PromiseWithEnds[] = [];
  readonly #painter = {
    world: { land: landOf(1) },
    floor: (): number => 0,
    picture: async (): Promise<void> => {
      const ends = withEnds();
      this.pictures.push(ends);
      return ends.promise;
    },
    survey: async (): Promise<never> => new Promise(() => {}),
  };
  readonly maps = new HungMaps(
    {
      painter: this.#painter,
      easel: {},
      owner: this,
      person: {},
      cover: () => {},
      land: {},
    } as unknown as Hanging,
    shownOf(1),
  );

  plug(_: "map", map: MapPiece): void {
    this.plugged.push(map);
  }
  renew(map: MapPiece): void {
    this.renewed.push(map);
  }
  wait(): void {}
  resize(): void {}

  turnTo(seed: number): void {
    this.#painter.world.land = landOf(seed);
    // What was being drawn of the last world is broken off.
    for (const { reject } of this.pictures) reject(new Error("It was left."));
    this.maps.follow(shownOf(seed));
  }
  async finish(): Promise<void> {
    await vi.waitFor(() => expect(this.pictures.length).toBeGreaterThan(0));
    this.pictures.at(-1)?.resolve();
  }
}

interface PromiseWithEnds {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
}
function withEnds(): PromiseWithEnds {
  let ends!: Omit<PromiseWithEnds, "promise">;
  const promise = new Promise<void>((resolve, reject) => {
    ends = { resolve, reject };
  });
  return { promise, ...ends };
}
const landOf = (seed: number): object => ({
  plan: {
    seed,
    size: 300,
    regions: [],
    placed: [{ entity: { id: "file:a.ts", name: `world ${seed}` } }],
  },
});
const shownOf = (seed: number): Shown => ({
  built: { world: `w${seed}`, pictures: {} } as unknown as Shown["built"],
  targets: [],
});

beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("innerWidth", 1280);
  vi.stubGlobal("innerHeight", 720);
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      getContext(): object {
        return new Proxy({}, { get: () => (): void => {} });
      }
    },
  );
  vi.stubGlobal("createImageBitmap", async () => ({
    width: 100,
    height: 50,
    close: (): void => {},
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("hangs the map of the newest world alone, however quickly one follows the other", async () => {
  const told = vi.spyOn(console, "error").mockReturnValue();
  const page = new Page();
  await page.finish();
  await vi.waitFor(() => expect(page.plugged).toHaveLength(1));

  page.turnTo(2);
  await vi.waitFor(() => expect(page.pictures).toHaveLength(2));
  page.turnTo(3);
  await vi.waitFor(() => expect(page.pictures).toHaveLength(3));
  expect(page.renewed).toHaveLength(0);
  await page.finish();
  await vi.waitFor(() => expect(page.renewed).toHaveLength(1));
  expect(page.plugged).toHaveLength(1);
  expect(page.maps.nameOf("file:a.ts")).toBe("world 3");
  expect(told).not.toHaveBeenCalled();
});

it("says so when the map of the world that is shown can't be made", async () => {
  const told = vi.spyOn(console, "error").mockReturnValue();
  const page = new Page();
  await vi.waitFor(() => expect(page.pictures).toHaveLength(1));
  page.pictures[0]?.reject(new Error("The chip is gone."));
  await vi.waitFor(() =>
    expect(told).toHaveBeenCalledWith(
      "gaia: there is no map: The chip is gone.",
    ),
  );
});
