import type { Age } from "../form.ts";

/** What care or neglect does to a home. */
export interface Care {
  /** Age in the bones: dipping ridges and leaning walls. */
  readonly sag: number;
  /** How far coat and slates come away. */
  readonly worn: number;
  /** How far roofs and walls are open. */
  readonly broken: number;
  /** Nature moving in. */
  readonly wild: number;
  /** Flowers, washing, wood stacked, lamps. */
  readonly tended: number;
}

export const CARE: Readonly<Record<Age, Care>> = [
  { sag: 0.25, worn: 0, broken: 0, wild: 0.2, tended: 1 },
  { sag: 0.3, worn: 0.04, broken: 0, wild: 0.15, tended: 0.6 },
  { sag: 0.85, worn: 0.78, broken: 0, wild: 0.76, tended: 0.08 },
  { sag: 1.25, worn: 0.9, broken: 0.55, wild: 0.92, tended: 0 },
  { sag: 0.6, worn: 1, broken: 1, wild: 1, tended: 0 },
];
