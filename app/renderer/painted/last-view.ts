// Keeps what somebody sees whenever they stand still for a moment, for the painter of
// their next visit. One begins where one stood last, so that is what one will see.

import { bytesOf } from "./arrive/last/bytes.ts";
import type { LastView, Standpoint } from "./arrive/last/view.ts";

/** Milliseconds between two looks at whether somebody still stands where they stood. */
const EVERY = 1000;

/** Meters and radians below which nobody moves. Whoever stops comes to rest ever more slowly, and only after many seconds for good. */
const REST = 0.001;
const isSame = (a: Standpoint, b: Standpoint): boolean =>
  (["x", "z", "yaw", "pitch"] as const).every(
    (part) => Math.abs(a[part] - b[part]) < REST,
  );

export interface KeepingOrder {
  /** Where somebody stands, or nothing while they do something else than walk. */
  readonly where: () => Standpoint | undefined;
  /** What one sees from there. */
  readonly take: () => Promise<Omit<LastView, "from">>;
  readonly keep: (bytes: Uint8Array) => void;
}

export function keepLastView({ where, take, keep }: KeepingOrder): void {
  let before: Standpoint | undefined;
  let kept: Standpoint | undefined;
  let isTaking = false;
  const look = async (): Promise<void> => {
    const from = where();
    const isStill = from && before && isSame(from, before);
    before = from;
    if (!isStill || isTaking || (kept && isSame(kept, from))) return;
    isTaking = true;
    kept = from;
    try {
      keep(bytesOf({ from, ...(await take()) }));
    } catch (error) {
      // The painter begins with an empty canvas then.
      console.warn(`gaia: a view was not kept: ${(error as Error).message}`);
    } finally {
      isTaking = false;
    }
  };
  setInterval(() => void look(), EVERY);
}
