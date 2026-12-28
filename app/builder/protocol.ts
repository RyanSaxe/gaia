// Defines the messages between the world service and the builder, a process of
// its own that turns a code graph into the files the page draws. They talk
// over a MessagePort that the main process hands to both.

import type { Memory, Says } from "@gaia/plan";
import type { ArchitecturalBrief, CodeGraph } from "@gaia/schema";
import type { FinishedThing } from "./watched.ts";
import type { Overview } from "./work/overview.ts";

export type { FinishedThing } from "./watched.ts";
export type { Overview } from "./work/overview.ts";

/** What a world is made of. The same always gives the same files. */
export interface WorldOrder {
  /** The seed of the sky (`skySeedOf`). */
  readonly sky: number;
  /** The code whose world it is. The builder lays out the land from it. */
  readonly graph: CodeGraph;
  /** What Jev chose to stand for it. Where he has not, the plan's stand-in guesses. */
  readonly says: Says;
  /** Whether nothing was left to ask, so that the same code always gives the same answers. */
  readonly isComplete: boolean;
  /** Where the land lay when it was last laid out. The same order with the memory that came of it gives the same world. */
  readonly memory?: Memory | undefined;
  /** Optional deterministic Rust `project.brief` payload enriching Stage 0/1 world planning. */
  readonly brief?: ArchitecturalBrief | undefined;
}

/** A finished world: its own name, which is that of its folder, and the names of its files there. */
export interface BuiltWorld {
  readonly name: string;
  readonly sky: string;
  /** What stands under it, a list of records in each (`records.ts`). `first.*` and then `land.*` are read before anybody sees it, and the others when a person comes near. */
  readonly land: readonly string[];
}

export interface Finding extends Pick<WorldOrder, "sky" | "graph"> {
  readonly worlds: string;
  readonly inBackground?: boolean;
}

/** World service → builder. */
export type ToBuilder =
  /** Makes sure that a world lies in `worlds`, the folder of its project's worlds. The builder makes one world at a time, so this cancels the build that runs. `broken` names a world that must not be used again. In the background it is built slowly, so that a person can go on walking in the one that is shown, which stays there. */
  | {
      readonly type: "build";
      readonly id: number;
      readonly world: WorldOrder;
      readonly worlds: string;
      readonly broken?: string;
      readonly inBackground?: boolean;
    }
  /** Paints the clouds of a sky while its world can't be ordered yet, because Jev still judges the code. They are kept, so the build finds them done. Like a build it stops the one that runs, and the next one stops it. Nothing answers it. */
  | { readonly type: "sky"; readonly id: number; readonly sky: number }
  /** The page shows this world from now on, and reads no file of any other. */
  | { readonly type: "shown"; readonly worlds: string; readonly name: string }
  /** Asks for the world of this code, if it is there and its answers were complete. Nothing has to be planned or judged for it. */
  | ({ readonly type: "find"; readonly id: number } & Finding)
  /** Asks for the world in `worlds` that was opened last, whatever code it shows, if this builder could have made it. `except` names one that is broken. */
  | {
      readonly type: "last";
      readonly id: number;
      readonly worlds: string;
      readonly except?: string;
    }
  /** Asks for things of a build as soon as each is finished, by the ids of their code. More may be asked for later. */
  | {
      readonly type: "watch";
      readonly id: number;
      readonly things: readonly string[];
    }
  /** Stops a build or the painting of a sky. Nothing happens when it has already ended. */
  | { readonly type: "cancel"; readonly id: number };

/** Builder → world service. Every build ends with exactly one of `built`, `failed` and `cancelled`. */
export type FromBuilder =
  /** Answers `find` and `last`. */
  | {
      readonly type: "found";
      readonly id: number;
      readonly world: BuiltWorld | null;
    }
  /** So much of a build's work is `done`, of the `total` that is known from the first message on. Both have a unit of their own. */
  | {
      readonly type: "progress";
      readonly id: number;
      readonly done: number;
      readonly total: number;
    }
  /** The land is laid out and measured. It comes before the first progress, and not at all when the world is there already. */
  | { readonly type: "laid"; readonly id: number; readonly land: Overview }
  /** A thing that was asked for is finished (`watch`). */
  | {
      readonly type: "thing";
      readonly id: number;
      readonly thing: FinishedThing;
    }
  /** Every file of the world is written. */
  | { readonly type: "built"; readonly id: number; readonly world: BuiltWorld }
  /** The world could not be made or put in its place. The last one is still there. */
  | {
      readonly type: "failed";
      readonly id: number;
      readonly message: string;
      /** The disk has no room for it. */
      readonly why?: "room";
    }
  | { readonly type: "cancelled"; readonly id: number };
