// The earth's own color: which ramps a spot wears and how light it is. The land's
// mesh and every blade on it ask here, so grass and ground stay one quiet shape and a
// blade shows only where light meets shade.

import { clamp, fbm, lerp, noise, smooth } from "@gaia/numbers";
import {
  COVERS,
  MANNERS,
  type Cover,
  type Manner,
  type Row,
} from "./covers.ts";
import { type Spot, byCare } from "./field.ts";

export interface Earth {
  /** How much of each ramp it wears. */
  readonly rows: ReadonlyMap<Row, number>;
  /** How light it is, as lawn. Every ramp is shifted from that by its own `levelOf`. */
  readonly tone: number;
  /** 0 grown over to 1 bare. Only feet and drought bare the earth. */
  readonly bare: number;
}

const MOSS = COVERS.indexOf("moss-floor");

/** How far a cover has slid toward its second ramp here: a slow drift over ten meters, broken at its edges. */
const driftOf = (m: Manner, { x, z, quality }: Spot): number =>
  clamp(
    byCare(m.blend, quality) *
      2 *
      smooth(
        0.28,
        0.72,
        0.7 * fbm(x / 11 + 31, z / 9 + 7, 2) +
          0.3 * noise(x / 1.9 + 3, z / 1.6),
      ),
  );

/** How far fallen leaves cover a forest floor here, 0 to 1. They lie as beds, deepest under crowns and where nobody clears them, and moss takes the rest. */
export function leafy({ x, z, covers, shade, quality }: Spot): number {
  const w = (covers[MOSS] as number) * smooth(0.3, 0.62, shade);
  if (w < 0.05) return 0;
  const { blend } = MANNERS["moss-floor"];
  const left = 0.75 * byCare(blend, quality) * smooth(0, 0.3, shade);
  const from = 0.26 + 0.48 * clamp(left + 0.65 * shade - 0.16);
  const bed =
    0.8 * fbm(x / 4.6 + 31, z / 3.8 + 7, 2) + 0.2 * noise(x / 0.8 + 3, z / 0.7);
  return w * smooth(from + 0.07, from - 0.07, bed);
}

/** How bare the earth lies where the land has failed, 0 to 1: in broad patches with ragged edges, least where water or shade keeps something alive. */
export function barren({ x, z, dead, wet, shade, nook }: Spot): number {
  if (dead < 0.02) return 0;
  const patch =
    0.62 * fbm(x / 5.4 + 19, z / 4.6 + 77, 2) +
    0.2 * noise(x / 1.2 + 5, z / 1.1) +
    0.42 * (1 - dead);
  return (
    smooth(0.47, 0.37, patch) *
    (1 - 0.8 * smooth(0.3, 1, wet)) *
    (1 - 0.45 * shade) *
    (1 - 0.6 * nook)
  );
}

/** Ramps laid over each other. */
class Coats {
  readonly rows = new Map<Row, number>();
  tone: number;

  constructor(tone: number) {
    this.tone = tone;
  }

  add(row: Row, w: number): void {
    if (w > 0.002) this.rows.set(row, (this.rows.get(row) ?? 0) + w);
  }

  /** Lays a share `k` of a ramp over all that is there. */
  cover(row: Row, k: number, shift: number): void {
    if (k < 0.01) return;
    for (const [r, w] of this.rows) this.rows.set(r, w * (1 - k));
    this.add(row, k);
    this.tone += k * shift;
  }

  /** Adds what one cover brings, where it has a share `w` of the ground. */
  grow(cover: Cover, w: number, s: Spot): void {
    const m = MANNERS[cover];
    const { x, z, quality } = s;
    const isFloor = cover === "moss-floor";
    const show = lerp(w, cover === s.cover ? 1 : 0, 0.45);
    const d = isFloor ? 0.34 * clamp(leafy(s) / w) : driftOf(m, s);
    // Green is never one green: warm sunlit grass melts softly into cool emerald-moss planes, close in value.
    const warm =
      m.base === "lawn"
        ? 0.42 *
          smooth(0.3, 0.02, d) *
          smooth(
            0.4,
            0.72,
            0.78 * fbm(x / 16 + 5, z / 14 + 61, 2) +
              0.22 * noise(x / 3.2, z / 3 + 8),
          )
        : 0;
    // Neglect turns ripe grass to dead straw.
    const dead = m.base === "wild" ? 0.34 * smooth(0.5, 0, quality) : 0;
    this.add("straw", show * (1 - d) * dead);
    this.add(m.base, show * (1 - d) * (1 - warm) * (1 - dead));
    this.add("moss", show * (1 - d) * warm);
    this.add(m.second, show * d);
    this.tone += show * (byCare(m.tone, quality) - (isFloor ? 0.13 * d : 0));
  }
}

