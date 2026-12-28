// The worn face of a stone. Its edges are worn round, some much and some hardly,
// so the light turns over a broad soft passage in most places and breaks crisply
// in a few.

import {
  type Vec3,
  scale,
  clamp,
  cross,
  dot,
  fbm3,
  length,
  lerp,
  noise,
  smooth,
  speckle,
  sub,
} from "@gaia/numbers";
import { SUN, fullness, litness, skylight } from "../paint/light.ts";
import { type Stone, depth, facets, middleOf } from "./stone.ts";

/** One stone and the ball that holds it, so far-off stones cost nothing. */
export interface Known {
  readonly s: Stone;
  readonly at: Vec3;
  readonly r: number;
}

export function known(s: Stone): Known {
  const at = middleOf(s);
  const far = facets(s).flatMap((f) => f.points.map((p) => length(sub(p, at))));
  return { s, at, r: Math.max(0.03, ...far) };
}

/** How far a point is shut in by other stones or by the earth, 0 open to 1 buried. */
export function shut(p: Vec3, near: readonly Known[], reach: number): number {
  let most = 0;
  for (const { s, at, r } of near) {
    if (length(sub(p, at)) >= r + reach) continue;
    const inside = depth(s, p, -reach);
    most = Math.max(most, smooth(-reach, reach * 0.35, inside));
  }
  return most;
}

/** How wide the edges of a stone are worn, meters. Great stones turn softly into weathered Ghibli shoulders without harsh low-poly facets. */
export const wear = ({ s, r }: Known): number =>
  r < 0.45
    ? 0.012 + r * 0.055 * (1 + s.round)
    : r * (0.032 + 0.085 * s.round) + 0.014;

/** What a painter makes of one plane of a stone. */
export interface Look {
  /** 0 a pale top, 1 a shoulder or a side that looks at the sun, 2 a side that looks past it, 3 a side turned from it. */
  readonly step: 0 | 1 | 2 | 3;
  /** Its value in the sun and in shade, 0 to 1. */
  readonly sun: number;
  readonly shade: number;
}

const VALUES = [
  [0.64, 0.38],
  [0.54, 0.34],
  [0.42, 0.28],
  [0.28, 0.21],
] as const;
/** How far the sun lies from the upright. */
const LEVEL = Math.hypot(SUN[0], SUN[2]);

/** Square meters of the face that looks along `n`, or nothing when the stone's other planes have cut it away. */
export function areaOf(s: Stone, n: Vec3): number {
  const face = facets(s).find((f) => f.n === n);
  if (face === undefined) return 0;
  const { points, middle } = face;
  return points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length] as Vec3;
    return sum + length(cross(sub(p, middle), sub(q, middle))) / 2;
  }, 0);
}

/** How a face looks: `up` is how level it lies, and `to` how far it turns to the sun. */
function stepOf(up: number, to: number): Look["step"] {
  if (up + 0.08 * to > 0.7) return 0;
  if ((up > 0.52 && to > -0.25) || (to > 0.62 && up > -0.2)) return 1;
  return to > 0.14 && up > -0.5 ? 2 : 3;
}

function lookOf(n: Vec3, chance: number): Look {
  const up = n[1] + 0.1 * chance;
  const to = (n[0] * SUN[0] + n[2] * SUN[2]) / LEVEL + 0.16 * chance;
  const step = stepOf(up, to);
  const more = 0.045 * chance + (step === 3 ? 0.1 * Math.max(0, up) : 0);
  const [sun, shade] = VALUES[step];
  return { step, sun: sun + more, shade: shade + more };
}

const seen = new WeakMap<Stone, readonly Look[]>();

