// The edges of a sheet of roof: its eave, and its verges over the gables.

import {
  type Vec3,
  add,
  along,
  dot,
  drawsFrom,
  fbm,
  lerp,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { Surface, gridOf } from "../surface.ts";
import { carved, clipped } from "./fields.ts";
import type { RoofSheet } from "./roofsheet.ts";

/** One edge of a sheet. */
interface Edge {
  /** Whether it is the eave, and not a verge. */
  readonly isEave: boolean;
  readonly at: (a: number) => Vec3;
  readonly long: number;
}

const level = ([x, , z]: Vec3): Vec3 => [x, 0, z];

function edgesOf(sheet: RoofSheet): Edge[] {
  const { isRound, verge, long, deep } = sheet.asked;
  const eave = { isEave: true, at: (a: number): Vec3 => sheet.at(a, 1), long };
  if (isRound) return [eave];
  const sides = ([0, 1] as const).flatMap((e) => {
    const from = verge[e];
    if (from >= 0.98) return [];
    const at = (a: number): Vec3 => sheet.at(e, lerp(from, 1, a));
    return [{ isEave: false, at, long: deep }];
  });
  return [eave, ...sides];
}

/** Closes the edges of a sheet, so one sees how thick it is. */
export function edges(sheet: RoofSheet): void {
  for (const edge of edgesOf(sheet)) {
    if (sheet.roofing.isReed) new Cut(sheet, edge).lay();
    else {
      board(sheet, edge);
      if (sheet.roofing.isTurf) fringe(sheet, edge);
    }
  }
}

function board(sheet: RoofSheet, { at, isEave }: Edge): void {
  const { thick } = sheet.asked;
  const { isTurf, site } = sheet.roofing;
  const whole = gridOf(
    (a, b) => add(at(a), [0, 0.01 - thick * 1.02 * b, 0]),
    24,
    1,
  );
  const { leftOut } = sheet.asked;
  const strip = leftOut ? clipped(whole, [], leftOut).surface : whole;
  const [row, shift] = isEave ? [R.bark, -0.12] : [R.moss, -0.06];
  site.paint.washes.push({
    mesh: sheet.isOpen
      ? carved(strip, ([x, y, z]) => sheet.isThere([x, y + thick / 2, z]))
      : strip,
    row: isTurf ? row : R.timber,
    shift: isTurf ? shift : -0.02,
    patch: 0.6,
    rough: 0.3,
  });
}

const drawAt = ({ asked }: RoofSheet, { isEave }: Edge): Draw =>
  drawsFrom(asked.seed * 11 + (isEave ? 1 : 2));

/** The sod hangs over its edge in tufts of every length, with a few roots below them. */
function fringe(sheet: RoofSheet, edge: Edge): void {
  const { seed, thick, isSmall } = sheet.asked;
  const { at, isEave, long } = edge;
  const draw = drawAt(sheet, edge);
  const middle = sheet.at(0.5, 0.5);
  const outAt = (a: number, p: Vec3): Vec3 =>
    normalized(level(sub(p, isEave ? sheet.at(a, 0.8) : middle)));
  const many = Math.max(1, Math.round((long * (isSmall ? 90 : 130)) / 24));
  for (let i = 0; i < many; i++) {
    const a = (i + 0.2 + 0.6 * draw()) / many;
    const p = at(a);
    if (sheet.hides(p) || (sheet.isOpen && !sheet.isThere(p))) continue;
    const out = outAt(a, p);
    sheet.roofing.site.uses.add("fringe", draw, {
      p: along(p, out, 0.01),
      turn: Math.atan2(out[0], out[2]),
      size: thick / 0.3,
      mark: 1,
      full: 0.45 + 0.55 * smooth(0.3, 0.6, fbm(a * long * 1.5 + seed, 5, 2)),
      tone: wobble(draw, 0.04),
    });
  }
}

/** The edge of a thatch is sliced: a plain cut that runs in a little under the roof, a shade darker than the straw above, full of cut ends. */
class Cut {
  readonly #sheet: RoofSheet;
  readonly #edge: Edge;
  readonly #middle: Vec3;

  constructor(sheet: RoofSheet, edge: Edge) {
    this.#sheet = sheet;
    this.#edge = edge;
    this.#middle = sheet.at(0.5, 0.5);
  }

  /** The way out of it on the level. */
  #out(a: number): Vec3 {
    const { at, isEave } = this.#edge;
    if (isEave) return normalized(level(this.#sheet.normal(a, 0.95)));
    const aside = level(sub(at(a), this.#sheet.at(0.5, a)));
    return dot(aside, aside) < 1e-6
      ? normalized(level(sub(at(a), this.#middle)))
      : normalized(aside);
  }

  /** A place on the cut, a share `b` of the way down it. */
  #place(a: number, b: number): Vec3 {
    const { at, isEave } = this.#edge;
    const { thick } = this.#sheet.asked;
    const deep = isEave ? this.#sheet.under(a, 1) : thick * 0.75;
    const p = along(at(a), this.#out(a), -0.3 * thick * b);
    return add(p, [0, 0.01 - deep * 1.03 * b, 0]);
  }

  #tone(a: number, b: number): number {
    const { long } = this.#edge;
    const drift = fbm(a * long * 1.3 + this.#sheet.asked.seed, 3, 2) - 0.5;
    return -0.07 - 0.05 * b + 0.06 * drift;
  }

  /** Whether the roof over a place of the cut is there, and in sight. */
  #isShown([x, y, z]: Vec3): boolean {
    const sheet = this.#sheet;
    if (sheet.hides([x, y, z])) return false;
    return !sheet.isOpen || sheet.isThere([x, y + sheet.asked.thick / 2, z]);
  }

  lay(): void {
    this.#wash();
    this.#straws();
  }

  #wash(): void {
    const { cover, site } = this.#sheet.roofing;
    const { seed } = this.#sheet.asked;
    const n = Math.max(12, Math.round(this.#edge.long * 4));
    const points: Vec3[] = [];
    const normals: number[] = [];
    const tone: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= 2; j++) {
      for (let i = 0; i <= n; i++) {
        const out = this.#out(i / n);
        const c = points.push(this.#place(i / n, j / 2)) - 1;
        normals.push(out[0], 0.1, out[2]);
        tone.push(this.#tone(i / n, j / 2));
        if (i === n || j === 2) continue;
        index.push(c, c + 1, c + n + 1, c + 1, c + n + 2, c + n + 1);
      }
    }
    const surface = new Surface(
      Float32Array.from(points.flat()),
      Float32Array.from(normals),
      index,
    );
    const mix = points.map(([x, , z]) => {
      const drift = fbm(x * 1.6, z * 1.6 + seed, 2) - 0.5;
      return 0.3 - 0.15 * site.care.worn + 0.3 * drift;
    });
    site.paint.washes.push({
      mesh: carved(surface, (p) => this.#isShown(p)),
      row: cover.row,
      second: { row: R.straw, mix },
      tone,
      shift: cover.tone,
      patch: 0.5,
      rough: 0.05,
    });
  }

  /** Cut ends as small dabs, short stalks between them, and a few that hang below the cut and break its line. */
  #straws(): void {
    const { isSmall } = this.#sheet.asked;
    const { cover, site } = this.#sheet.roofing;
    const { solids } = site.paint.bags;
    const draw = drawAt(this.#sheet, this.#edge);
    const many = this.#edge.long * (isSmall ? 70 : 120);
    for (let i = 0; i < many; i++) {
      const a = draw();
      const b = 0.06 + 0.9 * draw();
      const p = this.#place(a, b);
      if (!this.#isShown(p)) continue;
      const out = this.#out(a);
      const isEnd = draw() < 0.55;
      const n = normalized([out[0], 0.1, out[2]]);
      const straw = { n, row: cover.row, face: 0, lift: 0.012 };
      if (i % 15 === 0) {
        const h = 0.02 + 0.03 * draw();
        solids.add({
          ...straw,
          p: add(this.#place(a, 1), [0, 0.02 - h * 0.6, 0]),
          dir: [wobble(draw, 0.4), -1, wobble(draw, 0.4)],
          w: h,
          h: 0.035,
          mark: MARK.streak,
          tone: cover.tone - 0.1 + 0.06 * draw(),
          seed: draw(),
        });
        continue;
      }
      solids.add({
        ...straw,
        p,
        dir: [wobble(draw, 0.3), -1, wobble(draw, 0.3)],
        w: isEnd ? 0.02 + 0.014 * draw() : 0.05 + 0.06 * draw(),
        h: isEnd ? 0.022 : 0.04 + 0.03 * draw(),
        mark: isEnd ? MARK.dab : MARK.streak,
        tone: cover.tone + this.#tone(a, b) + (draw() - 0.6) * 0.2,
        seed: draw(),
      });
    }
  }
}
