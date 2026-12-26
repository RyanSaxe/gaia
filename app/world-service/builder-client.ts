// The world service's side of the builder's messages
// (`app/builder/protocol.ts`).

import { Unbuilt } from "./unbuilt.ts";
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
  /** Gives the world in `worlds` that was opened last, whatever code it shows. `except` names a broken one. */
  last(worlds: string, except?: string): Promise<BuiltWorld | null>;
  /** Says that the page shows this world from now on, and reads no file of any other. */
  shown(worlds: string, name: string): void;
  /** Asks for things of the build that runs as soon as each is finished. */
  watch(things: readonly string[]): void;
  /** Stops the build that runs, if any. */
  cancel(): void;
  receive(message: FromBuilder): void;
  /** A builder is there, the first or one that was started again. It gets what was ordered meanwhile. */
  connect(send: (message: ToBuilder) => void): void;
  /** Rejects all that was ordered, because the builder is gone. What is ordered from now on waits for the next. */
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

const failed = ({
  why,
  message,
}: Extract<FromBuilder, { type: "failed" }>): Unbuilt =>
  new Unbuilt(why ?? "build", message);

export function createBuilderClient(): BuilderClient {
  let nextId = 1;
  /** Null while no builder is there. */
  let wire: ((message: ToBuilder) => void) | null = null;
  let waiting: ToBuilder[] = [];
  /** The world that the page shows. A new builder has to know it, or it would remove it as an old one. */
  let shows: Extract<ToBuilder, { type: "shown" }> | undefined;
  const send = (message: ToBuilder): void => {
    if (wire === null) waiting.push(message);
    else wire(message);
  };
  const show = (worlds: string, name: string): void => {
    shows = { type: "shown", worlds, name };
  };
  const pending = new Map<number, Pending>();
  const finding = new Map<number, Settling<BuiltWorld | null>>();
  const ordered = <Answer>(
    order: (id: number, settling: Settling<Answer>) => ToBuilder,
  ): Promise<Answer> =>
    new Promise((resolve, reject) => {
      send(order(nextId++, { resolve, reject }));
    });
  /** In the background the page shows another world until it says so. */
  const shown = async <World extends BuiltWorld | null>(
    { worlds, inBackground }: Pick<BuildOrder, "worlds" | "inBackground">,
    coming: Promise<World>,
  ): Promise<World> => {
    const world = await coming;
    if (world !== null && inBackground !== true) show(worlds, world.name);
    return world;
  };
  const found = ({
    id,
    world,
  }: Extract<FromBuilder, { type: "found" }>): void => {
    finding.get(id)?.resolve(world);
    finding.delete(id);
  };
  return {
    build: ({ progress, laid, finished, ...order }): Promise<BuiltWorld> =>
      shown(
        order,
        ordered((id, settling) => {
          pending.set(id, { progress, laid, finished, ...settling });
          return { type: "build", id, ...order };
        }),
      ),
    find: (own): Promise<BuiltWorld | null> =>
      shown(
        own,
        ordered((id, settling) => {
          finding.set(id, settling);
          return { type: "find", id, ...own };
        }),
      ),
    last: (worlds, except): Promise<BuiltWorld | null> =>
      shown(
        { worlds },
        ordered((id, settling) => {
          finding.set(id, settling);
          return {
            type: "last",
            id,
            worlds,
            ...(except !== undefined && { except }),
          };
        }),
      ),
    shown(worlds, name): void {
      show(worlds, name);
      wire?.({ type: "shown", worlds, name });
    },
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
          build.reject(failed(message));
          break;
        case "cancelled":
          build.reject(new Error("The build was cancelled."));
          break;
      }
    },
    connect(next): void {
      wire = next;
      if (shows !== undefined) next(shows);
      for (const message of waiting) next(message);
      waiting = [];
    },
    disconnect(reason): void {
      wire = null;
      waiting = [];
      for (const orders of [pending, finding]) {
        for (const { reject } of orders.values()) reject(new Error(reason));
        orders.clear();
      }
    },
  };
}