/** How each plane of a stone looks: light on top, on its shoulders and on sides that look at the sun, middle on sides that look past it, and dark on those turned from it. Small planes join the great ones. */
export function looksOf(s: Stone): readonly Look[] {
  const had = seen.get(s);
  if (had !== undefined) return had;
  const own = s.planes.map(({ n }, i) =>
    lookOf(n, speckle(i * 7 + 3, s.key * 31) - 0.5),
  );
  const areas = s.planes.map(({ n }) => areaOf(s, n));
  const above = areas.filter((_, i) => (s.planes[i]?.n[1] as number) > -0.8);
  const great = Math.max(...above) * 0.16;
  // A chip knocked off a corner takes the value of the great plane it lies most nearly in, or it would be a dark slit in a light face.
  const looks = own.map((look, i) => {
    if ((areas[i] as number) >= great) return look;
    const { n } = s.planes[i] as Stone["planes"][number];
    let best = look;
    let nearest = 0.55;
    for (const [j, other] of s.planes.entries()) {
      const alike = dot(other.n, n);
      if (j === i || (areas[j] as number) < great || alike <= nearest) continue;
      nearest = alike;
      best = own[j] as Look;
    }
    return best;
  });
  seen.set(s, looks);
  return looks;
}

/** The openness and tone with which paint lying on a face takes one value in the sun and another in shade, whatever way it faces. It undoes the light, so touches and the skin under them agree. */
export function valued(
  n: Vec3,
  sun: number,
  shade: number,
): { readonly ao: number; readonly tone: number } {
  const to = dot(n, SUN);
  const dim = skylight(n);
  const full = fullness(to);
  const most = litness(to);
  const gain = most * full * 0.94;
  // An openness of nothing is kept for paint that takes no light at all.
  const m = gain < 0.05 ? 0.8 : clamp((sun - shade) / gain, 0.52, 1);
  // Keep natural diffuse light rolling softly over rounded shoulders instead of cancelling curvature into flat facets.
  const flatTone =
    lerp(shade, sun, most) - m * (dim + full * (0.06 + 0.94 * most));
  return {
    ao: m * 2 - 1,
    tone: flatTone * 0.65,
  };
}

/** A place on a worn stone. */
export interface Face {
  readonly p: Vec3;
  readonly n: Vec3;
  /** The painter's value there in the sun and in shade. */
  readonly sun: number;
  readonly shade: number;
  /** How much of it belongs to a pale top. */
  readonly top: number;
}

/** All planes of a stone at once, each with the share it has in the face at a place. */
class Blend {
  readonly #n: readonly Vec3[];
  /** How far each plane lies from the stone's heart. */
  readonly #far: readonly number[];
  readonly #looks: readonly Look[];
  readonly #shares: Float64Array;

  constructor({ s, at }: Known) {
    this.#n = s.planes.map((p) => p.n);
    this.#far = s.planes.map((p) => Math.max(1e-3, p.d - dot(p.n, at)));
    this.#looks = looksOf(s);
    this.#shares = new Float64Array(s.planes.length);
  }