/** The earth at a spot. `worn` is how bare a way has made it, 0 to 1, and `laid` how far it is paved: the joints of cobbles are dark damp soil with moss in it. */
export function earthAt(s: Spot, worn = s.worn, laid = 0): Earth {
  const { x, z, wet } = s;
  const coats = new Coats(s.tone);
  for (const [k, cover] of COVERS.entries()) {
    const w = s.covers[k] as number;
    if (w >= 0.01) coats.grow(cover, w, s);
  }
  coats.cover(
    "moss",
    0.58 * s.shade * (1 - (s.covers[MOSS] as number)),
    -0.015,
  );
  const mud =
    0.7 * noise(x / 1.6 + 4, z / 1.6 + 21) + 0.3 * noise(x / 0.5, z / 0.5);
  coats.cover(
    "soil",
    0.34 * smooth(0.95, 1, wet) * smooth(0.42, 0.62, mud),
    -0.1,
  );
  coats.cover("stone", 0.8 * s.rock, -0.02);
  const light = fbm(x / 2.2 + 17, z / 1.9 + 3, 2) - 0.5;
  coats.cover("earth", worn, 0.01 - 0.13 * laid + 0.2 * (1 - laid) * light);
  const dryPatch =
    smooth(0.28, 0.92, s.dry) *
    smooth(0.42, 0.68, fbm(x / 5.2 + 29, z / 4.8 + 13, 2)) *
    (1 - clamp(worn)) *
    (1 - 0.65 * smooth(0.3, 1, wet));
  coats.cover("earth", 0.42 * dryPatch, 0.02 + 0.1 * light);
  const failed = barren(s) * (1 - clamp(worn));
  coats.cover("earth", 0.88 * failed, -0.02 + 0.14 * light);
  coats.cover(
    "soil",
    0.34 * failed * smooth(0.35, 0.7, fbm(x / 3.1 + 7, z / 3.1 + 51, 2)),
    -0.06,
  );
  const joints = smooth(0.45, 0.66, fbm(x / 1.3 + 8, z / 1.3, 2));
  coats.cover("moss", 0.6 * worn * laid * joints, -0.03);
  return {
    rows: coats.rows,
    tone: coats.tone - 0.03 * wet,
    bare: clamp(Math.max(worn, 0.45 * dryPatch, 0.94 * failed)),
  };
}

const GROWS: ReadonlySet<Row> = new Set<Row>(["lawn", "moss", "wild", "straw"]);

/** The ramp one plant wears: that of the grass in the ground round it, and never the color of the soil or stone it stands on. Whole clumps turn together, and the stronger ramp leads as it does in the earth's own wash, so the ground is never speckled. */
export function rowOf({ rows }: Earth, s: Spot, roll: number): Row {
  const own = [...rows]
    .filter(([row]) => GROWS.has(row))
    .map(([row, w]) => [row, w * w * w] as const)
    .toSorted((a, b) => b[1] - a[1]);
  const clump = noise(s.x / 1.15 + 40, s.z / 1.15 + 5) - 0.5;
  const all = own.reduce((sum, [, w]) => sum + w, 0);
  let left = (0.7 * clamp(0.5 + 1.7 * clump) + 0.3 * roll) * all;
  for (const [row, w] of own) {
    left -= w;
    if (left <= 0) return row;
  }
  return own[0]?.[0] ?? MANNERS[s.cover].base;
}

/** The one ramp of grass that rules a spot, or none where two of them meet, for there the earth's own wash is the painting. */
export function ruling({ rows }: Earth): Row | undefined {
  let best: Row | undefined;
  let most = 0;
  let all = 0;
  for (const [row, w] of rows) {
    all += w;
    if (w <= most || !GROWS.has(row)) continue;
    most = w;
    best = row;
  }
  return most > 0.68 * all ? best : undefined;
}
