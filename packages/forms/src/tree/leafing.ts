import type { Vec3 } from "@gaia/numbers";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";

export interface Tint {
  readonly row: number;
  /** The ramp of what lies in the shade. */
  readonly under: number;
  readonly tone: number;
}

/** A second color that has come into a part of a crown, and how far, 0 to 1. */
export interface Turning {
  readonly to: Tint;
  readonly share: number;
}

export interface Lobe {
  readonly c: Vec3;
  /** How far it reaches along each axis. */
  readonly r: Vec3;
  /** The middle of the mass it belongs to. */
  readonly m: Vec3;
  /** The share of its leaves it still has. */
  readonly full: number;
  readonly tint?: Tint;
  readonly turn?: Turning;
}

/** How a sort of tree wears its leaves. */
export interface Leafing extends Tint {
  /** Half the size of a dab and of a spray in a grown tree, and how many dabs a spray has. */
  readonly size: number;
  readonly spray: number;
  readonly per: number;
  readonly marks: readonly number[];
  /** How much light models the mass, how much sky shows through, and how far the edge of a spray hangs. */
  readonly form: number;
  readonly air: number;
  readonly droop: number;
  /** How long a dab is against its width, and whether dabs stand on end like needles or lie any way like leaves. */
  readonly long: number;
  readonly needle: boolean;
  /** The share of sprays that stand out alone, and how far down a lobe they go. */
  readonly loose: number;
  readonly low: number;
  /** The share of the leaves that go into the quiet body under them. A thin crown needs more of it, or it is all dots from a hill away. */
  readonly body?: number;
}

export const BROADLEAF: Leafing = {
  row: R.oak,
  under: R.deep,
  tone: 0,
  size: 0.056,
  spray: 0.34,
  per: 48,
  marks: [MARK.birch, MARK.birch, MARK.ragged, MARK.birch, MARK.leaves],
  form: 1.06,
  air: 0.17,
  droop: 0.15,
  long: 1.15,
  needle: false,
  loose: 0.02,
  low: -0.75,
};
