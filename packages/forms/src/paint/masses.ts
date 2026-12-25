// Masses of leaves, shared by every form that grows: rounded pads, bushes, and
// climbers over any surface.

import {
  type Vec3,
  drawsFrom,
  clamp,
  fbm,
  lerp,
  noise,
  smooth,
  oneOf,
  dot,
  sub,
} from "@gaia/numbers";
import { Cubes } from "../cubes.ts";
import type { Mesh } from "../mesh.ts";
import { scatter } from "../scatter.ts";
import { Vector3 } from "../three.ts";
import { R, SUNUP } from "./light.ts";
import { MARK, type Marks } from "./marks.ts";
import { normalized } from "./turns.ts";

/** Brush shapes of broad leaves. */
const BROAD = [
  MARK.leaves,
  MARK.ragged,
  MARK.birch,
  MARK.lobed,
  MARK.ragged,
] as const;
/** Brush shapes of fine leaves. */
export const FINE = [MARK.birch, MARK.leaves, MARK.birch, MARK.ragged] as const;

export interface Pad {
  readonly size?: number;
  readonly row?: number;
  /** The ramp of its underside. */
  readonly under?: number;
  readonly tone?: number;
  /** The heart of a crown it is part of, whose light it takes. */
  readonly crown?: Vec3;
  /** How far down it goes, -1 for a whole ball. */
  readonly low?: number;
  readonly marks?: readonly number[];
  readonly flex?: number;
  /** How far it is from round. */
  readonly lump?: number;
  /** How strongly it is modeled by tone, for a bag that hardly takes cast shade. */
  readonly form?: number;
}

const PAD = {
  size: 0.12,
  row: R.leaf,
  under: R.deep,
  tone: 0,
  low: -0.85,
  marks: BROAD,
  flex: 0.02,
  lump: 0.3,
  form: 0,
} as const;

/** One rounded mass of `count` leaves about `c`: light on its crown, cool beneath. */
export function pad(
  bag: Marks,
  c: Vec3,
  reach: Vec3,
  count: number,
  seed: number,
  asked: Pad = {},
): void {
  const { size, row, under, tone, low, marks, flex, lump, form } = {
    ...PAD,
    ...asked,
  };
  const { crown } = asked;
  const draw = drawsFrom(seed);
  for (let i = 0; i < count; i++) {
    const y = lerp(low, 1, draw());
    const a = draw() * 6.2832;
    const q = Math.sqrt(1 - y * y);
    const d: Vec3 = [Math.cos(a) * q, y, Math.sin(a) * q];
    const b = noise(
      d[0] * 2.6 + seed * 1.7 + d[1] * 2,
      d[2] * 2.6 + d[1] * 2.4,
    );
    const k =
      (0.74 + 0.26 * Math.sqrt(draw())) * (1 - lump * 0.6 + lump * 1.2 * b);
    const p: Vec3 = [
      c[0] + d[0] * reach[0] * k,
      c[1] + d[1] * reach[1] * k,
      c[2] + d[2] * reach[2] * k,
    ];
    const n = new Vector3(...d);
    if (crown !== undefined) {
      const out = new Vector3(...p).sub(new Vector3(...crown)).normalize();
      n.multiplyScalar(0.65).addScaledVector(out, 0.45);
    }
    n.y += 0.15;
    n.x += (draw() - 0.5) * 0.3;
    n.z += (draw() - 0.5) * 0.3;
    n.normalize();
    const s = size * (0.65 + draw() * 0.7);
    const lit = y * 0.6 + (b - 0.5) * 1.6;
    const toSun = n.dot(new Vector3(...SUNUP)) + (b - 0.5) * 0.5;
    const modeled = (): number =>
      tone +
      form * lerp(-0.28, 0.26, smooth(-0.7, 0.85, toSun)) +
      (b - 0.5) * 0.08 +
      (draw() - 0.5) * 0.025;
    const plain = (): number =>
      tone + 0.07 * y + (b - 0.5) * 0.24 + (draw() - 0.5) * 0.045;
    bag.add({
      p,
      n: n.toArray(),
      dir: [draw() - 0.5, draw() - 0.5, draw() - 0.5],
      w: s,
      h: s * 0.85,
      mark: oneOf(marks, draw),
      row: lit + (draw() - 0.5) * 0.4 > 0 ? row : under,
      tone: form > 0 ? modeled() : plain(),
      ao: clamp(0.75 + 0.35 * y + 0.3 * (k - 0.85), 0.35, 1),
      face: 0.55,
      seed: draw(),
      flex,
    });
  }
}

const BUSH = {
  row: R.leaf,
  under: R.deep,
  size: 0.055,
  count: 1500,
} as const;

export interface Bush {
  readonly row?: number;
  readonly under?: number;
  /** The ramp of its blossoms, the bag they lie in, and how many there are to a leaf. */
  readonly bloom?: {
    readonly row: number;
    readonly in: Marks;
    readonly share: number;
  };
  readonly size?: number;
  readonly count?: number;
}

