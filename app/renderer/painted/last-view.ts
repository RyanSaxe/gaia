// Keeps what somebody sees whenever they stand still for a while, for the painter of
// their next visit. One begins where one stood last, so that is what one will see.

import { bytesOf } from "./arrive/last/bytes.ts";
import type { Remembered, Standpoint } from "./arrive/last/view.ts";

/** Milliseconds between two looks at whether somebody still stands where they stood. */
const EVERY = 1000;
/** Looks in a row that find somebody at the same place before the view is taken. Whoever only pauses on a walk is left alone. */
const LONG = 5;

/** Meters and radians below which nobody moves. Whoever stops comes to rest ever more slowly, and only after many seconds for good. */
const REST = 0.001;
const isSame = (a: Standpoint, b: Standpoint): boolean =>
  (["x", "z", "yaw", "pitch"] as const).every(
    (part) => Math.abs(a[part] - b[part]) < REST,
  );

export interface KeepingOrder {
  /** Where somebody stands, or nothing while they do something else than walk. */
  readonly where: () => Standpoint | undefined;
  /** What one sees from there. It fails if somebody walks on meanwhile, which `isStill` tells. */
  readonly take: (isStill: () => boolean) => Promise<Remembered>;
  readonly keep: (bytes: Uint8Array) => void;
  /** Whether a view already exists for this world. When false, the arrival view is kept at once so the next visit paints from it. */
  readonly hasKept?: boolean;
}

export function keepLastView({
  where,
  take,
  keep,
  hasKept = true,
}: KeepingOrder): void {
  let before: Standpoint | undefined;
  let kept: Standpoint | undefined;
  let isTaking = false;
  let hasAny = hasKept;
  let triedInitial = false;
  let still = 0;
  /** Where somebody has stood for long, or at once on arrival when no view has been kept yet. */
  const rested = (): Standpoint | undefined => {
    const from = where();
    still = from && before && isSame(from, before) ? still + 1 : 0;
    before = from;
    if (from !== undefined && !hasAny) {
      if (!triedInitial || still >= 1) {
        triedInitial = true;
        return from;
      }
      return undefined;
    }
    return still < LONG ? undefined : from;
  };
  const look = async (): Promise<void> => {
    const from = rested();
    if (from === undefined || isTaking) return;
    if (kept && isSame(kept, from)) return;
    isTaking = true;
    kept = from;
    const stays = (): boolean => {
      const now = where();
      return now !== undefined && isSame(now, from);
    };
    try {
      keep(bytesOf({ from, ...(await take(stays)) }));
      hasAny = true;
    } catch (error) {
      if (stays()) {
        // The painter begins with an empty canvas then.
        const { message } = error as Error;
        console.warn(`gaia: a view was not kept: ${message}`);
      } else kept = undefined;
    } finally {
      isTaking = false;
    }
  };
  if (!hasAny) void look();
  setInterval(() => void look(), EVERY);
}
