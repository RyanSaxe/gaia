import type { Age } from "../form.ts";

/** What care has done to a plant, each from 0 to 1. */
export interface Care {
  /** The share of its leaves and of its flowers. */
  readonly leaf: number;
  readonly bloom: number;
  /** The share of its flowers gone to seed heads. */
  readonly seed: number;
  /** Straw and dead stems. */
  readonly dry: number;
  /** How far grass, bramble and seedlings have moved in. */
  readonly wild: number;
  /** How far it has fallen open. */
  readonly lean: number;
  /** Shoots past its shape. */
  readonly shaggy: number;
}

const CARES = [
  { leaf: 1, bloom: 1, seed: 0, dry: 0, wild: 0.1, lean: 0.05, shaggy: 0.15 },
  {
    leaf: 1,
    bloom: 0.62,
    seed: 0.05,
    dry: 0.02,
    wild: 0.25,
    lean: 0.12,
    shaggy: 0.3,
  },
  {
    leaf: 0.66,
    bloom: 0.14,
    seed: 0.48,
    dry: 0.42,
    wild: 0.68,
    lean: 0.45,
    shaggy: 0.85,
  },
  {
    leaf: 0.34,
    bloom: 0.02,
    seed: 0.68,
    dry: 0.74,
    wild: 0.85,
    lean: 0.68,
    shaggy: 0.9,
  },
  { leaf: 0.15, bloom: 0, seed: 0.85, dry: 0.9, wild: 1, lean: 1, shaggy: 1 },
] as const satisfies Readonly<Record<Age, Care>>;

export const careAt = (age: Age): Care => CARES[age];