/** A rounded bush that stands at `foot`, sometimes in flower. */
export function bush(
  bag: Marks,
  foot: Vec3,
  [w, h]: readonly [wide: number, high: number],
  seed: number,
  asked: Bush = {},
): void {
  const { row, under, size, count } = { ...BUSH, ...asked };
  const c: Vec3 = [foot[0], foot[1] + h * 0.3, foot[2]];
  const draw = drawsFrom(seed);
  for (let k = 0; k < 3; k++) {
    const a = draw() * 6.28;
    const o = k > 0 ? 0.35 * w : 0;
    const wide = w * (k > 0 ? 0.65 : 0.8);
    pad(
      bag,
      [c[0] + Math.cos(a) * o, c[1] - k * 0.08 * h, c[2] + Math.sin(a) * o],
      [wide, h * (k > 0 ? 0.6 : 0.75), wide],
      Math.trunc(count / 3),
      seed * 3 + k,
      { size, row, under, low: -0.4, tone: -0.06, flex: 0.01, marks: FINE },
    );
  }
  const { bloom } = asked;
  if (bloom === undefined) return;
  for (let i = 0; i < count * bloom.share; i++) {
    // Blossoms stand in bunches of nine about one place.
    const own = drawsFrom(seed * 77 + Math.trunc(i / 9));
    const y = 0.05 + 0.95 * own();
    const a = own() * 6.28;
    const s = Math.sqrt(1 - y * y);
    const d: Vec3 = [Math.cos(a) * s, y, Math.sin(a) * s];
    const off = (): number => (draw() - 0.5) * 0.15;
    bloom.in.add({
      p: [
        c[0] + d[0] * w * 0.92 + off(),
        c[1] + d[1] * h * 0.8 + off(),
        c[2] + d[2] * w * 0.92 + off(),
      ],
      n: d,
      dir: [draw() - 0.5, draw() - 0.5, 0],
      w: 0.02 + draw() * 0.016,
      h: 0.019 + draw() * 0.012,
      mark: oneOf([MARK.petal, MARK.dots, MARK.lobed], draw),
      row: bloom.row,
      tone: -0.06 + d[1] * 0.1 + (draw() - 0.5) * 0.12,
      face: 0.8,
      lift: 0.05,
      seed: draw(),
      flex: 0.012,
    });
  }
}

/** A tuft of a growth, and how full the growth is there, 0 to 1. */
export interface Tuft {
  readonly p: Vec3;
  readonly full: number;
}

/** Counts the places within `reach` meters of another, itself left out. */
function neighborsAmong(
  all: readonly Vec3[],
  reach: number,
): (p: Vec3) => number {
  const filed = new Cubes<Vec3>(reach);
  for (const p of all) filed.add(p, p);
  return (p) =>
    filed
      .about(p)
      .flat()
      .filter((o) => {
        const by = sub(o, p);
        return o !== p && dot(by, by) < reach * reach;
      }).length;
}

/**
 * Which tufts of a growth hold: the thick ones that have others beside them, and
 * any other within reach of those. A tuft far from all others has no stem, and
 * seems to hang in the air.
 */
export function held(
  tufts: readonly Tuft[],
  reach: number,
  thick = 0.5,
): boolean[] {
  const dense = tufts.flatMap(({ p, full }) => (full >= thick ? [p] : []));
  const beside = neighborsAmong(dense, reach);
  const rooted = neighborsAmong(
    dense.filter((p) => beside(p) > 1),
    reach,
  );
  return tufts.map(
    ({ p, full }) => (full >= thick && beside(p) > 1) || rooted(p) > 0,
  );
}

export interface Climber {
  /** Leaves to the square meter. */
  readonly per?: number;
  readonly seed?: number;
  readonly size?: number;
  /** How much of it there is at a place. It grows above 0.5. */
  readonly cover?: (p: Vec3) => number;
  readonly row?: number;
  readonly tone?: number;
  /** Meters it stands off the surface. */
  readonly thick?: number;
  /** About the share of its leaves that turn mossy. They do so in patches. */
  readonly olive?: number;
  /** How far its edge feathers. */
  readonly fray?: number;
  readonly contrast?: number;
  /** The share of leaves picked out in the light. */
  readonly lights?: number;
  /** The way it hangs. */
  readonly flow?: Vec3;
  /** How long its leaves are against their width. */
  readonly long?: number;
  /** How wide its clumps are, in meters. */
  readonly clump?: number;
}

const CLIMBER = {
  per: 480,
  seed: 1,
  size: 0.085,
  cover: (): number => 1,
  row: R.ivy,
  tone: 0,
  thick: 0.12,
  olive: 0.12,
  fray: 0.4,
  contrast: 0.85,
  lights: 0.24,
  flow: [0.25, -1, 0],
  long: 1.2,
  clump: 1.5,
} as const;

