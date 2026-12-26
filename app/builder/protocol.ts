// Defines the messages between the world service and the builder, a process of
// its own that turns a world's plan into the files the page draws. They talk
// over a MessagePort that the main process hands to both.

/**
 * What a world is made of. The world service derives it from the code graph, and
 * the same plan always gives the same files.
 */
export interface WorldPlan {
  /** The seed of the sky (`skySeedOf`). */
  readonly sky: number;
}

/** The names of a finished world's files in its folder. */
export interface BuiltWorld {
  readonly sky: string;
}

/** World service → builder. */
export type ToBuilder =
  /** Builds a world into `folder`. The builder makes one world at a time, so this cancels the build that runs. */
  | {
      readonly type: "build";
      readonly id: number;
      readonly plan: WorldPlan;
      readonly folder: string;
    }
  /** Stops a build. Nothing happens when it has already ended. */
  | { readonly type: "cancel"; readonly id: number };

/** Builder → world service. Every build ends with exactly one of `built`, `failed` and `cancelled`. */
export type FromBuilder =
  /** `done` of the build's `total` pieces are finished. The total is known from the first message on. */
  | {
      readonly type: "progress";
      readonly id: number;
      readonly done: number;
      readonly total: number;
    }
  /** Every file of the world is written. */
  | { readonly type: "built"; readonly id: number; readonly world: BuiltWorld }
  /** A piece could not be made. A world with a hole in it is never written. */
  | { readonly type: "failed"; readonly id: number; readonly message: string }
  | { readonly type: "cancelled"; readonly id: number };
