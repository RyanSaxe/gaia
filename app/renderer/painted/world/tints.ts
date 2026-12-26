// Where two worlds have other colors on their land. How dry it is and in which countries
// it lies is told by two maps of the whole land, and a commit mostly changes some spots
// of them.

import type { LandRecord } from "../../../builder/records.ts";
import type { Spot } from "./sight.ts";

type Maps = Pick<LandRecord, "countries" | "dry">;

/** Points along the side of a patch. If one of them differs, all of it does. */
const PATCH = 16;

/** Some land with other colors: its middle, and how many meters it reaches from there. */
export interface Tinted {
  readonly spot: Spot;
  readonly wide: number;
}

/** The patches in which two maps differ, or nothing if that may be seen from anywhere. The points of a map lie row after row, with `each` bytes for a point, and its outermost ones hold for all that lies beyond. */
function patchesOf(
  { n, span }: { readonly n: number; readonly span: number },
  [was, next]: readonly [Uint8Array, Uint8Array],
  each: number,
): readonly Tinted[] | undefined {
  const patches = new Set<number>();
  for (let i = 0; i < was.length; i++) {
    if (was[i] === next[i]) continue;
    const point = Math.floor(i / each) % (n * n);
    const [x, z] = [point % n, Math.floor(point / n)];
    if (Math.min(x, z) === 0 || Math.max(x, z) === n - 1) return undefined;
    patches.add(Math.floor(z / PATCH) * n + Math.floor(x / PATCH));
  }
  const step = span / n;
  const at = (patch: number): number => (patch + 0.5) * PATCH * step - span / 2;
  // A color goes over into the next between two points.
  const wide = (PATCH / 2 + 1) * step * Math.SQRT2;
  return Array.from(patches, (own) => ({
    spot: { x: at(own % n), z: at(Math.floor(own / n)) },
    wide,
  }));
}

/** Where two lands have other colors, or nothing if that may be seen from anywhere. */
export function tintedIn(was: Maps, next: Maps): readonly Tinted[] | undefined {
  const isAlike =
    was.dry.n === next.dry.n &&
    was.dry.span === next.dry.span &&
    was.countries.n === next.countries.n &&
    was.countries.span === next.countries.span &&
    was.countries.shares.length === next.countries.shares.length;
  if (!isAlike) return undefined;
  const dry = patchesOf(was.dry, [was.dry.data, next.dry.data], 1);
  const shares = [was.countries.shares, next.countries.shares] as const;
  const countries = patchesOf(was.countries, shares, 4);
  return dry && countries && [...dry, ...countries];
}
