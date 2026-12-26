// The painted world as the world service gives it to the page. If a file of it can't be
// read, the service hears of it and builds the world anew.

import type { PaintedWorld } from "../../world-service/protocol.ts";
import type { WorldService } from "../service.ts";
import { BrokenWorld } from "./world/opening.ts";

export interface Opening<Painted> {
  /** Loads a world. It may throw a `BrokenWorld`. Later `broken` takes one, when a file can't be read while somebody walks. */
  readonly load: (
    world: PaintedWorld,
    broken: (error: BrokenWorld) => void,
  ) => Promise<Painted>;
  /** The files of the world that was loaded are whole again. */
  readonly mended: (painted: Painted) => void;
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
  { load, mended }: Opening<Painted>,
): Promise<Painted> {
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
  const report = ({ file }: BrokenWorld, isShown: boolean): void =>
    service.send({ type: "world.broken", file, isShown });
  service.send({ type: "world.open" });
  for (;;) {
    const world = await coming.promise;
    try {
      const painted = await load(world, (error) => report(error, true));
      // One with another name is the world of newer code, whose files are others.
      take = (next): void => {
        if (next.world === world.world) mended(painted);
      };
      return painted;
    } catch (error) {
      if (!(error instanceof BrokenWorld)) throw error;
      coming = nextWorld();
      report(error, false);
    }
  }
}
