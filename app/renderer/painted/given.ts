// The painted world as the world service gives it to the page. If a file of it can't be
// read, the service hears of it and builds the world anew.

import type { PaintedWorld } from "../../world-service/protocol.ts";
import type { WorldService } from "../service.ts";
import { BrokenWorld } from "./world/opening.ts";

export interface Opening<Painted> {
  /** Loads a world. It may throw a `BrokenWorld`. */
  readonly load: (world: PaintedWorld) => Promise<Painted>;
}

/** A world that was opened. */
export interface Given<Painted> {
  readonly painted: Painted;
  readonly world: PaintedWorld;
  /** Hands on every world that the service gives from now on: the same one when it was mended, or that of newer code. */
  readonly follow: (offered: (world: PaintedWorld) => void) => void;
}

/** A world that is still to come. */
interface Coming {
  readonly promise: Promise<PaintedWorld>;
  readonly resolve: (world: PaintedWorld) => void;
  readonly reject: (error: Error) => void;
}

function nextWorld(): Coming {
  let ends!: Pick<Coming, "resolve" | "reject">;
  const promise = new Promise<PaintedWorld>((resolve, reject) => {
    ends = { resolve, reject };
  });
  return { promise, ...ends };
}

/** Opens the world that the service gives. It rejects when none can be built, or none that can be read. */
export async function openGiven<Painted>(
  service: Pick<WorldService, "on" | "send">,
  { load }: Opening<Painted>,
): Promise<Given<Painted>> {
  let coming = nextWorld();
  let take = (world: PaintedWorld): void => coming.resolve(world);
  service.on((message) => {
    if (message.type === "world.built") take(message.world);
    if (message.type === "world.failed") {
      coming.reject(new Error(message.message));
    }
    if (message.type === "world.start") {
      coming.reject(
        new Error("No codebase is open. Choose one with File > Open Folder."),
      );
    }
  });
  service.send({ type: "world.open" });
  for (;;) {
    const world = await coming.promise;
    try {
      const painted = await load(world);
      let early: PaintedWorld | undefined;
      take = (next): void => {
        early = next;
      };
      return {
        painted,
        world,
        follow: (offered): void => {
          take = offered;
          if (early) offered(early);
        },
      };
    } catch (error) {
      if (!(error instanceof BrokenWorld)) throw error;
      coming = nextWorld();
      service.send({ type: "world.broken", file: error.file, isShown: false });
    }
  }
}
