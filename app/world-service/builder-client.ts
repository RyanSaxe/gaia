// The world service's side of the builder's messages
// (`app/builder/protocol.ts`).

import type {
  BuiltWorld,
  FromBuilder,
  ToBuilder,
  WorldOrder,
} from "../builder/protocol.ts";

export interface BuildOrder {
  readonly world: WorldOrder;
  readonly folder: string;
  readonly progress: (done: number, total: number) => void;
}

export interface BuilderClient {
  /** Builds a world. It rejects when a piece fails, when a later order takes its place and when the builder's process ends. */
  build(order: BuildOrder): Promise<BuiltWorld>;
  /** Stops the build that runs, if any. */
  cancel(): void;
  receive(message: FromBuilder): void;
  /** Rejects the build that runs and every later one, because the builder is gone. */
  disconnect(reason: string): void;
}

interface Pending {
  readonly progress: BuildOrder["progress"];
  readonly resolve: (world: BuiltWorld) => void;
  readonly reject: (error: Error) => void;
}

export function createBuilderClient(
  send: (message: ToBuilder) => void,
): BuilderClient {
  let nextId = 1;
  /** Why no builder is there any more. */
  let gone: string | null = null;
  const pending = new Map<number, Pending>();
  const settle = (id: number): Pending | undefined => {
    const build = pending.get(id);
    pending.delete(id);
    return build;
  };
  return {
    build({ world, folder, progress }): Promise<BuiltWorld> {
      if (gone !== null) return Promise.reject(new Error(gone));
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { progress, resolve, reject });
        send({ type: "build", id, world, folder });
      });
    },
    cancel(): void {
      for (const id of pending.keys()) send({ type: "cancel", id });
    },
    receive(message): void {
      switch (message.type) {
        case "progress":
          pending.get(message.id)?.progress(message.done, message.total);
          break;
        case "built":
          settle(message.id)?.resolve(message.world);
          break;
        case "failed":
          settle(message.id)?.reject(new Error(message.message));
          break;
        case "cancelled":
          settle(message.id)?.reject(new Error("The build was cancelled."));
          break;
      }
    },
    disconnect(reason): void {
      gone = reason;
      for (const build of pending.values()) build.reject(new Error(reason));
      pending.clear();
    },
  };
}