/** The broad drifts of a mass of leaves, seen from its lit side: from 0 to 1 and as a value, and where moss would grow. */
interface Drift {
  readonly u: number;
  readonly big: number;
  readonly tone: number;
  readonly moss: number;
}

export function driftAt([x, y, z]: Vec3, seed: number, clump: number): Drift {
  const u = x * 0.8 + z * 0.6;
  const big = fbm(u / (1.15 * clump) + seed, y / (0.85 * clump), 3);
  const tone = lerp(-0.13, 0.13, smooth(0.36, 0.64, big));
  return { u, big, tone, moss: noise(u / 1.1 + 40, y / 0.8 + seed) };
}

/** What differs between the shade under a climber, its body and its lit leaves. */
export const LAYERS = [
  { size: 1.5, tone: -0.12, ao: 0.75, marks: [MARK.ragged] },
  {
    size: 1.1,
    tone: 0,
    ao: 0.95,
    marks: [MARK.ragged, MARK.dab, MARK.leaves, MARK.ragged],
  },
  {
    size: 0.78,
    tone: 0.09,
    ao: 1,
    marks: [MARK.leaves, MARK.ragged, MARK.dab, MARK.birch],
  },
] as const;

/** Which of them a leaf belongs to, by its own chance `k`. */
export function layerOf(
  k: number,
  isEdge: boolean,
  lights: number,
  big: number,
): 0 | 1 | 2 {
  if (k < 0.3) return isEdge ? 1 : 0;
  return k < 1 - lights || (big < 0.5 && !isEdge) ? 1 : 2;
}

/**
 * Climbing leaves over any surface. Mass comes first: value belongs to clumps a
 * stride wide, and the leaves inside a clump nearly merge. Single leaves are picked
 * out only on lit clumps and where the growth thins to specks at its edge.
 */
export function ivy(bag: Marks, surface: Mesh, asked: Climber = {}): void {
  const how = { ...CLIMBER, ...asked };
  const { per, seed, size, row, tone, thick, cover, olive } = how;
  const { fray, contrast, lights, flow, long, clump } = how;
  const step = 0.72 * size ** 0.45;
  scatter(surface, per, seed, (q, n, draw) => {
    const c = cover(q);
    const k = draw();
    if (c < 0.5 + (draw() - 0.5) * fray) return;
    const isEdge = c < 0.5 + fray * 0.22;
    const { u, big, tone: drift, moss } = driftAt(q, seed, clump);
    const middle = noise(u * 2.4 + seed, q[1] * 2.7);
    const mossy = smooth(0.45, 0.85, moss);
    const isOlive = draw() < olive * 2.6 * mossy;
    const off = (noise(u * 3 + 9, q[1] * 3) - 0.5) * 1.4;
    const cellAt = (v: number): number =>
      (Math.floor(v / step + off + (draw() - 0.5) * 0.5) + 0.5) * step;
    const cu = cellAt(u + q[0] * 0.15);
    const cy = cellAt(q[1]);
    const fine =
      fbm(cu * 2.7 + seed * 3, cy * 3.1 + seed, 2) +
      (noise(cu * 31.7, cy * 27.3) - 0.5) * 0.12;
    const hollow = smooth(0.47, 0.4, fine);
    const tuft = smooth(0.53, 0.62, fine);
    const layer = layerOf(k, isEdge, lights, big);
    const look = LAYERS[layer];
    const s = size * look.size * (0.65 + draw() * 0.7) * (isEdge ? 0.72 : 1);
    const out =
      thick *
      (layer * 0.45 + draw() * 0.3 - 0.4 * hollow + 0.3 * tuft) *
      (isEdge ? 0.4 : 1);
    const value =
      look.tone - 0.18 * hollow + 0.08 * tuft + drift + (middle - 0.5) * 0.1;
    bag.add({
      p: [q[0] + n[0] * out, q[1] + n[1] * out, q[2] + n[2] * out],
      n: normalized([
        n[0] + (draw() - 0.5) * 0.3,
        n[1] + (draw() - 0.5) * 0.3,
        n[2] + (draw() - 0.5) * 0.3,
      ]),
      dir: [
        flow[0] + (draw() - 0.5) * 1.8,
        flow[1] + (draw() - 0.5) * 1.8,
        flow[2] + (draw() - 0.5),
      ],
      w: s * long,
      h: (s * 0.92) / long,
      mark: layer === 0 ? look.marks[0] : oneOf<number>(look.marks, draw),
      row: isOlive ? R.moss : row,
      tone:
        tone + value * contrast + (draw() - 0.5) * 0.07 - (isOlive ? 0.06 : 0),
      ao: look.ao,
      face: 0.35,
      lift: 0.015 + 0.03 * layer,
      seed: draw(),
      flex: 0.004,
    });
  });
}
