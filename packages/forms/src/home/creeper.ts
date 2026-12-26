// Climbers on a wall. They grow from the ground and from the eaves, and leave the
// windows and a pool of bare wall alone.

import {
  type Vec3,
  add,
  along,
  clamp,
  drawsFrom,
  fbm,
  lerp,
  mix,
  noise,
  smooth,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { scatter } from "../scatter.ts";
import type { Surface } from "../surface.ts";
import { climbOver } from "./climbing.ts";
import { type Field, rooted } from "./fields.ts";
import type { Joiner } from "./joiner.ts";
import type { Hole, Site } from "./site.ts";
import { placeIn } from "./space.ts";
import { facing, oriented } from "./turns.ts";
import type { Wall } from "./walls.ts";
import { peakOf } from "./wallsheet.ts";

export interface Creeping {
  readonly seed: number;
  /** How much of the wall it takes. */
  readonly amount: number;
  /** How many roses it carries. */
  readonly roses: number;
}

/** One stem of a tended climber. It parts into three fingers above head height, each with a length of its own. */
interface Stem {
  readonly x: number;
  readonly lean: number;
  readonly high: number;
  readonly wide: number;
  readonly bow: number;
  readonly o: number;
  readonly hand: readonly (readonly [aside: number, long: number])[];
}

/** A worn place in an old climber: its middle, its reach either way, how far it leans and how bare it is. */
interface Isle {
  readonly u: number;
  readonly y: number;
  readonly a: number;
  readonly c: number;
  readonly turn: number;
  readonly bare: number;
}

const NOWHERE = (): number => 0;

class Creeper {
  readonly #site: Site;
  readonly #wall: Wall;
  readonly #joiner: Joiner;
  readonly #how: Creeping;
  readonly #holes: readonly Hole[];
  readonly #half: number;
  /** The side of the wall it favors. */
  readonly #hand: 1 | -1;
  /** Whether it is mostly leaves, with a few worn islands of wall. */
  readonly #isOld: boolean;
  readonly #isRuin: boolean;
  readonly #tallest: number;
  readonly #isles: readonly Isle[];
  readonly #stems: readonly Stem[];
  readonly #field: Field;

  constructor(site: Site, wall: Wall, how: Creeping) {
    this.#site = site;
    this.#wall = wall;
    this.#joiner = site.joiner(wall.frame);
    this.#how = how;
    this.#holes = site.holesIn(wall);
    this.#half = wall.w / 2;
    this.#hand = how.seed % 2 > 0 ? 1 : -1;
    this.#isOld = isLushOf(site) && wall.isGable && site.care.worn < 0.4;
    this.#isRuin = site.isBroken(wall.volume);
    this.#tallest = peakOf(wall, wall.line, 20);
    const draw = drawsFrom(how.seed * 3 + 1);
    this.#isles = this.#islesOf(draw);
    this.#stems = this.#isOld || this.#isRuin ? [] : this.#stemsOf(draw);
    this.#field = rooted(
      (x, y) => this.#amountAt(x, y),
      [-this.#half, this.#half],
      [0, this.#tallest],
      0.09,
      (x, y) =>
        y < 0.35 || (this.#stems.length === 0 && wall.line(x) - y < 0.3),
    );
  }

  /** A broad one beside the window, one by its head, a small one across from it and one low down. */
  #islesOf(draw: Draw): Isle[] {
    const half = this.#half;
    const y0 = this.#wall.volume.h;
    const isles = [
      { u: -0.36, y: y0 + 0.35, a: 0.3 * half, c: 1.45, turn: 0.3, bare: 1.02 },
      { u: -0.06, y: y0 + 2.35, a: 0.26 * half, c: 0.42, turn: 0, bare: 0.72 },
      { u: 0.4, y: y0 + 0.1, a: 0.13 * half, c: 0.6, turn: -0.2, bare: 0.62 },
      { u: 0.03, y: 1.5, a: 0.15 * half, c: 0.75, turn: 0.35, bare: 0.72 },
    ];
    return isles.map((isle) => ({
      ...isle,
      u: isle.u + wobble(draw, 0.16),
      y: isle.y + wobble(draw, 0.5),
      a: isle.a * (0.8 + 0.4 * draw()),
      turn: isle.turn + wobble(draw, 0.5),
    }));
  }

  /** A tended climber rises from the foot of the wall in one to three stems, between the windows, and fans out as it climbs. */
  #stemsOf(draw: Draw): Stem[] {
    const { w } = this.#wall;
    const many = [4, 8].filter((wide) => w > wide).length + 1;
    const stems: Stem[] = [];
    for (let i = 0; i < many; i++) {
      for (let k = 0; k < 14; k++) {
        const at =
          many === 1
            ? 0.3 + 0.2 * draw()
            : lerp(0.5, -0.42, (i + wobble(draw, 0.4)) / (many - 1));
        const stray = wobble(draw, k / 14);
        const x = (this.#hand * at + stray) * (w - 0.4);
        if (!this.#isRoom(x, k < 10 ? 0.42 : 0.16, stems)) continue;
        stems.push(this.#stemAt(x, i === 0, draw));
        break;
      }
    }
    return stems;
  }

  #isRoom(x: number, gap: number, stems: readonly Stem[]): boolean {
    const edge = this.#wall.w > 2.5 ? 0.45 : 0.12;
    return (
      Math.abs(x) <= this.#half - edge &&
      this.#holes.every((o) => Math.abs(x - o.x) > o.w / 2 + gap) &&
      !stems.some((s) => Math.abs(s.x - x) < 1.4)
    );
  }

  #stemAt(x: number, isFirst: boolean, draw: Draw): Stem {
    const isKept = this.#site.care.tended > 0.8;
    const lean = wobble(draw, 0.5) - 0.12 * Math.sign(x);
    const share = isFirst ? 0.8 + 0.3 * draw() : 0.5 + 0.45 * draw();
    return {
      x,
      lean,
      high: this.#tallest * share,
      wide:
        (isKept ? 1.35 : 1) *
        (0.55 + 0.5 * draw()) *
        Math.min(1.5, this.#wall.w / 5),
      bow: 0.1 + 0.16 * draw(),
      o: draw() * 9,
      hand: [
        [-0.9, 0.55 + 0.4 * draw()],
        [0, 1],
        [0.95, 0.5 + 0.45 * draw()],
      ],
    };
  }

  /** How far a place lies on a stem or its fingers. Between them the wall shows. */
  #onStem(x: number, y: number): number {
    const up = clamp(y / this.#tallest);
    const part = smooth(1.1, 2.6, y);
    let most = -1;
    for (const s of this.#stems) {
      const middle = runOf(s, y);
      for (const [k, long] of s.hand) {
        const aside = k * s.wide * 1.5 * part * (0.4 + up);
        const thick = 0.5 + 0.5 * noise(y * 1.1 + s.o + k * 5, k);
        const wide = 0.4 + s.wide * thick * (0.5 + up);
        const end = s.high * long;
        const on = 1 - Math.abs(x - middle - aside) / wide;
        most = Math.max(most, on - 1.2 * smooth(end - 1, end + 0.6, y));
      }
    }
    return most;
  }

  /** How bare an old climber is there. The small islands are more ragged. */
  #bareAt(x: number, y: number): number {
    const { seed } = this.#how;
    const n =
      (fbm(x * 1.6 + y * 0.9 + seed, y * 1.6 - x * 0.9 + 3, 5) - 0.5) * 2;
    const fine =
      (fbm(x * 2.9 - y * 1.7 + seed, y * 2.7 + x * 1.5, 3) - 0.5) * 2;
    let most = -1;
    for (const { u, y: at, a, c, turn, bare } of this.#isles) {
      const px = x * this.#hand - u * this.#half;
      const dy = y - at;
      const on = bare - Math.hypot((px - dy * turn) / a, dy / c);
      most = Math.max(most, on + (c < 1 ? 0.8 * n + 1.3 * fine : n * 1.05));
    }
    return most;
  }

  /** What it would be without windows, and without the ends of its wall. */
  #plainAt(x: number, y: number): number {
    const { seed, amount } = this.#how;
    const { w, line, isGable } = this.#wall;
    const fine = (noise(x * 5.5 + seed, y * 5.5) - 0.5) * 0.16;
    if (this.#isOld) {
      const bare = this.#bareAt(x, y);
      const ragged = noise(x * 5.5 + 3, y * 5.5) - 0.35;
      return (
        0.74 -
        0.85 * smooth(-0.15, 0.55, bare) +
        0.34 * ragged * smooth(-0.3, 0.3, bare)
      );
    }
    if (this.#stems.length > 0) {
      const drift = (fbm(x * 1.1 + seed, y * 0.9, 4) - 0.5) * 0.85;
      return (
        Math.max(amount, 0.36) +
        0.8 * (this.#onStem(x, y) - 0.45) +
        drift +
        fine
      );
    }
    const lean = isGable ? 0.34 : 0.16;
    const eave = (isGable ? 0.34 : 0.2) * smooth(1.3, 0.1, line(x) - y);
    return (
      amount +
      lean * smooth(-0.05, 0.9, (x * this.#hand * 2) / w) +
      0.26 * smooth(1.3, 0.1, y) +
      eave * (this.#isRuin ? 1.3 : 1) +
      (fbm(x * 0.8 + seed, y * 0.7, 4) - 0.5) * 1.25 +
      fine
    );
  }

  #isWall(x: number, y: number): boolean {
    const { line, runs, isOn, volume } = this.#wall;
    if (y > line(x) + 0.1) return false;
    if (runs !== undefined) return isOn(x);
    return !this.#site.hides(this.#joiner.at(x, y, 0), volume);
  }

  /** How much of it there is at a place of the wall. */
  #amountAt(x: number, y: number): number {
    if (!this.#isWall(x, y)) return 0;
    const { seed } = this.#how;
    const { wild, worn } = this.#site.care;
    let v = this.#plainAt(x, y);
    if (!this.#isOld && !this.#isRuin) {
      // At the end of its wall it frays, for the wall may go on as another part of the house.
      const end = smooth(0.6, 0.05, this.#half - Math.abs(x));
      v -= 0.9 * end * smooth(0.3, 0.62, fbm(y * 1.1 + seed, 8.3, 2));
    }
    // It leaves the windows free, near some of them by a hand and by an arm's length elsewhere, so its edge never runs beside a frame like a cut.
    const near = smooth(0.38, 0.66, fbm(x * 0.8 + seed * 1.3, y * 1.2, 2));
    const shy = 0.6 * near * (this.#isRuin ? 0.4 : 1);
    const ragged = noise(x * 3.1 + seed, y * 2.7) - 0.4;
    for (const o of this.#holes) {
      const out = Math.max(Math.abs(x - o.x) - o.w / 2, o.y - y, y - o.y - o.h);
      const edge = 0.42 - shy + (0.5 + 0.5 * wild * worn) * ragged;
      v = Math.min(v, edge + 1.1 * out);
    }
    return v;
  }

  /** How much of it there is at a point of the house. */
  readonly grownAt = (p: Vec3): number => {
    const [x, y] = placeIn(this.#wall.back, ...p);
    const isBuried = y < -0.4 && y < this.#site.ground.at(p[0], p[2]) - 0.1;
    return isBuried ? 0 : this.#field(x, Math.max(0, y));
  };

  /** The foot stands proud of the wall, and logs bulge, so leaves over them stand out as far. */
  #proud(y: number): number {
    if (this.#site.t.coat === "logs") return 0.14;
    return y < footOf(this.#site) + 0.08 ? 0.1 : 0;
  }

  /** Lays its leaves. Deep cool shade gathers under the verge and at the foot, with a broken edge, and leaves the middle of the wall in the light. */
  leaves(sheet: Surface): void {
    const { climber } = this.#site.like;
    const { seed } = this.#how;
    const { line, back } = this.#wall;
    const isOld = this.#isOld;
    const field = this.#field;
    const olive = isLushOf(this.#site) ? 0.22 : 0.1;
    const lightAt = (x: number, y: number): number => {
      if (isOld) return 0.04;
      if (this.#isRuin) return 0;
      // Light leaves where a finger ends.
      return 0.03 + 0.15 * clamp((field(x, y) - field(x, y + 0.4)) * 2);
    };
    climbOver(this.#site, sheet, {
      per: 500,
      seed,
      cover: this.grownAt,
      fray: isOld ? 0.62 : 0.24,
      olive: climber === "vine" ? 0 : olive,
      tone: 0.01,
      contrast: this.#stems.length > 0 ? 0.75 : 0.9,
      out: (p) => this.#proud(p[1]),
      shade: (p) => {
        const [x, y] = placeIn(back, ...p);
        const edge = (fbm(x * 1.1 + seed, y * 1.1, 3) - 0.5) * 1.8;
        const verge =
          -(isOld ? 0.25 : 0.12) *
          0.85 *
          smooth(1.25, 0.15, line(x) - y + edge);
        return (
          verge * (this.#isRuin ? -0.3 : 1) -
          0.05 * smooth(1.1, 0.1, y) +
          lightAt(x, y)
        );
      },
    });
  }

  /** The woody stems themselves, bare near the ground. */
  wood(): void {
    const { ground } = this.#site;
    const draw = drawsFrom(this.#how.seed + 17);
    for (const stem of this.#stems) {
      let top = 0;
      for (let y = 0.1; y < stem.high; y += 0.1) {
        if (this.#field(runOf(stem, y), y) > 0.5) top = y;
      }
      // A stem without a leaf has no height to grow thinner over.
      if (top === 0) continue;
      const root = this.#joiner.at(stem.x, 0, 0.06);
      const from = 0.02 + Math.min(0, ground.at(root[0], root[2]));
      for (let y = from; y < top * 0.75; y += 0.13) {
        // On falling land it starts below the floor, and is no thicker there.
        const thick = 0.11 - 0.05 * (Math.max(0, y) / top);
        if (!this.#woodAt(stem, y, thick, draw)) break;
      }
    }
  }

  /** Lays one length of a stem, and says whether it may go on from there. */
  #woodAt(stem: Stem, y: number, thick: number, draw: Draw): boolean {
    const { line, volume, n } = this.#wall;
    const a: Vec3 = [runOf(stem, y), y, 0.06];
    const b: Vec3 = [runOf(stem, y + 0.15), y + 0.15, 0.06];
    const p = this.#joiner.at(...mix(a, b, 0.5));
    if (y > line(a[0]) - 0.2 || this.#site.hides(p, volume)) return false;
    const isBlocked = this.#holes.some(
      (o) =>
        Math.abs(a[0] - o.x) < o.w / 2 + 0.05 &&
        y > o.y - 0.15 &&
        y < o.y + o.h,
    );
    if (isBlocked) return false;
    const way = this.#joiner.way(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    for (const [i, share] of [1, 0.45].entries()) {
      this.#site.paint.bags.solids.add({
        p,
        n,
        dir: add(way, [0, wobble(draw, 0.1), 0]),
        w: 0.11,
        h: thick * share,
        mark: MARK.streak,
        row: R.timber,
        tone: i > 0 ? 0 : -0.14,
        face: 0,
        lift: 0.02 + 0.01 * i,
        seed: draw(),
      });
    }
    return true;
  }

  #isInWindow(x: number, y: number): boolean {
    return this.#holes.some(
      (o) => Math.abs(x - o.x) < o.w / 2 - 0.02 && y > o.y && y < o.y + o.h,
    );
  }

  /** Strings of single leaves that leave the edge of the mass and feel their way over the wall. */
  runners(): void {
    const { w } = this.#wall;
    const field = this.#field;
    const top = this.#tallest;
    const draw = drawsFrom(this.#how.seed + 9);
    const many = w * top * (this.#isOld ? 14 : 5);
    for (let i = 0; i < many; i++) {
      const x = wobble(draw, w);
      const y = 0.4 + draw() * (top - 0.6);
      const c = field(x, y);
      if (c < 0.5 || c > 0.66 || this.#isInWindow(x, y)) continue;
      // They set out down the slope of the field, away from the leaves.
      const down = Math.atan2(
        field(x, y - 0.12) - field(x, y + 0.12),
        field(x - 0.12, y) - field(x + 0.12, y),
      );
      const a = down + wobble(draw, 1.2);
      const long = 0.25 + 0.65 * draw() ** 1.5;
      this.#runner([x, y], a, long, draw() < 0.5, draw);
    }
  }

  /** How far a runner gets before it meets a window, the eave or the end of its wall. */
  #reach([x, y]: readonly [number, number], a: number, long: number): number {
    const { line, volume } = this.#wall;
    let far = 0;
    while (far < long) {
      const px = x + Math.cos(a) * (far + 0.08);
      const py = y + Math.sin(a) * (far + 0.08);
      const isEnd =
        this.#isInWindow(px, py) ||
        y > line(px) - 0.1 ||
        Math.abs(px) > this.#half ||
        this.#site.hides(this.#joiner.at(px, py, 0), volume);
      if (isEnd) break;
      far += 0.08;
    }
    return far;
  }

  /** A long one is two in a row. */
  #runner(
    from: readonly [number, number],
    a: number,
    long: number,
    isBright: boolean,
    draw: Draw,
  ): void {
    const far = this.#reach(from, a, long);
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    for (let d = 0; d < far - 0.05; d += 0.55) {
      const [x, y] = [from[0] + cos * d, from[1] + sin * d];
      this.#site.uses.add("runner", draw, {
        p: this.#joiner.at(x, y, this.#proud(y)),
        turn: oriented(this.#joiner.way(cos, sin, 0), this.#wall.n),
        full: Math.min(1, (far - d) / 0.58),
        ...this.#site.dyed({
          row: R.ivy,
          into: R.moss,
          share: 0.2,
          tone: isBright ? 0.05 : -0.08,
        }),
      });
    }
  }

  /** Sprays of roses: handfuls of blossoms close together, so that roses gather and never sprinkle. They keep to the edges of the open wall and thin out as they climb. */
  roses(sheet: Surface): void {
    const { roses, seed } = this.#how;
    const { care, like, uses } = this.#site;
    const isKept = care.tended > 0.8;
    const least = 0.8 - (0.22 + 0.2 * care.tended) * roses;
    const pale = like.flower === R.daisy ? -0.2 : -0.1;
    scatter(sheet, 8 + 5 * care.tended, seed + 1, (q, n, draw) => {
      const [x, y] = placeIn(this.#wall.back, ...q);
      if (this.#field(x, y) < 0.42) return;
      if (noise(x * 1.5 + 5, y * 1.4 + seed) < least) return;
      const many = (3 + 7 * draw()) * (isKept ? 1.7 : 1);
      uses.add("sown", draw, {
        p: along(q, n, 0.13),
        turn: facing(n, draw() * 6.28),
        full: Math.min(1, many / 16),
        mark: 1.12 * (isKept ? 1.4 : 1),
        size: 1.05,
        row: like.flower,
        tone: pale + wobble(draw, 0.06),
      });
    });
  }
}

/** Where a stem stands at a height. */
const runOf = (s: Stem, y: number): number =>
  s.x +
  s.lean * y * 0.4 +
  s.bow * Math.sin(y * 1.5 + s.o) -
  s.bow * Math.sin(s.o);

/** Whether the climber thrives all over the walls. */
export const isLushOf = ({ like, care }: Site): boolean =>
  like.green > 0.8 && care.broken < 0.4;

/** How high the stones go that a wall stands on. */
export function footOf({ isHut, t }: Site): number {
  if (isHut) return 0.2;
  return { stone: 0, logs: 0.5, plaster: 0.52, boards: 0.52 }[t.coat];
}

/** Lets a climber grow over a wall, and gives back how much of it there is at a point. */
export function creepOver(
  site: Site,
  wall: Wall,
  sheet: Surface,
  how: Creeping,
): (p: Vec3) => number {
  if (how.amount < -0.3) return NOWHERE;
  const creeper = new Creeper(site, wall, how);
  creeper.leaves(sheet);
  creeper.wood();
  creeper.runners();
  if (how.roses > 0) creeper.roses(sheet);
  return creeper.grownAt;
}
