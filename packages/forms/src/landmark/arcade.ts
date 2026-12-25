// The aqueduct that strides over the land: tall arches one beside the other, with the
// channel on top, somebody who keeps it, and a fall of water into a basin.

import {
  TAU,
  type Vec3,
  clamp,
  lerp,
  noise,
  oneOf,
  smooth,
  totalOf,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { planeOf } from "../bodies.ts";
import { frameAt, outOf, placeIn, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { type Bedded, garden } from "./beds.ts";
import { garland } from "./garland.ts";
import { rubble } from "./ground.ts";
import { house } from "./house.ts";
import { archway } from "./openings.ts";
import { turret } from "./round.ts";
import { type Top, brokenTop, flatOf } from "./sheet.ts";
import { type Site, at5, range, seedOf } from "./site.ts";
import { type Arch, borne, coping, imposts, pierBeds, span } from "./span.ts";
import { buttress } from "./things.ts";
import { plant } from "./trees.ts";
import type { Wall } from "./walls.ts";
import { cascade, fountain } from "./water.ts";

/** Where its keeper lives: over the middle arch, in the tower at its end, or both. */
const PLANS = ["gate", "tower", "both"] as const;

/** An arch with its foot on the walk between two tiers. */
type Upper = Arch & { readonly v: number };

class Arcade {
  readonly #site: Site;
  readonly #draw: Draw;
  readonly #n: number;
  readonly #bay: number;
  readonly #high: number;
  readonly #deep: number;
  readonly #plan: (typeof PLANS)[number];
  readonly #isDouble: boolean;
  readonly #seed: number;
  readonly #side: Side;
  readonly #wide: number;
  /** How high the lower arches go, and how wide a pier is. */
  readonly #low: number;
  readonly #pier: number;
  /** The number of the bay in the middle. */
  readonly #heart: number;
  /** Where the piers stand, and the middles between them. No two bays were ever set out quite alike. */
  readonly #piers: readonly number[];
  readonly #middles: readonly number[];
  readonly #arches: Arch[] = [];
  /** One arch of the upper row that was bricked up long ago. */
  readonly #patch: Upper | undefined;
  /** The bay that broke first, or would. */
  readonly #lost: number;
  readonly #broken: Top | undefined;

  constructor(site: Site) {
    const { rank, isSlender } = site;
    const draw = site.draws("shape");
    this.#site = site;
    this.#draw = draw;
    this.#n = at5([2, 3, 4, 5, 6], rank);
    this.#bay = at5([2.5, 3.1, 4, 4.8, 5.5], rank) * (isSlender ? 0.9 : 1.06);
    this.#high =
      at5([3.8, 6, 8.6, 12.6, 17], rank) *
      (isSlender ? 1.12 : 0.94) *
      range(draw, 0.95, 1.06);
    this.#deep = at5([1, 1.25, 1.55, 1.95, 2.4], rank);
    const design = site.design();
    this.#plan = rank < 2 ? "tower" : oneOf(PLANS, design);
    this.#isDouble = design() < at5([0, 0, 0.4, 1, 1], rank);
    this.#seed = seedOf(draw);
    this.#side = draw() < 0.5 ? -1 : 1;
    const n = this.#n;
    this.#wide = n * this.#bay + 1.6;
    this.#low = this.#high - 0.8 - rank * 0.12;
    if (this.#isDouble) this.#low = this.#high * 0.6;
    this.#pier = this.#bay * (isSlender ? 0.24 : 0.31);
    // Of an even number of bays either of the two in the middle may be it.
    this.#heart = Math.floor((this.#side < 0 ? n : n - 1) / 2);
    this.#piers = this.#pierPlaces();
    this.#middles = this.#piers
      .slice(1)
      .map((x, i) => ((this.#piers[i] as number) + x) / 2);
    this.#patch = this.#setOut();
    this.#lost = this.#side > 0 ? n - 2 : 1;
    this.#broken = this.#brokenAs();
  }

  #pierPlaces(): number[] {
    const n = this.#n;
    const wides = Array.from({ length: n }, (_, i) => {
      const own = range(this.#draw, 0.86, 1.14);
      return own * (this.#plan !== "tower" && i === this.#heart ? 1.32 : 1);
    });
    const sum = totalOf(wides);
    const out = [(-n * this.#bay) / 2];
    for (const w of wides) {
      out.push((out.at(-1) as number) + (w * n * this.#bay) / sum);
    }
    return out;
  }

  /** Sets out the arches, and gives back the one that is bricked up. */
  #setOut(): Upper | undefined {
    const patched = [
      Math.floor(this.#draw() * this.#n),
      Math.floor(this.#draw() * 3),
    ] as const;
    let patch: Upper | undefined;
    for (const [i, x] of this.#middles.entries()) {
      const wide = this.#bayAt(i);
      this.#arches.push({ x, w: wide - this.#pier, h: this.#low });
      for (const k of this.#isDouble ? [-1, 0, 1] : []) {
        const arch = {
          x: x + (k * wide) / 3,
          w: (wide / 3) * 0.66,
          h: this.#high - 0.75,
          v: this.#low + 0.85,
        };
        if (i === patched[0] && k + 1 === patched[1]) patch = arch;
        else this.#arches.push(arch);
      }
    }
    return patch;
  }

  #bayAt(i: number): number {
    return (this.#piers[i + 1] as number) - (this.#piers[i] as number);
  }

  #middle(i: number): number {
    return this.#middles[i] as number;
  }

  /** Where the breach is, as a share of its length. */
  get #gap(): number {
    return this.#middle(this.#lost) / this.#wide + 0.5;
  }

  #brokenAs(): Top | undefined {
    const { isRuined, isFailing } = this.#site;
    const wide = this.#wide;
    const gap = this.#gap;
    const bay = this.#bay;
    if (isRuined) {
      const fallen = this.#fallen();
      const open: Top = (t) =>
        Math.abs(t - gap) * wide < bay * 0.42 ? -2 : fallen(t);
      return borne(open, this.#arches, wide);
    }
    if (!isFailing) return undefined;
    // Over one arch the top has come down, and people have shored up what is left.
    const high = this.#high;
    const least = this.#isDouble ? this.#low + 0.5 : high - 0.5;
    const slumped: Top = (t) => {
      const d = Math.abs(t - gap) * wide;
      if (d > bay * 0.62) return high + 0.4;
      const step = noise(Math.floor(t * wide * 1.6), this.#seed) - 0.5;
      const k = smooth(bay * 0.12, bay * 0.6, d + step * bay * 0.4);
      return lerp(least, high - 0.1, k);
    };
    return borne(slumped, this.#arches, wide);
  }

  /** How high a ruin still stands. Two tiers break tier by tier: a small arch stands whole beside a neighbor, or it is gone down to the walk below it. */
  #fallen(): Top {
    const n = this.#n;
    const wide = this.#wide;
    const high = this.#high;
    const low = this.#low;
    const seed = this.#seed;
    const whole = flatOf(
      frameAt(0, 0, this.#deep / 2, 0),
      wide,
      -3.5,
      high,
      seed,
    );
    const least = this.#isDouble ? high * 0.62 : low + 0.55;
    const rough = brokenTop(whole, seed, least, high * 1.04, {
      breach: this.#gap,
      wide: (n > 3 ? 0.66 : 0.4) / n,
      block: 1.1,
    });
    if (!this.#isDouble) return rough;
    const isWhole = (x: number): boolean =>
      Math.abs(x) < wide / 2 - 0.8 && rough(x / wide + 0.5) > high * 0.8;
    return (t) => {
      const x = (t - 0.5) * wide;
      const next = this.#piers.findIndex((e) => e > x);
      const i = clamp(next - 1, 0, n - 1);
      const from = this.#piers[i] as number;
      const third = this.#bayAt(i) / 3;
      const k = clamp(Math.floor((x - from) / third), 0, 2);
      const c = from + (k + 0.5) * third;
      if (isWhole(c) && (isWhole(c - third) || isWhole(c + third))) {
        return high + 0.4;
      }
      return Math.min(
        rough(t),
        low + 0.45 + 0.5 * noise(Math.floor(x * 1.5), seed),
      );
    };
  }

  /** Whether the wall still stands at a place, up to a height. */
  #isWhole(x: number, y: number): boolean {
    const broken = this.#broken;
    if (broken === undefined) return true;
    const heights = [-0.25, 0, 0.25].map((e) =>
      broken(clamp((x + e) / this.#wide + 0.5)),
    );
    return Math.min(...heights) > y + 0.2;
  }

  build(): number {
    const site = this.#site;
    const { rank } = site;
    const deep = this.#deep;
    const wall = span(site, {
      wide: this.#wide,
      high: this.#high,
      deep,
      arches: this.#arches,
      seed: this.#seed,
      broken: this.#broken,
      ledges: [this.#high, this.#low + 0.4],
      taken: rank >= 2 ? this.#takenByProps : undefined,
      per: 260 - rank * 30,
      leaf: 0.08 + rank * 0.007,
    });
    this.#stonework(site.draws("stone"));
    this.#channel();
    const draw = site.draws("end");
    this.#keeper(draw);
    const reach = this.#water(wall, draw);
    this.#foot(draw);
    return deep / 2 + 2 * reach + 2.4;
  }

  /** Meters to the buttresses that stand before the piers. */
  readonly #takenByProps = (t: number, v: number): number => {
    if (v > this.#low * 0.95) return 9;
    const x = (t - 0.5) * this.#wide;
    const near = Math.min(...this.#piers.map((pier) => Math.abs(x - pier)));
    return near - this.#pier * 0.31 - 0.15;
  };

  /** What stands out from its walls: copings, imposts, props, and the timber under a tired arch. */
  #stonework(draw: Draw): void {
    const site = this.#site;
    const wide = this.#wide;
    const deep = this.#deep;
    const low = this.#low;
    const broken = this.#broken;
    const top = {
      y: (): number => this.#high,
      h: 0.34,
      w: 0.36,
      out: 0.1,
      broken,
    };
    coping(site, wide, deep, top, draw);
    if (this.#isDouble) {
      const walk = {
        y: (): number => low + 0.42,
        h: 0.26,
        w: 0.34,
        out: 0.14,
        broken,
      };
      coping(site, wide, deep, walk, draw);
    }
    for (const [i, x] of this.#piers.entries()) this.#pierAt(x, i, draw);
    const patch = this.#patch;
    if (patch !== undefined && this.#isWhole(patch.x, patch.h)) {
      this.#brickUp(patch, draw);
    }
    if (site.isFailing) this.#shore(draw);
  }

  #pierAt(x: number, i: number, draw: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const deep = this.#deep;
    const pier = this.#pier;
    const y = this.#low - (this.#bay - pier) / 2;
    const isInner = i % this.#n > 0;
    if (this.#isWhole(x, y)) {
      imposts(site, [x, y], isInner ? pier : pier * 0.75, deep, draw);
    }
    site.solids.push({
      at: [x, y / 2, 0],
      half: [pier / 2 + 0.1, y / 2, deep / 2 + 0.1],
      turn: 0,
    });
    if (rank < 2 || !isInner || !this.#isWhole(x, y * 0.7)) return;
    for (const turn of [0, Math.PI]) {
      const at = within(
        frameAt(x, 0, 0, turn),
        frameAt(0, 0, deep / 2 - 0.1, 0),
      );
      buttress(site, at, {
        h: y * range(draw, 0.72, 0.9),
        w: pier * 0.62,
        deep: 0.55 + rank * 0.12,
        foot: -3.5,
        seed: this.#seed + i,
      });
    }
  }

  #brickUp({ x, w, h, v }: Upper, draw: Draw): void {
    const site = this.#site;
    const deep = this.#deep;
    const high = h - v;
    for (const [z, turn] of [
      [deep / 2, 0],
      [-deep / 2, Math.PI],
    ] as const) {
      const frame = frameAt(x, v, z, turn);
      const gap = { w, h: high, isArched: true };
      const ring = { hasJambs: false, wide: 0.3, deep: 0.3, out: 0.06 };
      archway(site, frame, gap, draw, ring);
      for (let y = 0.1; y < high - w * 0.4; y += 0.16) {
        const off = (Math.round(y / 0.16) % 2) * 0.14;
        for (let u = -w / 2 + 0.1; u < w / 2; u += 0.3) {
          site.paint.bags.solids.add({
            p: placeIn(frame, u + off, y, 0.05),
            n: outOf(frame),
            dir: [1, 0, 0],
            w: 0.135,
            h: 0.2,
            mark: MARK.flat,
            row: R.clay,
            tone: 0.1 + wobble(draw, 0.08),
            face: 0,
            lift: 0.01,
            seed: draw(),
          });
        }
      }
    }
  }

  /** Timber set up under a tired arch: posts, a beam at the springing, and braces up to the curve. */
  #shore(draw: Draw): void {
    const deep = this.#deep;
    const w = this.#bayAt(this.#lost) - this.#pier;
    const y = this.#low - w / 2 - 0.1;
    const joiner = this.#site.joiner(
      frameAt(this.#middle(this.#lost), 0, 0, 0),
    );
    const beam = (a: Vec3, b: Vec3, wide: number, tone: number): void =>
      joiner.bar(a, b, wide, R.timber, tone);
    for (const z of [-deep * 0.36, deep * 0.36]) {
      for (const e of [-0.42, -0.14, 0.14, 0.42]) {
        const tone = -0.02 + wobble(draw, 0.06);
        beam([e * w * 1.04, -0.6, z], [e * w, y, z], 0.24, tone);
      }
      beam([-w * 0.47, y, z], [w * 0.47, y + 0.04, z], 0.26, 0.03);
      beam([-w * 0.42, 0.3, z], [-w * 0.14, y * 0.8, z], 0.15, -0.03);
      beam([w * 0.42, 0.3, z], [w * 0.14, y * 0.8, z], 0.15, -0.03);
      for (let i = 0; i < 7; i++) {
        const a = (0.1 + (0.8 * i) / 6) * Math.PI;
        const top: Vec3 = [
          Math.cos(a) * w * 0.47,
          y + Math.sin(a) * w * 0.47,
          z,
        ];
        beam([Math.cos(a) * w * 0.12, y, z], top, 0.16, wobble(draw, 0.06));
      }
    }
    for (let i = 0; i < 9; i++) {
      const a = (0.06 + (0.88 * i) / 8) * Math.PI;
      const x = Math.cos(a) * w * 0.475;
      const up = y + Math.sin(a) * w * 0.475;
      const tone = 0.02 + wobble(draw, 0.08);
      beam([x, up, -deep * 0.46], [x, up, deep * 0.46], 0.17, tone);
    }
  }

  /** The channel and the water in it, and what hangs from its edges. */
  #channel(): void {
    const site = this.#site;
    if (site.isRuined) return;
    const wide = this.#wide;
    const high = this.#high;
    const deep = this.#deep;
    const long = wide - 0.3;
    for (let i = 0; i < 24; i++) {
      const x = ((i + 0.5) / 24 - 0.5) * long;
      if (!this.#isWhole(x, high - 0.4)) continue;
      const water = planeOf(long / 24, deep * 0.62)
        .turnedX(-Math.PI / 2)
        .shifted(x, high + 0.2, 0);
      const row = site.isFailing ? R.moss : R.water;
      site.joiner().add(water, row, site.isFailing ? -0.2 : 0.05);
    }
    const isUp = (t: number): boolean =>
      this.#isWhole((t - 0.5) * wide, high - 0.4);
    // Only where the wall still stands under it, stretch by stretch.
    for (const s of SIDES) {
      const z = s * (deep / 2 + 0.08);
      for (let i = 0; i < 49; i++) {
        const [a, b] = [i / 49, (i + 1) / 49];
        if (!isUp(a) || !isUp(b)) continue;
        const line = [a, b].map((t): Vec3 => [(t - 0.5) * wide, high + 0.3, z]);
        const drift = this.#seed + 8 + s;
        const own = drift + Math.round((a - 0.5) * wide * 7);
        garland(site, line, own, {
          drift,
          per: 90,
          drop: 1.1,
          bare: lerp(0.56, 0.34, site.wild),
          wide: 0.25,
          size: 0.08,
        });
      }
    }
  }

  /** Whoever looks after it lives in a house that rides on the widest arch, or in a water tower at one end. */
  #keeper(draw: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const high = this.#high;
    if (this.#plan !== "tower" && !site.isRuined) this.#gateHouse(draw);
    if (rank === 0 || this.#plan === "gate") return;
    const at = frameAt(this.#side * (this.#wide / 2 + 0.2), 0, 0, 0);
    turret(site, at, draw, {
      radius: this.#deep * 0.82 + 0.3,
      tall: high + 1 + rank * 0.45,
      seed: this.#seed + 20,
      shape: oneOf(["witch", "dome", "cone"] as const, draw),
      steep: range(draw, 1.3, 2.2),
      ivy: 0.34,
      foot: -3.5,
    });
  }

  /** It leans out over both sides on struts. */
  #gateHouse(draw: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const deep = this.#deep;
    const w = Math.min(4.6, this.#bayAt(this.#heart) * 0.92);
    const l = deep + 1.3 + rank * 0.2;
    const at = this.#middle(this.#heart);
    const frame = frameAt(at, this.#high + 0.1, 0, 0);
    house(site, frame, {
      w,
      l,
      h: 2.3 + (rank > 2 && draw() < 0.6 ? 2.2 : 0),
      rise: w * range(draw, 0.7, 1),
      seed: this.#seed + 45,
      foot: -0.35,
      isTimbered: draw() < 0.6,
      ivy: 0.2,
      lit: 0.8,
      hasChimney: draw() < 0.7,
    });
    const joiner = site.joiner(frame);
    for (const s of SIDES) {
      for (const e of [-0.42, 0, 0.42]) {
        const foot: Vec3 = [e * w, -1.15, s * (deep / 2 - 0.02)];
        const top: Vec3 = [e * w, -0.34, s * (l / 2 - 0.1)];
        joiner.bar(foot, top, 0.16, R.timber, -0.05);
      }
    }
    const line = [
      placeIn(frame, -w / 2, -0.2, l / 2 + 0.02),
      placeIn(frame, w / 2, -0.2, l / 2 + 0.02),
    ];
    const how = { per: 150, drop: 1.4, bare: 0.4, wide: 0.24 };
    garland(site, line, this.#seed + 46, how);
  }

  /** It gives its water away under one arch: a long fall from the channel into a basin. Gives back the radius of the basin. */
  #water({ clear }: Wall, draw: Draw): number {
    const site = this.#site;
    const { rank } = site;
    const deep = this.#deep;
    const heart = this.#heart;
    const under = this.#plan === "tower" ? heart : heart - this.#side;
    const x = this.#middle(under);
    const radius = 1.1 + rank * 0.28;
    const z = deep / 2 + radius * 0.72 + 0.3;
    const isFed = site.care > 1 && rank > 0;
    fountain(site, frameAt(x, 0, z, 0), {
      radius,
      seed: this.#seed + 30,
      isDry: site.care < 2,
      isFed,
    });
    const many = 9 + rank * 2;
    const spots = Array.from({ length: many }, (_, i): Bedded => {
      const a = (i / many) * TAU;
      const d = radius + 0.55;
      return {
        x: x + Math.sin(a) * d,
        z: z + Math.cos(a) * d,
        back: 0.15 + 0.5 * draw(),
      };
    }).filter((spot) => Math.abs(spot.x - x) > radius * 0.5);
    garden(site, spots, draw);
    if (!isFed) return radius;
    cascade(site, frameAt(x, 0, deep / 2, 0), {
      high: this.#high + 0.1,
      wide: 0.3 + 0.07 * rank,
      radius,
      seed: this.#seed + 31,
      hasWall: (off, y) =>
        clear !== undefined && clear((x + off) / this.#wide + 0.5, y) > 0.1,
    });
    return radius;
  }

  /** What stands and grows on the ground about it. */
  #foot(draw: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const side = this.#side;
    const deep = this.#deep;
    if (rank >= 2 && this.#plan === "tower") {
      const end = side * (this.#wide / 2 + 0.2);
      const x = end + side * (deep * 0.82 + 1.9 + rank * 0.12);
      house(site, frameAt(x, 0, 0.5, -side * 0.22), {
        w: 3 + rank * 0.25,
        l: 3.6 + rank * 0.3,
        h: 2.4,
        rise: 2.5,
        seed: this.#seed + 40,
        hasDoor: true,
        isTimbered: draw() < 0.5,
        foot: -3,
      });
    }
    pierBeds(site, this.#piers, { pier: this.#pier, deep, out: 1.1 });
    for (let i = 0; i < Math.max(1, rank); i++) {
      const x = -side * this.#wide * (0.5 - 0.27 * i);
      plant(site, draw, {
        x: x + range(draw, -0.5, 0.5),
        z: -deep / 2 - range(draw, 2, 3.4),
        kind: oneOf(["lime", "oak", "poplar"] as const, draw),
        scale: 0.4 + rank * 0.09,
        leaves: 4000 + rank * 1800,
      });
    }
    if (site.decay <= 0.5) return;
    const many = (site.isRuined ? 18 : 5) + rank * 6;
    rubble(
      site,
      site.draws("rubble"),
      many,
      (own) => [
        (this.#gap - 0.5) * this.#wide + (own() - 0.5) * this.#bay * 1.5,
        (own() - 0.5) * (deep + 3.5),
      ],
      { size: 0.7 + rank * 0.08 },
    );
  }
}

/** Raises an aqueduct, and says how far before its middle one arrives. */
export const arcade = (site: Site): number => new Arcade(site).build();
