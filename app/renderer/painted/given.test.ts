import { expect, it } from "vitest";
import type {
  FromRenderer,
  PaintedWorld,
  ToRenderer,
} from "../../world-service/protocol.ts";
import { openGiven } from "./given.ts";
import { BrokenWorld } from "./world/opening.ts";

const nobody = (): void => {};
/** Finds every world broken. */
const cut = async (): Promise<never> => {
  throw new BrokenWorld("a/land.0", "cut");
};

const built = (world: string): ToRenderer => ({
  type: "world.built",
  world: {
    name: "code",
    world,
    files: { sky: "sky", land: [] },
    pictures: {},
  },
});

/** A service that answers each message with the next of these, and what it was told. */
function serviceWith(...answers: readonly (ToRenderer | undefined)[]): {
  readonly on: (listener: (message: ToRenderer) => void) => () => void;
  readonly send: (message: FromRenderer) => void;
  readonly told: FromRenderer[];
} {
  const told: FromRenderer[] = [];
  let hear: (message: ToRenderer) => void = nobody;
  return {
    told,
    on: (listener) => {
      hear = listener;
      return (): void => {};
    },
    send: (message): void => {
      const answer = answers[told.push(message) - 1];
      if (answer) hear(answer);
    },
  };
}

it("a world that can't be loaded is asked for anew", async () => {
  const service = serviceWith(built("a"), built("a"));
  let tries = 0;
  const load = async ({ world }: PaintedWorld): Promise<string> => {
    if (tries++ === 0) throw new BrokenWorld("a/land.0", "cut");
    return world;
  };
  const { painted } = await openGiven(service, { load });
  expect(painted).toBe("a");
  expect(service.told).toEqual([
    { type: "world.open" },
    { type: "world.broken", file: "a/land.0", isShown: false },
  ]);
});

it("the page gives up when the service does", async () => {
  const failed = {
    type: "world.failed",
    root: "/code",
    message: "No.",
  } as const;
  const service = serviceWith(built("a"), failed);
  const opening = openGiven(service, { load: cut });
  await expect(opening).rejects.toThrow("No.");
});

it("a world that comes while another one loads is handed on", async () => {
  const offered: string[] = [];
  const service = serviceWith(built("a"), built("b"));
  const { painted, follow } = await openGiven(service, {
    load: async ({ world }) => {
      service.send({ type: "world.watch", things: [] });
      return world;
    },
  });
  follow(({ world }) => void offered.push(world));
  expect(painted).toBe("a");
  expect(offered).toEqual(["b"]);
});

it("every world that comes later is handed on, also one that was early", async () => {
  const offered: string[] = [];
  const service = serviceWith(built("a"), built("b"), built("c"));
  const { follow } = await openGiven(service, {
    load: async ({ world }) => world,
  });
  service.send({ type: "world.shown", world: "a" });
  follow(({ world }) => void offered.push(world));
  service.send({ type: "world.shown", world: "b" });
  expect(offered).toEqual(["b", "c"]);
});
