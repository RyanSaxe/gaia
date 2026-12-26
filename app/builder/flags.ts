/**
 * How V8 is started for the builder. Its Maglev compiler sometimes gives new
 * objects another object's numbers (`vitest.config.ts`), and a world must come
 * out the same on every machine.
 */
export const BUILDER_FLAGS = ["--no-maglev"];
