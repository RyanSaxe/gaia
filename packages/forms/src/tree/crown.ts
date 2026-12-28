// Leaves. Light is decided for a whole spray: how its lobe, its mass and the
// crown turn to the sun, and whether another lobe stands between it and the sun.
// Single leaves stray only a hair from that, so a mass reads before its leaves do.

import {
  TAU,
  type Vec3,
  add,
  along,
  clamp,
  dot,
  drawsFrom,
  fbm,
  lerp,
  mix,
  noise,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { depthIn, middleOf, times } from "../crowns/lobes.ts";
import { type Line, curve } from "../lines.ts";
import { R, SUN, SUNUP } from "../paint/light.ts";
import { normalized } from "../paint/turns.ts";
import { type Growth, raised } from "./growth.ts";
import type { Leafing, Lobe, Tint } from "./leafing.ts";
import { type Kind, body, spray } from "./sprays.ts";
import { type Bud, twig } from "./twigs.ts";

/** Below this height single leaves on twigs begin to take the place of the dabs that make a mass, and below the second they have. */
const NEAR = [5.4, 3.8] as const;
/** What a leaf there gains in tone, and how much of the painted form it keeps, because the shade of the crown falls on it as well. */
const LOW = 0.045;
const SOFT = 0.4;
/** The deepest a dab may be there. Against the sky a deeper one is a black paper cutout. */
const DEEP = -0.12;

/** The wood already drawn inside a crown, as points along it, and how to draw one more twig from there. */
export interface Twigs {
  readonly nodes: readonly Vec3[];
  readonly draw: (line: Line) => void;
}

export interface Crown {
  readonly lobes: readonly Lobe[];
  /** About how many marks it may have. */
  readonly n: number;
  readonly seed: number;
  readonly leaf: Leafing;
  /** How large the tree is against a grown one. */
  readonly size: number;
  /** Ends of twigs that each hold a spray. */
  readonly tips?: readonly (readonly [at: Vec3, lobe: Lobe])[];
  /** Without these a spray may stand where no twig reaches it. */
  readonly twigs?: Twigs | undefined;
}

/** 1 where a person's eye comes within a few strides of the leaves, 0 where they are only ever seen from farther off. */
const close = (y: number): number => smooth(...NEAR, y);

/** A way down a lobe that turns by the golden angle. */
function wayAt(y: number, a: number): Vec3 {
  const e = Math.sqrt(Math.max(0, 1 - y * y));
  return [Math.cos(a) * e, y, Math.sin(a) * e];
}

/** How many leaves a lobe may ask for, against the others. */
const spreadOf = ({ r, full }: Lobe): number => r[0] * r[2] * full;

function budOf(row: number, needle: boolean): Bud {
  if (row === R.blossom || row === R.daisy) return "flower";
  return needle ? "needle" : "leaf";
}

/** A place in a crown where leaves are painted, and the way out of its lobe there. */
interface Spot {
  readonly lobe: Lobe;
  readonly p: Vec3;
  readonly d: Vec3;
}

/** What a spray is told besides its place. */
interface Asked {
  /** A share of its own, 0 to 1. */
  readonly b: number;
  /** Whether it stands out alone. */
  readonly isStray: boolean;
  /** 0 on the outside of the crown, 1 where it is seen between others. */
  readonly inner: number;
}

/** What a spray takes from the sun, and from flecks of it that fall between others. */
interface Lit {
  readonly n: Vec3;
  readonly sun: number;
  readonly fleck: number;
  /** Whether it is one of the small crisp ones in full light. */
  readonly isCrisp: boolean;
}

/** One crown while it is painted. */
class Foliage {
  readonly #of: Growth;
  readonly #lobes: readonly Lobe[];
  readonly #leaf: Leafing;
  readonly #seed: number;
  readonly #draw: Draw;
  readonly #twigs: Twigs | undefined;
  readonly #middle: Vec3;
  /** Half the size of a dab and of a spray. */
  readonly #dab: number;
  readonly #spray: number;

  constructor(of: Growth, { lobes, seed, leaf, size, twigs }: Crown) {
    const scaled = Math.sqrt(size);
    this.#of = of;
    this.#lobes = lobes;
    this.#leaf = leaf;
    this.#seed = seed;
    this.#draw = drawsFrom(seed);
    this.#twigs = twigs;
    this.#middle = middleOf(lobes, "m");
    this.#dab = leaf.size * scaled;
    this.#spray = leaf.spray * scaled;
  }

  /** Paints all of it, in about `left` marks and those of its tips. */
  paint(left: number, tips: NonNullable<Crown["tips"]>): void {
    const lobes = this.#lobes;
    const whole = lobes.reduce((sum, lobe) => sum + spreadOf(lobe), 0);
    for (const lobe of lobes) {
      const share = spreadOf(lobe) / whole;
      this.#under(lobe, left, share);
      this.#over(lobe, left, share);
    }
    for (const [p, lobe] of tips) {
      if (lobe.full < 0.8 && this.#draw() > lobe.full) continue;
      const d = normalized(sub(p, lobe.c));
      this.#spraying({ lobe, p, d }, { b: 0.5, isStray: false, inner: 0 });
    }
  }

  /** Broad quiet overlapping leaf dabs inside a lobe, so a mass reads as a soft painterly volume before individual leaves do. */
  #under(lobe: Lobe, left: number, share: number): void {
    const { c, full } = lobe;
    const { body: much = 0.24, low } = this.#leaf;
    const nearness = 1 - 0.35 * close(c[1]);
    const base = Math.max(3, Math.round(left * much * share * nearness));
    const many = Math.max(3, Math.round(base / 9));
    const wide = Math.min(0.32, 1.1 / Math.sqrt(many));
    const draw = this.#draw;
    for (let i = 0; i < many; i++) {
      const y = lerp(0.82, Math.max(low, -0.32), (i + draw()) / many);
      const d = wayAt(y, i * 2.39996 + draw());
      const raw = add(scale(times(d, lobe.r), 0.34 + 0.1 * draw()), c);
      const p = this.#anchored(raw, lobe.full);
      if (p === undefined) continue;
      if (full < 0.6 && this.#clouds(p, 0.9, 1) < 0.56 - 0.4 * full) continue;
      this.#dabs({ lobe, p, d }, wide, base / many);
    }
  }

  /** Pulls an interior dab tightly onto its nearest wood node, or rejects it if no wood is near. */
  #anchored(p: Vec3, full: number): Vec3 | undefined {
    const twigs = this.#twigs;
    if (twigs === undefined) return p;
    const near = this.#nearestWood(p);
    if (near === undefined) return undefined;
    const reach = (0.3 + 0.5 * this.#spray) * (full < 0.8 ? 0.9 : 1.15);
    if (near.distSq > reach * reach) return undefined;
    const dist = Math.sqrt(near.distSq);
    const maxOff = Math.min(0.14, 0.35 * this.#spray);
    return dist > maxOff ? mix(near.node, p, maxOff / dist) : p;
  }

  #nearestWood(
    p: Vec3,
  ): { readonly node: Vec3; readonly distSq: number } | undefined {
    const twigs = this.#twigs;
    if (twigs === undefined) return undefined;
    let distSq = Infinity;
    let node: Vec3 | undefined;
    for (const candidate of twigs.nodes) {
      const dx = candidate[0] - p[0];
      const dy = candidate[1] - p[1];
      const dz = candidate[2] - p[2];
      const by = dx * dx + dy * dy + dz * dz;
      if (by >= distSq) continue;
      distSq = by;
      node = candidate;
    }
    return node === undefined ? undefined : { node, distSq };
  }

  /** How thick the leaves are about a place: soft clouds as wide as `k` says. */
  #clouds(p: Vec3, k: number, up: number): number {
    return fbm(p[0] * k + this.#seed, p[2] * k + p[1] * up, 2);
  }

  /** A few broad dabs. Low in the crown they are small and laid twice, or their leaves would be as long as a hand. */
  #dabs(spot: Spot, wide: number, count: number): void {
    const { p, lobe } = spot;
    const { r } = lobe;
    const { body: much = 0, form, needle } = this.#leaf;
    const light = this.#facing(spot);
    const isLow = this.#draw() < close(p[1] - 0.5);
    const tint = this.#tintAt(lobe, p);
    const sun =
      smooth(-0.55, 0.9, dot(light, SUNUP)) * (1 - 0.72 * this.#shade(p, lobe));
    const isThin = much > 0;
    const s = Math.min(
      this.#dab * (isThin ? 3.7 : 3),
      r[0] * (isThin ? 0.38 : 0.34),
    );
    const value = form * lerp(-0.18, 0.145, sun);
    const one = {
      p,
      light,
      wide: Math.min(0.22, wide * Math.sqrt(r[0] * Math.min(r[0], 1.6 * r[1]))),
      dab: isLow ? Math.min(0.74 * s, 0.11) : s,
      count,
      row: sun > 0.42 ? tint.row : tint.under,
      tone: tint.tone + Math.max(value, isLow ? DEEP : -1) - 0.008,
    };
    for (let k = isLow ? 2 : 1; k > 0; k--) {
      body(this.#of, this.#draw, { isLow, needle }, one);
    }
  }

  /** Sprays over the outside of a lobe. */
  #over(lobe: Lobe, left: number, share: number): void {
    const { c, r, full } = lobe;
    const { per, low, air: thin, loose } = this.#leaf;
    const seed = this.#seed;
    const draw = this.#draw;
    const sprays = Math.max(2, Math.round((left * 0.91 * share) / per));
    const first = draw() * TAU;
    const air = thin + 0.34 * (1 - full);
    for (let i = 0; i < sprays; i++) {
      const y = lerp(1, low, (i + draw()) / sprays);
      const d = wayAt(y, first + i * 2.39996 + (draw() - 0.5) * 0.7);
      const b = noise(
        d[0] * 1.8 + seed * 1.7 + c[0],
        d[2] * 1.8 + d[1] * 2.1 + c[2],
      );
      const p = add(scale(times(d, r), 0.7 + 0.22 * b), c);
      const depth = depthIn(this.#lobes, lobe, p);
      if (depth < 0.62 && draw() < 0.85) continue;
      const isOpen = this.#clouds(p, 0.75, 0.9) < air;
      if (isOpen && (y < 0.75 || full < 0.8)) continue;
      const isStray = draw() < loose;
      const inner = smooth(1.05, 0.7, depth);
      this.#spraying({ lobe, p, d }, { b, isStray, inner });
    }
  }

  /** 3-level spherical normal transfer: lobe, bough mass, and whole crown with an upward sky-dome bias for billowing sunlit-cap vs cool-belly shading. */
  #facing({ lobe, p, d }: Spot): Vec3 {
    const mass = normalized(sub(p, lobe.m));
    const crown = normalized(sub(p, this.#middle));
    const n = along(along(scale(d, 0.18), mass, 0.48), crown, 0.34);
    return normalized([n[0], n[1] + 0.15, n[2]]);
  }

  /** How deep a place lies in the shade of the other lobes, 0 to 1. */
  #shade([x, y, z]: Vec3, own: Lobe): number {
    let most = 0;
    for (const lobe of this.#lobes) {
      if (lobe === own) continue;
      const { c, r } = lobe;
      const [dx, dy, dz] = [c[0] - x, c[1] - y, c[2] - z];
      const t = dx * SUNUP[0] + dy * SUNUP[1] + dz * SUNUP[2];
      if (t <= 0) continue;
      const qx = (dx + SUNUP[0] * -t) / r[0];
      const qy = (dy + SUNUP[1] * -t) / r[1];
      const qz = (dz + SUNUP[2] * -t) / r[2];
      const off = Math.sqrt(qx * qx + qy * qy + qz * qz);
      most = Math.max(most, smooth(1.05, 0.45, off) * smooth(0, r[1] * 0.9, t));
    }
    return most;
  }

  /** How far the drift of the second color has come at a place. */
  #drift([x, y, z]: Vec3): number {
    return noise(x * 1.1 + this.#seed, z * 1.1 + y * 1.3) * 0.35;
  }

  /** The color of a leaf there. A turning crown changes in coherent painterly drifts rather than scattered confetti. */
  #tintAt({ tint, turn }: Lobe, p: Vec3): Tint {
    const hasTurned =
      turn !== undefined &&
      this.#drift(p) * 1.35 + this.#draw() * 0.32 < turn.share;
    return hasTurned ? turn.to : (tint ?? this.#leaf);
  }

  /** Ties every spray to the nearest drawn wood by a twig, rejecting any spray too far from supported wood. */
  #isTied({ lobe, p, d }: Spot, wide: number): boolean {
    const twigs = this.#twigs;
    if (twigs === undefined) return true;
    const hit = this.#nearestWood(p);
    const isThin = lobe.full < 0.8;
    const reach = (0.36 + 0.56 * this.#spray) * (isThin ? 0.85 : 1.15);
    if (hit === undefined || hit.distSq > reach * reach) return false;
    if (!isThin && hit.distSq <= 0.0036 && wide <= 0.2) return true;
    const from = hit.node;
    const middle = mix(from, p, 0.55);
    const drop =
      this.#leaf.droop > 0.35
        ? -0.25 * Math.min(0.1, this.#leaf.droop * this.#spray)
        : 0;
    const end = raised(along(p, d, 0.42 * wide), drop);
    twigs.draw(
      curve([from, raised(middle, 0.08 * Math.sqrt(hit.distSq)), end], 3),
    );
    return true;
  }

  #light(spot: Spot, b: number): Lit {
    const { p, lobe } = spot;
    const n = this.#facing(spot);
    const sun =
      smooth(-0.52, 0.88, dot(n, SUNUP) + (b - 0.5) * 0.2) *
      (1 - 0.64 * this.#shade(p, lobe));
    const flecks = noise(
      (p[0] - (SUN[0] / SUN[1]) * p[1]) * 0.8 + this.#seed,
      (p[2] - (SUN[2] / SUN[1]) * p[1]) * 0.8,
    );
    const fleck = smooth(0.66, 0.8, flecks) * (1 - sun);
    return { n, sun, fleck, isCrisp: sun > 0.58 && this.#draw() < 0.36 };
  }

  #value({ sun, fleck, isCrisp }: Lit, { b, inner }: Asked): number {
    const crisp = isCrisp ? 0.055 : 0;
    const form =
      lerp(-0.18, 0.165, sun) +
      0.11 * fleck +
      crisp +
      0.065 * (b - 0.5) -
      0.065 * inner;
    return this.#leaf.form * form + (this.#draw() - 0.5) * 0.014;
  }

  #spraying(planned: Spot, asked: Asked): void {
    const { lobe, d } = planned;
    const { isStray } = asked;
    const draw = this.#draw;
    const lit = this.#light(planned, asked.b);
    const value = this.#value(lit, asked);
    const wide = Math.min(
      0.3,
      this.#spray * (0.75 + 0.45 * draw()) * (lit.isCrisp ? 0.78 : 1),
    );
    const isBright = lit.sun + lit.fleck + (draw() - 0.5) * 0.08 > 0.36;
    const share = isStray ? 0.5 : 1;
    const count = Math.round(this.#leaf.per * share * (0.72 + 0.56 * draw()));
    const all = { lit, value, wide, isBright, count };
    if (isStray) {
      const p = along(
        planned.p,
        d,
        Math.min(0.14, this.#spray * (0.12 + 0.18 * draw())),
      );
      if (this.#isTied({ lobe, p, d }, wide)) {
        this.#put({ lobe, p, d }, all, "stray");
      }
      return;
    }
    if (this.#isTied(planned, wide)) this.#put(planned, all, "plain");
  }

  /** What hangs out below, or alone, is what a person meets. Deeper in, dabs hold the mass together from afar. */
  #put(spot: Spot, all: Spraying, kind: "plain" | "stray"): void {
    const share = kind === "stray" || spot.d[1] < 0 ? 0.9 : 0.4;
    const isNear = this.#draw() < share * close(spot.p[1]);
    if (isNear) this.#nearSpray(spot, all);
    else this.#farSpray(spot, all, kind);
  }

  #farSpray(spot: Spot, all: Spraying, kind: Kind): void {
    const dab = all.lit.isCrisp ? 0.77 * this.#dab : this.#dab;
    this.#sprays(spot, { ...all, kind, dab });
  }

  /** Half its marks are single leaves on a twig that hangs on the wood. */
  #nearSpray(spot: Spot, all: Spraying): void {
    const { lobe, p, d } = spot;
    const { needle } = this.#leaf;
    const { lit, value, wide, isBright, count } = all;
    const quiet = Math.round(count * (needle ? 0.62 : 0.52));
    this.#sprays(
      { ...spot, p: along(p, d, -0.12 * wide) },
      {
        ...all,
        wide: Math.min(wide, 0.28),
        value: Math.max(value, DEEP),
        count: quiet,
        kind: "near",
        dab: Math.min(this.#dab, 0.058),
      },
      p,
    );
    const tint = this.#tintAt(lobe, p);
    twig(this.#of, this.#draw, budOf(tint.row, needle), {
      p,
      d,
      light: lit.n,
      wide,
      count: count - quiet,
      row: isBright ? tint.row : tint.under,
      tone: tint.tone + SOFT * value + LOW,
    });
  }

  /** The dabs of a spray. Where the crown is turning, part of them have the other color. The drift is that of `at` for the whole of it. */
  #sprays(
    { lobe, p, d }: Spot,
    { lit, value, wide, isBright, count, kind, dab }: Dabbed,
    at = p,
  ): void {
    const { tint = this.#leaf, turn } = lobe;
    const gone =
      turn === undefined ? 0 : clamp((turn.share - this.#drift(at)) / 0.65);
    for (const [own, share] of [
      [tint, 1 - gone],
      [turn?.to, gone],
    ] as const) {
      if (own === undefined || share * count < 1) continue;
      spray(this.#of, this.#draw, kind, this.#leaf, {
        p,
        d,
        light: lit.n,
        wide,
        dab,
        count: count * share,
        row: isBright ? own.row : own.under,
        tone: own.tone + value,
        hang: clamp(this.#leaf.droop * this.#spray, -0.1, 0.1),
      });
    }
  }
}

interface Spraying {
  readonly lit: Lit;
  readonly value: number;
  readonly wide: number;
  readonly isBright: boolean;
  readonly count: number;
}
interface Dabbed extends Spraying {
  readonly kind: Kind;
  readonly dab: number;
}

/** The leaves of a crown. Its mass is dabs, which the page shrinks about their own middles as the eye comes near. Twigs that hang low enough to be met there go among the climbers' leaves, which stay whole, so each leaf still touches its twig. */
export function foliage(of: Growth, crown: Crown): void {
  const { lobes, n, leaf, tips = [] } = crown;
  if (lobes.length === 0) return;
  const left = Math.max(n * 0.5, n - tips.length * leaf.per * 0.35);
  new Foliage(of, crown).paint(left, tips);
}
