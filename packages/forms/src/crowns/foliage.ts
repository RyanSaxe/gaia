// The leaves of a crown that a person can walk under.

import {
  TAU,
  type Vec3,
  add,
  along,
  dot,
  drawsFrom,
  fbm,
  lerp,
  mix,
  noise,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { about, strayed } from "../beds/chance.ts";
import { SUN, SUNUP } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { type Lobe, depthIn, over, times } from "./lobes.ts";

const SMALL = [
  MARK.birch,
  MARK.birch,
  MARK.ragged,
  MARK.birch,
  MARK.leaves,
] as const;
const BROAD = [MARK.birch, MARK.ragged, MARK.birch] as const;

interface Leaves {
  /** Half the width of a leaf and of a spray, in meters, and the leaves in a spray. */
  readonly size: number;
  readonly spray: number;
  readonly per: number;
  /** The ramps of its lit side and of its shade. */
  readonly row: number;
  readonly under: number;
  readonly tone: number;
  /** How strongly it is modeled by tone. */
  readonly form: number;
  /** The share of sprays that stray from their lobe. */
  readonly loose: number;
  /** How much of the crown is open to the sky. */
  readonly air: number;
  /** How far a spray hangs at its rim. */
  readonly droop: number;
  readonly flex: number;
  /** The share of broad dabs under the leaves of a spray, and of those laid before any spray. */
  readonly broad: number;
  readonly fill: number;
}

const LEAVES = {
  tone: 0,
  form: 1,
  loose: 0.1,
  droop: 0.15,
  flex: 0.02,
  broad: 0.12,
  fill: 0.07,
} as const;
type Usual = keyof typeof LEAVES;

/** How far down a lobe its leaves go, from -1. */
const LOW = -0.8;

/** Where the sun finds a way down through a crown, every leaf on its way is lit, high or low. */
const SLANT = [SUN[0] / SUN[1], SUN[2] / SUN[1]] as const;

/** Wood nodes already drawn in a crown, and a callback to grow one fine twig from wood into a spray. */
export interface CrownTwigs {
  readonly nodes: readonly Vec3[];
  readonly draw: (from: Vec3, to: Vec3) => void;
}

/** A crown about to be painted. */
class Crown {
  readonly #bag: Marks;
  readonly #lobes: readonly Lobe[];
  readonly #heart: Vec3;
  readonly #seed: number;
  readonly #how: Leaves;
  readonly #draw: () => number;
  readonly #twigs: CrownTwigs | undefined;

  constructor(
    bag: Marks,
    lobes: readonly Lobe[],
    heart: Vec3,
    seed: number,
    how: Leaves,
    twigs?: CrownTwigs,
  ) {
    this.#bag = bag;
    this.#lobes = lobes;
    this.#heart = heart;
    this.#seed = seed;
    this.#how = how;
    this.#draw = drawsFrom(seed);
    this.#twigs = twigs;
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
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= distSq) continue;
      distSq = d2;
      node = candidate;
    }
    return node === undefined ? undefined : { node, distSq };
  }

  #tiedSpray(p: Vec3, d: Vec3, wide: number): boolean {
    const twigs = this.#twigs;
    if (twigs === undefined) return true;
    const near = this.#nearestWood(p);
    const reach = 0.45 + 0.85 * this.#how.spray;
    if (near === undefined || near.distSq > reach * reach) return false;
    if (near.distSq > 0.01) twigs.draw(near.node, along(p, d, 0.35 * wide));
    return true;
  }

  /** How deep a point lies in the shade of the other lobes, 0 to 1. */
  #shade(at: Vec3, own: Lobe): number {
    let most = 0;
    for (const lobe of this.#lobes) {
      if (lobe === own) continue;
      const to = sub(lobe.c, at);
      const t = dot(to, SUNUP);
      if (t <= 0) continue;
      const off = over(along(to, SUNUP, -t), lobe.r);
      most = Math.max(
        most,
        smooth(1.05, 0.45, Math.sqrt(dot(off, off))) *
          smooth(0, lobe.r[1] * 0.9, t),
      );
    }
    return most;
  }

  /** The way a spray takes the light: by its place on its lobe, on its mass and on the crown. */
  #faces(lobe: Lobe, p: Vec3, d: Vec3): Vec3 {
    const byMass = along(scale(d, 0.5), normalized(sub(p, lobe.m)), 0.3);
    return along(byMass, normalized(sub(p, this.#heart)), 0.3);
  }

  /** The ramp of a spray, by how much sun it has. Two draws. */
  #ramp(sun: number): number {
    const { row, under } = this.#how;
    this.#passOver();
    return sun + (this.#draw() - 0.5) * 0.3 > 0.4 ? row : under;
  }

  /** Lets the draw go by that would decide whether a leaf is lost in mist. No crown stands in mist, but every leaf after it depends on the count. */
  #passOver(): void {
    this.#draw();
  }

  /** One spray of leaves about `at`, on the side `d` of its lobe. `lump` is the chance of the lump it belongs to. Light is decided for a whole spray, and single leaves only stray a hair from it, so a mass reads before its leaves do. */
  spray(lobe: Lobe, at: Vec3, d: Vec3, lump: number, isStray: boolean): void {
    const draw = this.#draw;
    const seed = this.#seed;
    const { tone, form, spray, per } = this.#how;
    const [x, y, z] = this.#faces(lobe, at, d);
    const n = normalized([x, y + 0.05, z]);
    const sun =
      smooth(-0.55, 0.9, dot(n, SUNUP) + (lump - 0.5) * 0.45) *
      (1 - 0.72 * this.#shade(at, lobe));
    const through = noise(
      (at[0] - SLANT[0] * at[1]) * 0.95 + seed,
      (at[2] - SLANT[1] * at[1]) * 0.95,
    );
    const fleck = smooth(0.66, 0.78, through) * (1 - sun);
    const isCrisp = sun > 0.66 && draw() < 0.3;
    const value =
      tone +
      form * (lerp(-0.22, 0.17, sun) + 0.2 * fleck + (isCrisp ? 0.055 : 0)) +
      (draw() - 0.5) * 0.035;
    const wide = Math.min(
      0.32,
      spray * (0.75 + 0.45 * draw()) * (isCrisp ? 0.78 : 1),
    );
    const row = this.#ramp(sun + fleck);
    const count = Math.round(per * (isStray ? 0.55 : 1) * (0.7 + 0.6 * draw()));
    const p = isStray
      ? along(at, d, Math.min(0.14, spray * (0.14 + 0.2 * draw())))
      : at;
    if (!this.#tiedSpray(p, d, wide)) return;
    const how = { p, d, n, value, wide, row, isCrisp };
    const under = isStray ? 0 : count * this.#how.broad;
    for (let j = 0; j < count; j++) this.#leaf(how, j < under);
  }

  #leaf(
    {
      p,
      d,
      n,
      value,
      wide,
      row,
      isCrisp,
    }: {
      readonly p: Vec3;
      readonly d: Vec3;
      readonly n: Vec3;
      readonly value: number;
      readonly wide: number;
      readonly row: number;
      readonly isCrisp: boolean;
    },
    isUnder: boolean,
  ): void {
    const draw = this.#draw;
    const { size, spray, droop, flex } = this.#how;
    const k = (isUnder ? 0.62 : 1) * wide * draw() ** 0.45;
    const a = draw() * TAU;
    const v = 1 - 2 * draw();
    const w = Math.sqrt(1 - v * v);
    const o: Vec3 = [Math.cos(a) * w * k, v * k * 0.62, Math.sin(a) * w * k];
    const rise = dot(o, SUNUP) / wide;
    const small = (): number =>
      isCrisp ? 0.62 + 0.3 * draw() : 0.7 + 0.6 * draw();
    const s = size * (isUnder ? 1.7 : small());
    const hang = Math.min(
      0.14,
      (droop * spray * (o[0] * o[0] + o[2] * o[2])) / (wide * wide),
    );
    this.#bag.add({
      p: along(
        [p[0] + o[0], p[1] + o[1] - hang, p[2] + o[2]],
        d,
        isUnder ? -0.35 * spray : 0,
      ),
      n: about(n, 0.16, draw),
      dir: [draw() - 0.5, draw() - 0.75, draw() - 0.5],
      w: s,
      h: s * 0.85,
      mark: oneOf<number>(isUnder ? BROAD : SMALL, draw),
      row,
      tone: value + (isUnder ? -0.035 : 0.06 * rise) + (draw() - 0.5) * 0.016,
      ao: 1,
      face: 0.6,
      seed: draw(),
      flex,
    });
  }

  /** Broad quiet dabs just inside a lobe, so a mass is whole before any leaf is drawn on it. */
  underpaint(lobe: Lobe, count: number): void {
    const draw = this.#draw;
    const { size, row, under, tone, form, flex } = this.#how;
    for (let i = 0; i < count; i++) {
      const y = lerp(0.95, Math.max(LOW, -0.6), (i + draw()) / count);
      const a = i * 2.39996 + draw();
      const e = Math.sqrt(1 - y * y);
      const d: Vec3 = [Math.cos(a) * e, y, Math.sin(a) * e];
      const raw = add(scale(times(d, lobe.r), 0.66 + 0.1 * draw()), lobe.c);
      const near = this.#nearestWood(raw);
      const reach = 0.4 + 0.8 * this.#how.spray;
      if (
        this.#twigs !== undefined &&
        (near === undefined || near.distSq > reach * reach)
      ) {
        continue;
      }
      const p =
        near !== undefined && near.distSq > 0.0196
          ? mix(near.node, raw, 0.14 / Math.sqrt(near.distSq))
          : raw;
      const n = normalized(this.#faces(lobe, p, d));
      const sun =
        smooth(-0.55, 0.9, dot(n, SUNUP)) * (1 - 0.72 * this.#shade(p, lobe));
      const s = size * 2.3 * (0.8 + 0.4 * draw());
      const dir = strayed(draw, 1, 1, 1);
      const mark = oneOf(BROAD, draw);
      this.#passOver();
      this.#bag.add({
        p,
        n,
        dir,
        w: s,
        h: s * 0.8,
        mark,
        row: sun > 0.45 ? row : under,
        tone: tone + form * lerp(-0.22, 0.11, sun) - 0.02,
        ao: 1,
        face: 0.7,
        seed: draw(),
        flex,
      });
    }
  }

  /** Sprays all over a lobe, but not where another covers it or where the crown lets the sky through. */
  sprays(lobe: Lobe, count: number): void {
    const draw = this.#draw;
    const seed = this.#seed;
    const { air, loose } = this.#how;
    const first = draw() * TAU;
    for (let i = 0; i < count; i++) {
      const y = lerp(1, LOW, (i + draw()) / count);
      const a = first + i * 2.39996 + (draw() - 0.5) * 0.7;
      const e = Math.sqrt(Math.max(0, 1 - y * y));
      const d: Vec3 = [Math.cos(a) * e, y, Math.sin(a) * e];
      const lump = noise(
        d[0] * 1.8 + seed * 1.7 + lobe.c[0],
        d[2] * 1.8 + d[1] * 2.1 + lobe.c[2],
      );
      const p = add(scale(times(d, lobe.r), 0.8 + 0.24 * lump), lobe.c);
      if (depthIn(this.#lobes, lobe, p) < 0.62 && draw() < 0.8) continue;
      const open = fbm(p[0] * 0.75 + seed, p[2] * 0.75 + p[1] * 0.9, 2);
      if (open < air && y < 0.75) continue;
      this.spray(lobe, p, d, lump, draw() < loose);
    }
  }
}

/** Sprays of about `n` leaves over the lobes of one crown, and one at every tip of its twigs. */
export function foliage(
  bag: Marks,
  lobes: readonly Lobe[],
  heart: Vec3,
  n: number,
  seed: number,
  asked: Omit<Leaves, Usual> & Partial<Pick<Leaves, Usual>>,
  tips: readonly (readonly [tip: Vec3, of: Lobe])[],
  twigs?: CrownTwigs,
): void {
  const how = { ...LEAVES, ...asked };
  const { per, fill } = how;
  const crown = new Crown(bag, lobes, heart, seed, how, twigs);
  const left = Math.max(n * 0.5, n - tips.length * per * 0.4);
  const whole = lobes.reduce((sum, { r }) => sum + r[0] * r[2], 0);
  for (const lobe of lobes) {
    const { r } = lobe;
    crown.underpaint(lobe, Math.round((left * fill * r[0] * r[2]) / whole));
    const share = (left * (1 - fill) * r[0] * r[2]) / whole;
    crown.sprays(lobe, Math.max(3, Math.round(share / per)));
  }
  for (const [tip, lobe] of tips) {
    crown.spray(lobe, tip, normalized(sub(tip, lobe.c)), 0.5, false);
  }
}
