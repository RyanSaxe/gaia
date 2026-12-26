// What closes the top of a roof: ridge tiles bedded in mortar, a scalloped cap of
// straw, or a pair of poles that hold the turf down.

import {
  type Vec3,
  add,
  drawsFrom,
  lerp,
  mix,
  scale,
  sub,
} from "@gaia/numbers";
import { type Draw, gapOf, wobble } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { scatter } from "../scatter.ts";
import { gridOf } from "../surface.ts";
import type { Joiner } from "./joiner.ts";
import type { Roofing } from "./roofing.ts";
import type { RoofSheet } from "./roofsheet.ts";
import { flipped } from "./sheets.ts";
import { placeIn } from "./space.ts";
import type { Side, Slope, Span } from "./volumes.ts";

interface RidgeAsked {
  readonly v: Span;
  readonly seed: number;
  /** Its line, in the frame of the span, and its length. */
  readonly at: (a: number) => Vec3;
  readonly long: number;
  readonly isSmall: boolean;
  readonly gone: number;
  /** The sheets of its slopes. */
  readonly sheets: ReadonlyMap<Side, RoofSheet>;
}

export function ridge(roofing: Roofing, asked: RidgeAsked): void {
  const { v, seed, isSmall } = asked;
  const { site } = roofing;
  const joiner = site.joiner(v.frame);
  if (roofing.isReed) {
    const draw = drawsFrom(seed + 71);
    for (const s of v.sides) new Cap(roofing, asked, s, joiner).lay(draw);
  } else if (!roofing.isTurf) ridgeTiles(roofing, asked, joiner);
  else if (!isSmall) {
    for (const [s, sheet] of asked.sheets) turfPole(sheet, s, asked, joiner);
  }
}

/** One of the poles that hold the turf down. It lies half sunk in the turf, bends as that sags, and stops where it has fallen in. */
function turfPole(
  sheet: RoofSheet,
  s: Side,
  { v }: RidgeAsked,
  joiner: Joiner,
): void {
  const { reach } = v.slopes[s] as Slope;
  const k = 0.3 / reach;
  const on = (t: number): Vec3 =>
    placeIn(v.back, ...add(sheet.at(t, k), [0, 0.02, 0]));
  // Beside a hip the ridge itself is shorter than the turf here.
  const long = gapOf(sheet.at(0, k), sheet.at(1, k));
  const inset = 0.1 / long;
  const n = Math.ceil(long / 0.5);
  for (let i = 0; i < n; i++) {
    const [from, to] = [i, i + 1].map((j) => lerp(inset, 1 - inset, j / n)) as [
      number,
      number,
    ];
    if (sheet.lost(from, k) > 0 || sheet.lost(to, k) > 0) continue;
    joiner.bar(on(from), on(to), 0.09, R.timber, -0.05);
  }
}

function ridgeTiles(
  { site }: Roofing,
  { v, at, seed, long, isSmall, gone }: RidgeAsked,
  joiner: Joiner,
): void {
  const { t, care } = site;
  const draw = drawsFrom(seed + 71);
  const n = Math.max(2, Math.round(long / (isSmall ? 0.3 : 0.42)));
  const rows = { slate: R.stone, shingle: R.timber } as const;
  const row = rows[t.cover as keyof typeof rows] ?? R.clay;
  const [top, foot] = isSmall ? [0.06, 0.07] : [0.1, 0.115];
  for (let i = 0; i < n; i++) {
    if (care.worn > 0.4 && draw() < 0.14 * care.worn) continue;
    const [a, b] = [at(i / n), at((i + 1) / n)];
    if (site.hides(joiner.at(...a), v)) continue;
    if (gone > 0.05 && draw() < gone) continue;
    const [x, y, z] = scale(add(a, b), 1 / 2);
    const stray = wobble(draw, 0.02) * (1 + care.sag);
    const tile = cylinderOf(top, foot, gapOf(a, b) * 1.04, 8)
      .turnedX(Math.PI / 2)
      .shifted(x, y - 0.02 + stray, z);
    joiner.add(tile, row, wobble(draw, 0.1));
  }
}