  get least(): number {
    return Math.min(...this.#far);
  }

  /** Meters along `u` to the first plane. */
  reach(u: Vec3): number {
    let t = 1e9;
    for (const [i, n] of this.#n.entries()) {
      const a = dot(n, u);
      if (a > 1e-6) t = Math.min(t, (this.#far[i] as number) / a);
    }
    return t;
  }

  /** Shares the face at `q` out among the planes, whose edges are `e` meters wide, and gives how far `q` stands out from it. */
  weigh(q: Vec3, e: number): number {
    const w = this.#shares;
    let top = -1e9;
    for (const [i, n] of this.#n.entries()) {
      const v = dot(n, q) - (this.#far[i] as number);
      w[i] = v;
      if (v > top) top = v;
    }
    let sum = 0;
    for (let i = 0; i < w.length; i++) {
      const far = ((w[i] as number) - top) / e;
      const x = far < -9 ? 0 : Math.exp(far);
      w[i] = x;
      sum += x;
    }
    for (let i = 0; i < w.length; i++) w[i] = (w[i] as number) / sum;
    return top + e * Math.log(sum);
  }

  /** How squarely a line along `u` meets the face. */
  against(u: Vec3): number {
    let sum = 0;
    for (const [i, n] of this.#n.entries()) {
      sum += (this.#shares[i] as number) * dot(n, u);
    }
    return sum;
  }

  /** The value of the face in the sun and in shade, and how much of it belongs to a pale top. */
  look(): Pick<Face, "sun" | "shade" | "top"> {
    let [sun, shade, top] = [0, 0, 0];
    for (const [i, look] of this.#looks.entries()) {
      const share = this.#shares[i] as number;
      sun += share * look.sun;
      shade += share * look.shade;
      if (look.step === 0) top += share;
    }
    return { sun, shade, top };
  }

  most(): number {
    return this.#shares.reduce((a, b) => (b > a ? b : a), 0);
  }

  facing(): Vec3 {
    let [x, y, z] = [0, 0, 0];
    for (const [i, n] of this.#n.entries()) {
      const share = this.#shares[i] as number;
      x += n[0] * share;
      y += n[1] * share;
      z += n[2] * share;
    }
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }
}

/** A worn stone: where a line from its heart leaves it, the way it faces there, and the painter's value there. */
export function worn(k: Known): (u: Vec3) => Face {
  const { s, at, r } = k;
  const blend = new Blend(k);
  const o = s.key * 5.3;
  const round = Math.min(wear(k), blend.least * 0.26);
  const isSmall = r < 0.45;

  /** Meters along `u` to the worn face, found in a few steps from the first plane. */
  const reach = (u: Vec3): number => {
    let t = blend.reach(u);
    for (let j = 0; j < (isSmall ? 2 : 3); j++) {
      const out = blend.weigh(scale(u, t), round);
      const a = blend.against(u);
      if (a < 0.05) break;
      t = Math.max(t * 0.5, t - out / a);
    }
    return t;
  };

  return (u) => {
    const t = reach(u);
    const q = scale(u, t);
    blend.weigh(q, round);
    const edge = smooth(0.02, 0.5, 1 - blend.most());
    // Painters keep a few edges sharp and lose the rest.
    const sharp = smooth(
      0.3,
      0.5,
      noise((q[0] * 1.7) / r + o, ((q[1] + q[2] * 0.7) * 1.7) / r),
    );
    // Softly blended shoulders keep painterly values melting smoothly across weathered edges instead of snapping at facets.
    const soft = round * lerp(1.25, 0.55, sharp);
    blend.weigh(q, soft);
    const n = blend.facing();
    blend.weigh(q, soft * 0.85);
    const f = 2.1 / r;
    const swell = fbm3(q[0] * f + o, q[1] * f, q[2] * f, 2) - 0.5;
    const nick = smooth(
      0.5,
      0.75,
      noise((q[0] * 7) / r + o, ((q[1] * 1.3 + q[2]) * 7) / r),
    );
    const swollen = swell * (isSmall ? 0.05 : 0.06) * (0.3 + s.round) * r;
    const k2 = 1 + (swollen - edge * nick * round * 0.9) / Math.max(t, 1e-3);
    return {
      p: [q[0] * k2 + at[0], q[1] * k2 + at[1], q[2] * k2 + at[2]],
      n,
      ...blend.look(),
    };
  };
}

/** How far a point stands out from the worn face of a stone, meters, below zero inside. Corners are worn most, so a stroke that would hang over one is known. */
export function beyond(k: Known): (p: Vec3) => number {
  const e = wear(k);
  const { planes } = k.s;
  const out = new Float64Array(planes.length);
  return (p) => {
    let top = -1e9;
    for (const [i, { n, d }] of planes.entries()) {
      const v = dot(n, p) - d;
      out[i] = v;
      if (v > top) top = v;
    }
    let sum = 0;
    for (const v of out) sum += Math.exp((v - top) / e);
    return top + e * Math.log(sum);
  };
}
