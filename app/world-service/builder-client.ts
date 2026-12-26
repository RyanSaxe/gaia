// The world service's side of the builder's messages
// (`app/builder/protocol.ts`).

import type {
  BuiltWorld,
  Finding,
  FinishedThing,
  FromBuilder,
  Overview,
  ToBuilder,
} from "../builder/protocol.ts";

export interface BuildOrder extends Pick<
  Extract<ToBuilder, { type: "build" }>,
  "world" | "worlds" | "broken" | "inBackground"
> {
  readonly progress: (done: number, total: number) => void;
  readonly laid: (land: Overview) => void;
  readonly finished: (thing: FinishedThing) => void;
}

export interface BuilderClient {
  /** Builds a world. It rejects when a piece fails, when a later order takes its place and when the builder's process ends. */
  build(order: BuildOrder): Promise<BuiltWorld>;
  /** Gives the world of some code if it is there and nothing has to be planned or judged for it. */
  find(finding: Finding): Promise<BuiltWorld | null>;
  /** Says that the page shows this world from now on, and reads no file of any other. */
  shown(worlds: string, name: string): void;
  /** Asks for things of the build that runs as soon as each is finished. */
  watch(things: readonly string[]): void;
  /** Stops the build that runs, if any. */
  cancel(): void;
  receive(message: FromBuilder): void;
  /** Rejects the build that runs and every later one, because the builder is gone. */
  disconnect(reason: string): void;
}

interface Settling<Answer> {
  readonly resolve: (answer: Answer) => void;
  readonly reject: (error: Error) => void;
}
interface Pending
  extends
    Settling<BuiltWorld>,
    Pick<BuildOrder, "progress" | "laid" | "finished"> {}

export function createBuilderClient(
  send: (message: ToBuilder) => void,
): BuilderClient {
  let nextId = 1;
  /** Why no builder is there any more. */
  let gone: string | null = null;
  const pending = new Map<number, Pending>();
  const finding = new Map<number, Settling<BuiltWorld | null>>();
  const ordered = <Answer>(
    order: (id: number, settling: Settling<Answer>) => ToBuilder,
  ): Promise<Answer> =>
    new Promise((resolve, reject) => {
      if (gone === null) send(order(nextId++, { resolve, reject }));
      else reject(new Error(gone));
    });
  const found = ({
    id,
    world,
  }: Extract<FromBuilder, { type: "found" }>): void => {
    finding.get(id)?.resolve(world);
    finding.delete(id);
  };
  return {
    build: ({ progress, laid, finished, ...order }): Promise<BuiltWorld> =>
      ordered((id, settling) => {
        pending.set(id, { progress, laid, finished, ...settling });
        return { type: "build", id, ...order };
      }),
    find: (own): Promise<BuiltWorld | null> =>
      ordered((id, settling) => {
        finding.set(id, settling);
        return { type: "find", id, ...own };
      }),
    shown: (worlds, name): void => send({ type: "shown", worlds, name }),
    watch(things): void {
      for (const id of pending.keys()) send({ type: "watch", id, things });
    },
    cancel(): void {
      for (const id of pending.keys()) send({ type: "cancel", id });
    },
    receive(message): void {
      if (message.type === "found") return found(message);
      const { id, type } = message;
      const build = pending.get(id);
      if (build === undefined) return;
      const goesOn = ["progress", "laid", "thing"].includes(type);
      if (!goesOn) pending.delete(id);
      switch (type) {
        case "progress":
          build.progress(message.done, message.total);
          break;
        case "laid":
          build.laid(message.land);
          break;
        case "thing":
          build.finished(message.thing);
          break;
        case "built":
          build.resolve(message.world);
          break;
        case "failed":
          build.reject(new Error(message.message));
          break;
        case "cancelled":
          build.reject(new Error("The build was cancelled."));
          break;
      }
    },
    disconnect(reason): void {
      gone = reason;
      for (const waiting of [pending, finding]) {
        for (const { reject } of waiting.values()) reject(new Error(reason));
        waiting.clear();
      }
    },
  };
}
