import { type Rand, rand, seedOf } from "@gaia/schema";

/** The seed for what the words name, such as a path. Every project has its own, so the same folder name gives two projects different land. */
export type Seeds = (what: string) => number;

export const seedsOf =
  (projectId: string): Seeds =>
  (what) =>
    seedOf(`${projectId}|${what}`);

/** The first number a seed gives, from 0 to 1. */
export const chanceOf = (seed: number): number => rand(seed).next();

/** The first number of the stream that `name` forks from a seed. */
export const chanceIn = (seed: number, name: string): number =>
  rand(seed).fork(name).next();

export { type Rand, rand, seedOf };
