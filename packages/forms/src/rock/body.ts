import { type Stream, type Vec3, dot } from "@gaia/numbers";
import type { Skin } from "./skin.ts";
import type { Stone } from "./stone.ts";
import type { Face, Look } from "./worn.ts";

/** Which plane of a stone a point lies on, or the nearest one when it lies a little past an edge. */
export function planeAt(s: Stone, p: Vec3): number {
  let at = 0;
  let least = 1e9;
  for (const [i, { n, d }] of s.planes.entries()) {
    const e = d - dot(n, p);
    if (e >= least) continue;
    least = e;
    at = i;
  }
  return at;
}

/** Everything that whoever paints on a stone's faces asks about it. */
export interface Body {
  readonly sk: Skin;
  readonly rand: Stream;
  readonly s: Stone;
  readonly looks: readonly Look[];
  /** The ground each plane covers, in square meters. */
  readonly sizes: readonly number[];
  readonly rows: readonly number[];
  readonly o: number;
  /** How fine its slow changes are. */
  readonly f: number;
  readonly out: (p: Vec3) => number;
  /** The skin where a line from the stone's heart through a place leaves it. A face swells and dips, and a part laid on its bare plane would sink into it. */
  readonly faceAt: (p: Vec3) => Face;
  /** How much moss lies at the nearest place that was looked at, above zero in the moss. */
  readonly mossAt: (p: Vec3) => number;
}
