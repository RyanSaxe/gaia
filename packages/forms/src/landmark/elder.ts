// The ancient tree people live in: a door between its roots, windows up its trunk, a
// stair, and houses in its boughs.

import {
  TAU,
  type Vec3,
  fbm,
  lerp,
  mix,
  add,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import {
  type BoughLine,
  type Mass,
  type Plan,
  crownTree,
} from "../crowns/index.ts";
import { pointOn } from "../lines.ts";
import { frameAt, placeIn, wayIn, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { vertexOf } from "../mesh.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { scatter } from "../scatter.ts";
import { polar } from "../shrub/growing.ts";
import { Surface, gridOf } from "../surface.ts";
import type { Matrix4 } from "../three.ts";
import { footBeds, ledgeBush } from "./beds.ts";
import { garland } from "./garland.ts";
import { rubble, steps } from "./ground.ts";
import { type Grown, hollow } from "./hollow.ts";
import { house } from "./house.ts";
import { ivy } from "./ivy.ts";
import { type Gap, door, glaze, hangingLantern } from "./openings.ts";
import { balcony } from "./round.ts";
import { type Site, at5, range, seedOf } from "./site.ts";
import { levelAt, thinBark } from "./trees.ts";

/** How thick its bole is, for a size of 1. */
const GIRTH = 1.12;

/** An oak of a thousand years: a bole as thick as a room, great limbs that leave it low, and a crown in many storeys. */
function planOf(draw: Draw): Plan {
  const first = draw() * TAU;
  const upper = Array.from({ length: 4 }, (_, i): Mass => ({
    c: polar(first + i * 1.6 + 0.6, 1.9 + 0.5 * draw(), 7 + 0.4 * draw()),
    r: [1.8, 1.15],
    t: 0.74 + 0.05 * i,
  }));
  const lower = Array.from({ length: 7 }, (_, i): Mass => ({
    c: polar(
      first + (i * TAU) / 7 + wobble(draw, 0.4),
      3.3 + 1.2 * draw(),
      lerp(5.6, 4.3, ((i * 3) % 7) / 6) + 0.3 * draw(),
    ),
    r: [1.6 + 0.35 * draw(), 0.95 + 0.2 * draw()],
    t: 0.44 + 0.05 * (i % 4),
  }));
  return {
    stem: [
      [0, 0, 0],
      [0.12, 1.2, 0.04],
      [-0.1, 2.6, 0.05],
      [0.12, 4.4, 0.05],
      [0.1, 7.6, 0],
    ],
    girth: GIRTH,
    roots: 0.95,
    masses: [{ c: [0.2, 8.4, 0], r: [2, 1.35], t: 0.98 }, ...upper, ...lower],
    lift: 0.22,
    lobes: 5,
  };
}

/** The bole of a tree as it has grown, for whatever is built against it. */
class Bole {
  readonly #of: readonly number[];
  readonly #girth: number;
  readonly #band: number;
  /** The corners near the stem, by the band of height they lie in. */
  readonly #rows = new Map<number, number[]>();

  constructor(positions: readonly number[], size: number) {
    this.#of = positions;
    this.#girth = GIRTH * size;
    this.#band = 0.3 * size;
    for (let i = 0; i < positions.length / 3; i++) {
      const [x, y, z] = this.place(i);
      if (Math.hypot(x, z) >= this.#girth * 1.9) continue;
      const row = Math.floor(y / this.#band);
      const had = this.#rows.get(row);
      if (had === undefined) this.#rows.set(row, [i]);
      else had.push(i);
    }
  }

  place(i: number): Vec3 {
    return vertexOf(this.#of, i);
  }

  /** How far it reaches at an angle and a height, within `wide` radians to either side. */
  reach(a: number, y: number, wide = 0.22): number {
    const row = Math.floor(y / this.#band);
    const near = [-1, 0, 1].flatMap((k) => this.#rows.get(row + k) ?? []);
    let most = this.#girth * 0.7;
    for (const i of near) {
      const [x, up, z] = this.place(i);
      if (Math.abs(up - y) > this.#band) continue;
      const d = Math.hypot(x, z);
      if (d > this.#girth * 1.9 || d < most) continue;
      const off = ((Math.atan2(x, z) - a + 9.42478) % TAU) - Math.PI;
      if (Math.abs(off) < wide) most = d;
    }
    return most;
  }

  /** Every `nth` corner, if it lies where it is asked. */
  corners(nth: number, isIn: (p: Vec3) => boolean): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.#of.length / 3; i += nth) {
      if (isIn(this.place(i))) out.push(i);
    }
    return out;
  }
}

class Elder {
  readonly #site: Site;
  readonly #size: number;
  readonly #high: number;
  readonly #seed: number;
  readonly #side: Side;
  readonly #girth: number;
  readonly #boughs: BoughLine[] = [];
  readonly #bole: Bole;
  readonly #draw: Draw;

  constructor(site: Site, { size, high, seed, side }: Grown) {
    this.#site = site;
    this.#size = size;
    this.#high = high;
    this.#seed = seed;
    this.#side = side;
    this.#girth = GIRTH * size;
    this.#bole = this.#grown();
    this.#draw = site.draws("dress");
  }

  #grown(): Bole {
    const site = this.#site;
    const { rank, care } = site;
    const leaves = at5([20_000, 34_000, 56_000, 84_000, 125_000], rank);
    const tree = crownTree(
      this.#seed,
      levelAt(0),
      {
        x: 0,
        z: 0,
        kind: planOf,
        scale: this.#size,
        leaves: leaves * at5([0, 0.42, 0.75, 1, 1], care),
        size: 0.062 * this.#size ** 0.55,
        row: R.oak,
        boughs: this.#boughs,
      },
      site.parts,
    );
    const most = at5([9000, 13_000, 19_000, 28_000, 42_000], rank);
    thinBark(tree.bags.solids, most, (share) => share ** -0.28);
    site.more.push(tree);
    return new Bole(tree.wood.positions, this.#size);
  }

  /** A frame on the bole that looks out from it, `out` meters before the bark. */
  #on(a: number, y: number, out = 0, at = y): Matrix4 {
    const d = this.#bole.reach(a, at) + out;
    return frameAt(Math.sin(a) * d, y, Math.cos(a) * d, a);
  }

  build(): number {
    const site = this.#site;
    const { rank } = site;
    const seed = this.#seed;
    const size = this.#size;
    const bole = this.#bole;
    const draw = this.#draw;
    site.post(0, 0, this.#girth * 1.3, this.#high * 0.5);
    this.#roots();
    this.#ivy();
    const wide = at5([0.75, 0.9, 1.05, 1.25, 1.5], rank);
    const high = at5([1.5, 1.8, 2.05, 2.4, 2.9], rank);
    // The porch is built out from the trunk, so the round of the tree never swallows the door.
    const before = bole.reach(0, high * 0.5, 0.3) + 0.12;
    const front = frameAt(0, 0.12, before, 0);
    porch(site, front, wide, high, seed, draw);
    const boughs = bole
      .corners(
        7,
        ([x, y, z]) =>
          Math.hypot(x, z) > this.#girth * 1.9 &&
          y > size * 2.8 &&
          y < size * 5.4,
      )
      .map((i) => bole.place(i));
    this.#windows();
    if (rank >= 1) this.#stair(size * (rank >= 2 ? 2.35 : 1.7));
    if (rank >= 2) this.#nests();
    if (site.care > 1) this.#lamps();
    if (site.isThriving && rank > 0) this.#swing(boughs);
    this.#tufts();
    const foot = within(front, frameAt(0, -0.12, 0.62, 0));
    steps(site, foot, { wide: wide + 0.9, rise: 0.3, seed, land: 0.4 });
    const beds = { n: 11 + rank * 3, clear: 0.5, size: 1.1 };
    footBeds(site, site.draws("beds"), bole.reach(1, 0.4, 3.1) * 1.02, beds);
    if (site.isFailing) {
      rubble(
        site,
        site.draws("rubble"),
        4 + rank * 2,
        (own) => {
          const a = 2 + own() * 2;
          const d = this.#girth * 2 + own() * size * 1.6;
          return [Math.sin(a) * d, Math.cos(a) * d];
        },
        { size: 0.6 },
      );
    }
    return bole.reach(0, 1, 0.3) + 2.4;
  }

  /** Small shrubs that have seeded themselves in its bark. */
  #tufts(): void {
    const { rank, wild } = this.#site;
    const size = this.#size;
    const draw = this.#draw;
    for (const y of wild > 0.4 ? [2.2, 3.4] : [3]) {
      for (let i = 0; i < 3 + rank; i++) {
        const on = this.#on(draw() * TAU, size * y);
        const row = draw() < 0.5 ? R.moss : R.leaf;
        const p = placeIn(on, 0, 0, 0);
        const own = this.#seed + i + y * 10;
        ledgeBush(this.#site, p, 0.18 * size ** 0.6, own, { n: 160, row });
      }
    }
  }

  /** Its roots go on down into the earth, so a slope never shows a cut foot. */
  #roots(): void {
    const site = this.#site;
    const toes = Array.from({ length: 41 }, (_, i) =>
      this.#bole.reach(((i % 40) / 40) * TAU, 0.1, 0.12),
    );
    const roots = gridOf(
      (u, v) => {
        const a = u * TAU;
        const i = Math.min(39, Math.floor(u * 40));
        const toe = lerp(toes[i] as number, toes[i + 1] as number, u * 40 - i);
        const d = toe * (0.97 + 0.3 * v);
        return [Math.sin(a) * d, lerp(0.12, -2.6, v), Math.cos(a) * d];
      },
      60,
      7,
    );
    site.paint.wood.add(roots, R.bark, -0.12);
    scatter(roots, 26, this.#seed + 71, (p, n, draw) =>
      site.paint.bags.solids.add({
        p,
        n,
        dir: [wobble(draw, 0.3), 1, wobble(draw, 0.3)],
        w: 0.12 + 0.24 * draw(),
        h: 0.02 + 0.04 * draw(),
        mark: MARK.streak,
        row: draw() < 0.35 ? R.moss : R.bark,
        tone: -0.14 + wobble(draw, 0.14),
        face: 0,
        lift: 0.01,
        seed: draw(),
      }),
    );
  }

  /** Ivy in a few wandering tongues up the bole, away from the door. */
  #ivy(): void {
    const { rank, wild } = this.#site;
    const seed = this.#seed;
    const tall = this.#size * 3.6;
    const corners = this.#bole
      .corners(3, ([x, y, z]) => y < tall && Math.hypot(x, z) < this.#girth * 2)
      .flatMap((i) => [i, i + 1, i + 2]);
    const trunk = Surface.of(
      corners.map((i) => this.#bole.place(i)),
      corners.map((_, i) => i),
    );
    ivy(this.#site, trunk, {
      per: 460 - rank * 60,
      seed,
      size: (0.066 + rank * 0.008) * 0.92,
      thick: 0.1,
      cover: ([x, y, z]) => {
        const a = Math.atan2(x, z);
        const u = y / tall;
        const tongue = fbm(
          Math.cos(a) * 1.5 + seed,
          Math.sin(a) * 1.5 + u * 0.7,
          2,
        );
        const much =
          0.2 +
          0.5 * wild +
          1.5 * (tongue - 0.42) +
          0.3 * (0.4 - u) +
          0.7 * (noise(a * 4 + seed, y * 1.6) - 0.5) * 0.6;
        return Math.min(much, 0.3 + Math.abs(a) * 0.9);
      },
    });
  }

  #windows(): void {
    const { rank } = this.#site;
    const size = this.#size;
    const draw = this.#draw;
    const low = 1.35 * Math.max(1, size * 0.7);
    const fork = size * 3.1;
    const n = at5([1, 3, 5, 8, 12], rank);
    const w = 0.42 + 0.05 * rank;
    for (let i = 0; i < n; i++) {
      const a = this.#side * (0.62 + i * 1.12);
      const y = lerp(low, fork * 0.98, n === 1 ? 0.4 : i / (n - 1));
      const frame = this.#on(a, y, 0.05, y + 0.4);
      const isLit = draw() < 0.62;
      const gap = { w, h: w * 1.75, isArched: true };
      nook(this.#site, frame, gap, isLit, draw);
    }
  }

  /** Planks set into the trunk, winding up it, with a rope from post to post. */
  #stair(high: number): void {
    const site = this.#site;
    const draw = this.#draw;
    const n = Math.round(high / 0.23);
    const girth = this.#bole.reach(0, high * 0.6, 3.1);
    const turn = (0.62 * n) / Math.max(0.8, girth + 0.4) / 1.55;
    let last: Vec3 | undefined;
    for (let i = 1; i < n; i++) {
      if (draw() < site.decay * 0.4) {
        last = undefined;
        continue;
      }
      const a = this.#side * (0.72 + (turn * i) / n);
      const y = (i * high) / n;
      const d = this.#bole.reach(a, y, 0.12);
      const frame = frameAt(Math.sin(a) * d, y, Math.cos(a) * d, a);
      const joiner = site.joiner(frame);
      const tone = 0.06 + wobble(draw, 0.1);
      joiner.box([0, 0, 0.36], [0.4, 0.07, 0.95], R.timber, tone);
      joiner.bar([0, -0.45, 0], [0, -0.05, 0.62], 0.08, R.timber, -0.04);
      if (i % 3 > 0) continue;
      joiner.box([0, 0.45, 0.78], [0.07, 0.9, 0.07], R.timber, 0.05);
      const p = placeIn(frame, 0, 0.88, 0.78);
      if (last !== undefined) {
        const middle = add(mix(last, p, 0.5), [0, -0.09, 0]);
        site.joiner().bar(last, middle, 0.035, R.ochre, -0.05);
        site.joiner().bar(middle, p, 0.035, R.ochre, -0.05);
      }
      last = p;
    }
  }

  /** Decks in the fork, each with a small house leaning on the tree. */
  #nests(): void {
    const site = this.#site;
    const { rank } = site;
    const draw = site.draws("nests");
    const many = at5([0, 0, 1, 2, 3], rank);
    for (let i = 0; i < many; i++) {
      const y = this.#size * ([2.35, 3.25, 4.35][i] as number);
      const usual = [1.2, -1.5, 2.9][i] as number;
      const a = this.#side * usual + range(draw, -0.15, 0.15);
      const inner = this.#girth * ([0.92, 0.84, 0.62][i] as number);
      const w = at5([0, 0, 1.9, 2.2, 2.6], rank) * (i === 2 ? 0.85 : 1);
      const l = w * 0.95;
      balcony(site, frameAt(0, y, 0, 0), inner, inner + w * 0.8, draw);
      const out = inner + l * 0.36;
      const frame = frameAt(Math.sin(a) * out, y, Math.cos(a) * out, a);
      house(site, frame, {
        w,
        l,
        h: 2.2,
        rise: w * range(draw, 0.75, 1),
        seed: this.#seed + 40 + i,
        foot: 0,
        isPlastered: draw() < 0.65,
        isTimbered: draw() < 0.6,
        hasChimney: draw() < 0.7,
        over: 0.28,
        ivy: 0.1,
        lit: 0.8,
        green: 0.42,
        hasAttic: false,
        hasBack: false,
      });
      const joiner = site.joiner(frame);
      for (const x of [-0.42, 0.42]) {
        const foot: Vec3 = [x * w, -w * 0.75, -l * 0.3];
        joiner.bar(foot, [x * w, -0.05, l * 0.45], 0.16, R.timber, -0.05);
      }
    }
  }

  /** Lamps hanging directly from emitted primary oak boughs on stout cords. */
  #lamps(): void {
    const site = this.#site;
    const draw = site.draws("lamps");
    const minOut = this.#girth * 1.45;
    const minY = Math.max(2.9, this.#size * 2.4);
    const maxY = this.#size * 6.4;
    const anchors: readonly { readonly at: Vec3; readonly radius: number }[] =
      this.#boughs.flatMap((bough) => {
        const found: { readonly at: Vec3; readonly radius: number }[] = [];
        for (const t of [0.3, 0.42, 0.54, 0.66]) {
          const at = pointOn(bough.line, t);
          const radius = bough.radiusAt(t);
          if (
            radius >= 0.1 &&
            Math.hypot(at[0], at[2]) >= minOut &&
            at[1] >= minY &&
            at[1] <= maxY
          ) {
            found.push({ at, radius });
          }
        }
        return found;
      });
    if (anchors.length === 0) return;
    const placed: Vec3[] = [];
    const wanted = 2 + site.rank * 2;
    for (
      let attempt = 0;
      attempt < wanted * 4 && placed.length < wanted;
      attempt++
    ) {
      const {
        at: [x, high, z],
        radius,
      } = oneOf(anchors, draw);
      if (placed.some(([px, , pz]) => Math.hypot(px - x, pz - z) < 1.1)) {
        continue;
      }
      placed.push([x, high, z]);
      const a = Math.atan2(x, z);
      const drop = range(draw, 0.48, 0.96) * Math.min(1.35, this.#size ** 0.35);
      const under = high - radius * 0.72;
      const y = Math.max(2.3, under - drop);
      // Anchor the top of the stout cord inside the limb core and ring the underside bark.
      site
        .joiner()
        .bar(
          [x, y + 0.19, z],
          [x, high - radius * 0.25, z],
          0.044,
          R.timber,
          -0.08,
        );
      site
        .joiner(frameAt(x, under, z, a))
        .box([0, 0, 0], [0.1, 0.07, 0.1], R.dark, 0.06);
      hangingLantern(site, [x, y, z], a);
    }
  }

  /** A swing from the bough that hangs lowest, beside the door. */
  #swing(boughs: readonly Vec3[]): void {
    const far = ([x, y, z]: Vec3): number =>
      Math.abs(Math.atan2(x, z) + this.#side * 0.95) + (y * 0.1) / this.#size;
    const [first, ...rest] = boughs.filter(([, y]) => y < 5.4);
    if (first === undefined) return;
    const [x, y, z] = rest.reduce((a, b) => (far(b) < far(a) ? b : a), first);
    const frame = frameAt(x, 0, z, Math.atan2(x, z));
    const pivot = placeIn(frame, 0, y, 0);
    const axis = wayIn(frame, 1, 0, 0);
    const phase = ((this.#seed * 0.6180339887) % 1) * TAU;
    const moving = this.#site.paint.moving({
      kind: "sway",
      pivot,
      axis,
      amp: 0.09,
      speed: 1.1,
      phase,
    });
    moving.built.box([0, 0.55, 0], [0.62, 0.06, 0.24], R.timber, 0.08, {
      pose: frame,
    });
    for (const off of [-0.27, 0.27]) {
      moving.wood.bar(
        [off, 0.55, 0],
        [off, y, 0],
        [0.028, 0.028],
        R.ochre,
        -0.05,
        frame,
      );
    }
  }
}

/** A round-topped window grown into the wood, under a little roof of shingle. */
function nook(
  site: Site,
  frame: Matrix4,
  gap: Gap,
  isLit: boolean,
  draw: Draw,
): void {
  const { w, h } = gap;
  const hasBox = draw() < 0.6;
  glaze(site, frame, gap, draw, { deep: 0.02, isLit, hasBox, row: R.timber });
  const joiner = site.joiner(frame);
  const back: Vec3 = [w + 0.3, h + 0.2, 0.42];
  joiner.box([0, h * 0.5, -0.24], back, R.timber, -0.06);
  for (const s of SIDES) {
    const low: Vec3 = [s * (w * 0.5 + 0.36), h + 0.02, 0.16];
    joiner.bar([0, h + 0.42, 0.16], low, 0.07, R.timber, 0.06, 0.62);
  }
  const line = [
    placeIn(frame, -w * 0.8, h + 0.1, 0.3),
    placeIn(frame, 0, h + 0.5, 0.3),
    placeIn(frame, w * 0.8, h + 0.1, 0.3),
  ];
  const how = { per: 130, drop: 0.12, bare: 0.2, size: 0.06, wide: 0.3 };
  garland(site, line, seedOf(draw), { ...how, row: R.moss });
}

/** A porch between the roots. Its wall is turf and root: a dark throat behind the frame, and a deep mossy hood over it. */
function porch(
  site: Site,
  frame: Matrix4,
  w: number,
  h: number,
  seed: number,
  draw: Draw,
): void {
  const row = oneOf([R.blue, R.clay, R.canna], draw);
  const gap = { w, h, isArched: true };
  const before = within(frame, frameAt(0, 0, 0.55, 0));
  door(site, before, gap, draw, { deep: 0.14, row });
  const hood = gridOf(
    (u, v) => {
      const a = lerp(-0.12, Math.PI + 0.12, u);
      const d = w * 0.5 + 0.34 + 0.12 * noise(u * 5 + seed, v * 2);
      const y = h - w / 2 + Math.sin(a) * d * 1.12;
      const isFoot = a < 0.3 || a > 2.84;
      const up = Math.min(a + 0.12, Math.PI + 0.12 - a) / 0.42;
      return [
        Math.cos(a) * d * 1.08,
        isFoot ? lerp(y, -0.5, 1 - Math.min(1, up)) : y,
        lerp(-0.9, 0.74, v),
      ];
    },
    26,
    5,
  ).under(frame);
  site.paint.washes.push({
    mesh: hood,
    row: R.bark,
    shift: -0.1,
    patch: 0.6,
    rough: 0.2,
  });
  // The moss stops where the hood does, and never hangs over the arch.
  const inside = frame.clone().invert();
  ivy(site, hood, {
    per: 520,
    seed,
    bend: 0.2,
    size: 0.055,
    row: R.moss,
    tone: -0.05,
    thick: 0.08,
    cover: (p) => {
      if (placeIn(inside, ...p)[2] > 0.7) return 0;
      const [x, y, z] = p;
      return (
        0.56 +
        0.5 * (noise(x * 2 + seed, z * 2 + y) - 0.5) +
        0.2 * smooth(h * 0.5, h, y)
      );
    },
  });
}

/** Grows the ancient tree, or what is left of it, and says how far before its middle one arrives. */
export function elder(site: Site): number {
  const { rank, isSlender } = site;
  const draw = site.draws("shape");
  const high =
    at5([8.5, 11.5, 15.5, 21, 28], rank) *
    (isSlender ? 1.08 : 0.94) *
    range(draw, 0.95, 1.05);
  const seed = seedOf(draw);
  const side = draw() < 0.5 ? -1 : 1;
  const grown = { size: high / 9.4, high, seed, side } as const;
  if (site.isRuined) return hollow(site, grown, draw);
  return new Elder(site, grown).build();
}
