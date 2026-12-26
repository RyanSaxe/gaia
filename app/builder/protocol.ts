// Defines the messages between the world service and the builder, a process of
// its own that turns a code graph into the files the page draws. They talk
// over a MessagePort that the main process hands to both.

import type { CodeGraph } from "@gaia/schema";
import type { Overview } from "./work/overview.ts";

export type { Overview } from "./work/overview.ts";

/** What a world is made of. The same always gives the same files. */
export interface WorldOrder {
  /** The seed of the sky (`skySeedOf`). */
  readonly sky: number;
  /** The code whose world it is. The builder lays out the land from it. */
  readonly graph: CodeGraph;
}

/** The names of a finished world's files in its folder. */
export interface BuiltWorld {
  readonly sky: string;
  /** What stands under it, a list of records in each (`records.ts`). `first.*` and then `land.*` are read before anybody sees it, and the others when a person comes near. */
  readonly land: readonly string[];
}

/** World service → builder. */
export type ToBuilder =
  /** Builds a world into `folder`. The builder makes one world at a time, so this cancels the build that runs. */
  | {
      readonly type: "build";
      readonly id: number;
      readonly world: WorldOrder;
      readonly folder: string;
    }
  /** Stops a build. Nothing happens when it has already ended. */
  | { readonly type: "cancel"; readonly id: number };

/** Builder → world service. Every build ends with exactly one of `built`, `failed` and `cancelled`. */
export type FromBuilder =
  /** So much of a build's work is `done`, of the `total` that is known from the first message on. Both have a unit of their own. */
  | {
      readonly type: "progress";
      readonly id: number;
      readonly done: number;
      readonly total: number;
    }
  /** The land is laid out and measured. It comes before the first progress, and not at all when the world is there already. */
  | { readonly type: "laid"; readonly id: number; readonly land: Overview }
  /** Every file of the world is written. */
  | { readonly type: "built"; readonly id: number; readonly world: BuiltWorld }
  /** The world could not be made or put in its place. The last one is still there. */
  | { readonly type: "failed"; readonly id: number; readonly message: string }
  | { readonly type: "cancelled"; readonly id: number };