/** One side of a cap of straw. */
class Cap {
  readonly #roofing: Roofing;
  readonly #asked: RidgeAsked;
  readonly #s: Side;
  readonly #joiner: Joiner;

  constructor(roofing: Roofing, asked: RidgeAsked, s: Side, joiner: Joiner) {
    this.#roofing = roofing;
    this.#asked = asked;
    this.#s = s;
    this.#joiner = joiner;
  }

  /** How far the slope lies below the ridge, `x` out from it. */
  #below(x: number): number {
    const { v } = this.#asked;
    const s = this.#s;
    const { reach } = v.slopes[s] as Slope;
    return v.onSlope(s, x / reach) - v.onSlope(s, 0);
  }

  lay(draw: Draw): void {
    const { v, seed, at, long, isSmall } = this.#asked;
    const { cover, site } = this.#roofing;
    const { worn } = site.care;
    const s = this.#s;
    const deep = isSmall ? 0.3 : 0.62;
    const sheet = gridOf(
      (a, b) => {
        const p = at(a);
        const scallop = 0.75 + 0.25 * Math.abs(Math.sin(a * long * 2.6));
        const x = s * b * deep * scallop;
        return [x, this.#below(Math.abs(x)) + p[1] + 0.09 - 0.02 * b, p[2]];
      },
      Math.max(12, Math.round(long * 10)),
      4,
    ).under(v.frame);
    const cap = sheet.normal(9)[1] < 0 ? flipped(sheet) : sheet;
    site.paint.washes.push({
      mesh: cap,
      row: cover.row,
      second: {
        row: R.straw,
        mix: new Float32Array(cap.count).fill(0.5 - 0.3 * worn),
      },
      shift: cover.tone + 0.05 - 0.07 * worn,
      patch: 0.7,
      rough: 0.12,
    });
    scatter(cap, 130, seed + 72 + s, (p, n, k) => {
      // None stands up from the ridge.
      const isOnRidge = Math.abs(placeIn(v.back, ...p)[0]) < 0.1;
      if (site.hides(p, v) || isOnRidge) return;
      site.paint.bags.solids.add({
        p,
        n,
        dir: this.#joiner.way(s * 0.9, -1, wobble(k, 0.3)),
        w: 0.09 + 0.09 * k(),
        h: 0.05 + 0.03 * k(),
        mark: MARK.streak,
        row: cover.row,
        tone: cover.tone + 0.07 - 0.07 * worn + wobble(k, 0.08),
        face: 0,
        lift: 0.02,
        seed: k(),
      });
    });
    if (!isSmall) this.#rods(draw);
  }

  /** Hazel rods pinned in a lattice. */
  #rods(draw: Draw): void {
    const n = Math.max(2, Math.round(this.#asked.long * 2.4));
    for (let i = 0; i < n; i++) {
      const [a, b] = [i / n, (i + 1) / n];
      this.#rod([0.14, a], [0.14, b], draw);
      this.#rod([0.42, a], [0.42, b], draw);
      this.#rod([0.14, a], [0.42, b], draw);
      this.#rod([0.42, a], [0.14, b], draw);
    }
  }

  #rod(
    from: readonly [number, number],
    to: readonly [number, number],
    draw: Draw,
  ): void {
    const { v, at } = this.#asked;
    const { site } = this.#roofing;
    const s = this.#s;
    const point = ([d, share]: readonly [number, number]): Vec3 => {
      const p = at(share);
      return this.#joiner.at(s * d, this.#below(d) + p[1] + 0.11, p[2]);
    };
    const [a, b] = [point(from), point(to)];
    const c = mix(a, b, 0.5);
    if (site.hides(c, v)) return;
    site.paint.bags.solids.add({
      p: c,
      n: normalized(this.#joiner.way(s, 1, 0)),
      dir: normalized(sub(b, a)),
      w: gapOf(a, b) * 0.56,
      h: 0.017,
      mark: MARK.streak,
      row: R.timber,
      tone: -0.2,
      face: 0,
      lift: 0.05,
      seed: draw(),
    });
  }
}
