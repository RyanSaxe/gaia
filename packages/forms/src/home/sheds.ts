// What leans on a house: a store on posts with its firewood, and a glasshouse on a
// warm wall.

import {
  type Vec3,
  add,
  drawsFrom,
  fbm,
  lerp,
  mix,
  oneOf,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { FINE, pad } from "../paint/masses.ts";
import { gridOf } from "../surface.ts";
import type { Matrix4 } from "../three.ts";
import type { Joiner } from "./joiner.ts";
import { toned, loose } from "./sheets.ts";
import type { Site } from "./site.ts";
import { ROUND } from "./laying.ts";
import { frameAt, outOf, within } from "./space.ts";
import type { Span } from "./volumes.ts";

/** A pile of firewood, in a frame whose z points out of it. */
interface Woodpile {
  readonly frame: Matrix4;
  readonly from: number;
  readonly to: number;
  readonly z: number;
  readonly high: number;
}

/** How thick a log is, about. */
const LOG = 0.15;

/** Piles split logs, end on: wedges and a few rounds of every size, in close browns, with the dark between them. */
export function woodpile(site: Site, pile: Woodpile, draw: Draw): void {
  const { frame, from, to, z, high } = pile;
  site.ground.follow(() => {
    const joiner = site.joiner(frame);
    joiner.box(
      [(from + to) / 2, high * 0.33, z - 0.04],
      [to - from - 0.1, high * 0.66, 0.3],
      R.bark,
      -0.2,
    );
    let y = LOG * 0.5;
    for (let j = 0; y < high; j++) {
      const first = from + (j % 2 > 0 ? LOG / 2 : 0) + LOG / 2;
      for (let x = first; x < to; x += LOG * (0.85 + 0.4 * draw())) {
        const top = high * (0.72 + 0.4 * fbm(x * 1.3 + site.seed, 2, 2));
        if (y <= top) billet(site, joiner, [x, y, z], draw);
      }
      y += LOG * 0.86;
    }
  });
}

/** One log, end on. */
function billet(
  { paint }: Site,
  joiner: Joiner,
  [px, y, pz]: Vec3,
  draw: Draw,
): void {
  const isWhole = draw() < 0.3;
  const radius = LOG * (0.44 + 0.16 * draw());
  const sides = isWhole ? 9 : 4 + Math.trunc(draw() * 3);
  const turn = draw() * 6.28;
  const z = pz + 0.15 + 0.1 * draw();
  const x = px + wobble(draw, 0.03);
  const rim = Array.from({ length: sides }, (_, i): Vec3 => {
    const askew = isWhole ? 0 : 0.35 * (draw() - 0.5);
    const a = turn + ((i + askew) / sides) * ROUND;
    const d = radius * (isWhole ? 0.95 + 0.1 * draw() : 0.72 + 0.5 * draw());
    return [x + Math.cos(a) * d, y + Math.sin(a) * d * 0.88, z];
  });
  const tone = 0.05 + 0.13 * (draw() - 0.5);
  const face: Vec3[] = [];
  const bark: Vec3[] = [];
  for (const [i, a] of rim.entries()) {
    const b = rim[(i + 1) % sides] as Vec3;
    const [deepA, deepB]: [Vec3, Vec3] = [
      [a[0], a[1], z - 0.2],
      [b[0], b[1], z - 0.2],
    ];
    face.push([x, y, z + 0.006], a, b);
    bark.push(a, deepA, b, b, deepA, deepB);
  }
  const row = draw() < 0.3 ? R.bark : R.timber;
  joiner.add(loose(face), row, tone + (isWhole ? 0.03 : 0));
  joiner.add(loose(bark), R.bark, tone + -0.2);
  const n = outOf(joiner.frame);
  for (let i = 0; i < 3; i++) {
    paint.bags.solids.add({
      p: joiner.at(
        x + (draw() - 0.5) * radius,
        y + (draw() - 0.5) * radius,
        z + 0.01,
      ),
      n,
      dir: joiner.way(Math.cos(turn), Math.sin(turn), 0),
      w: radius * (0.3 + 0.4 * draw()),
      h: 0.006 + 0.006 * draw(),
      mark: MARK.streak,
      row: R.timber,
      tone: tone + (draw() - 0.75) * 0.22,
      face: 0,
      lift: 0.008,
      seed: draw(),
    });
  }
}

/** The posts and the firewood of every store. */
export function openStores(site: Site): void {
  for (const v of site.plan.volumes) {
    if (v.skin === "posts") store(site, v);
  }
}

function store(site: Site, v: Span): void {
  const { care, ground, seed } = site;
  const joiner = site.joiner(v.frame);
  const isLean = v.sides.length === 1;
  const half = v.l / 2;
  // A lone post in the grass reads as a mistake.
  if (site.ruinOf(v).gone <= 0.6) {
    for (const x of isLean ? [v.wide[1]] : [-v.wide[-1], v.wide[1]]) {
      for (const z of [-half + 0.1, half - 0.1]) {
        const y = v.roofY(x, z * 0.9) - 0.12;
        const foot = joiner.at(x, 0, z);
        const low = Math.min(-0.8, ground.at(foot[0], foot[2]) - 0.3);
        const at: Vec3 = [x - Math.sign(x) * 0.08, (y + low) / 2, z];
        joiner.box(at, [0.12, y - low, 0.12], R.timber);
      }
    }
  }
  if (care.wild >= 0.95) return;
  const turn = isLean ? Math.PI / 2 : -Math.PI / 2;
  const pile = {
    frame: within(v.frame, frameAt(0, 0, 0, turn)),
    from: -half + 0.25,
    to: half - 0.25,
    z: isLean ? 0.12 : -0.25,
    high: care.tended > 0.3 ? 1.25 : 0.5,
  };
  woodpile(site, pile, drawsFrom(seed + 520));
}

class Glasshouse {
  readonly #site: Site;
  readonly #joiner: Joiner;
  readonly #v: Span;
  readonly #draw: Draw;

  constructor(site: Site, v: Span) {
    this.#site = site;
    this.#joiner = site.joiner(v.frame);
    this.#v = v;
    this.#draw = drawsFrom(site.seed + 540);
  }

  /** A run of `n` panes between two rails, each holding a slightly different piece of sky. */
  #panes(
    [a, b]: readonly [Vec3, Vec3],
    [c, d]: readonly [Vec3, Vec3],
    n: number,
  ): void {
    const { t, care } = this.#site;
    const draw = this.#draw;
    const dull = -0.12 * care.worn;
    for (let i = 0; i < n; i++) {
      if (care.broken > 0.2 && draw() < 0.6) continue;
      const [a0, a1] = [mix(a, b, i / n), mix(a, b, (i + 1) / n)];
      const [c0, c1] = [mix(c, d, i / n), mix(c, d, (i + 1) / n)];
      const isSky = draw() < 0.45;
      const shade = (isSky ? -0.02 : 0.1) + 0.12 * draw();
      const pane = toned(
        gridOf((u, w) => mix(mix(a0, a1, u), mix(c0, c1, u), w), 1, 3),
        (_, k) => shade + 0.14 * (k / 7),
      );
      const row = isSky ? R.mist : R.blue;
      this.#joiner.add(pane, row, dull - (isSky ? 0.24 : 0.02));
    }
    for (let i = 0; i <= n; i++) {
      this.#joiner.bar(
        mix(a, b, i / n),
        mix(c, d, i / n),
        i % 3 > 0 ? 0.035 : 0.06,
        t.sash,
        0.02 + dull,
      );
    }
  }

  build(): void {
    const { t, care } = this.#site;
    const { h, top, l, wide } = this.#v;
    const joiner = this.#joiner;
    const d = wide[1];
    const half = l / 2;
    const foot = 0.55;
    const walls = [
      [d, 0, 0.18, l],
      [d / 2, half, d, 0.18],
      [d / 2, -half, d, 0.18],
    ] as const;
    for (const [x, z, w, long] of walls) {
      const at: Vec3 = [x, (foot - 1.2) / 2, z];
      joiner.box(at, [w, foot + 1.2, long], R.stone, -0.08);
    }
    /** A rail along it, `x` out and `y` high. */
    const rail = (x: number, y: number): readonly [Vec3, Vec3] => [
      [x, y, -half],
      [x, y, half],
    ];
    this.#panes(rail(d, foot), rail(d, h), 9);
    this.#panes(rail(d, h), rail(0, top), 9);
    for (const z of [-half, half]) {
      this.#panes(
        [
          [0.05, foot, z],
          [d, foot, z],
        ],
        [
          [0.05, top, z],
          [d, h, z],
        ],
        5,
      );
    }
    const dull = -0.12 * care.worn;
    for (const [a, b] of [
      rail(d, h),
      rail(d, foot),
      rail(0.02, top),
      rail(d, 1.35),
    ]) {
      joiner.bar(a, b, 0.07, t.sash, dull);
    }
    this.#plants(d, half, foot);
  }

  /** What grows inside presses against the glass. */
  #plants(d: number, half: number, foot: number): void {
    const { paint, care, like, seed } = this.#site;
    const { leaves, bloom } = paint.bags;
    const draw = this.#draw;
    for (let i = 0; i < 9; i++) {
      const c = this.#joiner.at(
        d - 0.45 - 0.5 * draw(),
        foot + 0.15 + 0.35 * draw(),
        lerp(-half + 0.4, half - 0.4, i / 8),
      );
      pad(leaves, c, [0.4, 0.4 + 0.2 * draw(), 0.4], 150, seed + 541 + i, {
        size: 0.06,
        row: oneOf([R.leaf, R.moss, R.canna], draw),
        marks: FINE,
      });
      if (draw() >= 0.6 || care.tended <= 0.3) continue;
      for (let j = 0; j < 9; j++) {
        bloom.add({
          p: add(c, [
            wobble(draw, 0.7),
            (draw() - 0.2) * 0.6,
            wobble(draw, 0.7),
          ]),
          n: UP,
          dir: [draw() - 0.5, draw() - 0.5, 0],
          w: 0.05,
          h: 0.045,
          mark: MARK.petal,
          row: oneOf([R.coral, R.sun, like.flower], draw),
          tone: -0.05,
          face: 0.8,
          seed: draw(),
        });
      }
    }
  }
}

export function glasshouses(site: Site): void {
  for (const v of site.plan.volumes) {
    if (v.skin === "glass") new Glasshouse(site, v).build();
  }
}
