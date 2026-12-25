// Leaves that climb over walls and roofs, and those that crowd along an edge.

import { type Draw, gapOf, wobble } from "../beds/chance.ts";
import {
  type Vec3,
  along,
  clamp,
  drawsFrom,
  fbm,
  mix,
  noise,
  smooth,
} from "@gaia/numbers";
import type { Mesh } from "../mesh.ts";
import { R } from "../paint/light.ts";
import { held } from "../paint/masses.ts";
import { normalized } from "../paint/turns.ts";
import { evenly, massed, patch } from "./cover.ts";
import type { Site } from "./site.ts";
import { lengthOf } from "./space.ts";
import { facing } from "./turns.ts";
import type { Volume } from "./volumes.ts";

export interface Climbing {
  readonly seed: number;
  /** It grows at a point where this is above 0.5. */
  readonly cover: (p: Vec3) => number;
  /** Leaves to the square meter, and how large they are. */
  readonly per?: number;
  readonly size?: number;
  /** The share that turns mossy. */
  readonly olive?: number;
  /** How far the edge feathers. */
  readonly fray?: number;
  readonly contrast?: number;
  readonly tone?: number;
  /** How wide its masses are, in meters. */
  readonly clump?: number;
  readonly part?: "ivy" | "ivy on a roof";
  /** Deepens or lifts them, so a whole wall gets one plan of light. Deep places turn bluer. */
  readonly shade?: (p: Vec3) => number;
  /** How far they stand off. */
  readonly out?: (p: Vec3) => number;
}

const CLIMBING = {
  per: 480,
  size: 0.063,
  olive: 0.12,
  fray: 0.4,
  contrast: 0.85,
  tone: 0,
  clump: 1.5,
  part: "ivy",
  shade: (): number => 0,
  out: (): number => 0,
} as const;

/** Covers a surface with climbing leaves, a clump at a time. A clump sits in the middle of what grows round its place, and is as full as the share of it that does. */
export function climbOver(site: Site, mesh: Mesh, asked: Climbing): void {
  const { uses } = site;
  const how = { ...CLIMBING, ...asked };
  const { seed, cover, per, size, olive, fray, contrast } = how;
  const { tone, clump, part, shade, out } = how;
  const free = part === "ivy" ? Math.PI * 2 : 1.1;
  const grows = (p: Vec3): number => clamp((cover(p) - 0.5) / fray + 0.5);
  const first = uses.all.length;
  evenly(mesh, per / 25, seed, (q, n, draw) => {
    const { full, p } = patch(q, n, (0.17 * size) / 0.063, grows);
    if (full < 0.1) return;
    const mass = massed(p, seed, clump);
    const k = shade(p);
    const rise = 0.13 * (0.3 * mass.swell - 0.4 * mass.hollow) * full + out(p);
    uses.add(part, draw, {
      p: along(p, n, rise),
      turn: facing(n, (draw() - 0.5) * free),
      size: (size / 0.063) * (full < 0.4 ? 0.88 : 1),
      full,
      ...site.dyed({
        row: k < -0.13 ? R.deep : R.ivy,
        into: R.moss,
        share: olive * 2.6 * mass.mossy,
        tone: tone + k + mass.tone * contrast,
      }),
    });
  });
  uses.replaceFrom(first, (grown) => {
    const tufts = grown.map(({ at: { p, full = 1 } }) => ({ p, full }));
    const holds = held(tufts, (0.36 * size) / 0.063);
    return grown.filter((_, i) => holds[i]);
  });
}

export interface Garland {
  /** Leaves to the meter, and how large they are. */
  readonly per?: number;
  readonly size?: number;
  /** How far it spills. */
  readonly drop?: number;
  /** The way it faces. */
  readonly n?: Vec3;
  readonly tone?: number;
  readonly row?: number;
  /** How much of the line stays bare. */
  readonly bare?: number;
  /** The volume whose edge it grows on. */
  readonly self?: Volume;
  readonly only?: (p: Vec3) => boolean;
}

const GARLAND = {
  per: 130,
  size: 0.055,
  drop: 0.3,
  n: [0, 0.5, 0.8],
  tone: 0,
  row: R.ivy,
  bare: 0.3,
} as const;

/** Which way a clump at an edge faces. */
function turnOn(n: Vec3, isLevel: boolean, draw: Draw): number {
  if (isLevel) return draw() * 6.28;
  const stray = wobble(draw, 0.7);
  return Math.atan2(n[0], n[2]) + stray + (draw() < 0.3 ? Math.PI : 0);
}

/** Lays leaves that crowd along a line, spill below it and lie lit on top. */
export function garland(
  site: Site,
  line: readonly Vec3[],
  seed: number,
  asked: Garland = {},
): void {
  const how = { ...GARLAND, ...asked };
  const { per, size, drop, n, tone, row, bare } = how;
  const { self, only } = asked;
  const draw = drawsFrom(seed);
  // Along a ridge they lie every way.
  const isLevel = n[1] > 0.8 * lengthOf(n);
  const light = normalized(n);
  const isHidden = (p: Vec3): boolean =>
    site.hides(p, self) || (self !== undefined && site.shell.shelters(p, self));
  const clumpAt = (p: Vec3): void => {
    const thin = fbm(p[0] * 1.3 + p[2] * 1.1 + seed, p[1] * 1.3, 2);
    // Where it is thin the long ones are missing.
    const full = Math.min(1, smooth(bare, bare + 0.35, thin) * 1.2) ** 0.556;
    if ((only !== undefined && !only(p)) || full < 0.12) return;
    const far = noise(p[0] * 2.6 + p[2] * 2.3 + seed, p[1] * 1.8);
    const long = drop * (0.35 + 1.6 * smooth(0.42, 0.75, far));
    const low: Vec3 = [p[0], p[1] - long * 0.4 * full, p[2]];
    if (isHidden(p) || isHidden(low)) return;
    site.uses.add("spill", draw, {
      p,
      turn: turnOn(n, isLevel, draw),
      size: clamp(long / 0.3, 0.65, 1.7),
      mark: (size / 0.055) * 1.03,
      full,
      light,
      own: 0.55,
      ...site.dyed({
        row: draw() < 0.14 ? R.moss : row,
        into: R.deep,
        share: 0.34,
        tone: tone + (thin - 0.5) * 0.24,
      }),
    });
  };
  for (const [i, b] of line.entries()) {
    const a = line[i - 1];
    if (a === undefined) continue;
    const count = (gapOf(a, b) * per) / 26;
    for (let c = 0; c < Math.floor(count + draw()); c++) {
      clumpAt(mix(a, b, draw()));
    }
  }
}
