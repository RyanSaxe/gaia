// Fitted stones on a wall. Their color drifts in broad soft areas, a meter or two
// across, and hardly from stone to stone. What draws them is the shade in their
// joints, which comes and goes.

import { type Draw, wobble } from "../beds/chance.ts";
import { type Vec3, drawsFrom, fbm, smooth } from "@gaia/numbers";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Turn } from "../paint/turns.ts";
import type { Matrix4 } from "../three.ts";
import { STONES, setIn } from "./fabric.ts";
import type { Site } from "./site.ts";
import { type Run, outOf, placeIn, wayIn } from "./space.ts";
import { oriented } from "./turns.ts";

/** The part of a frame's face that stones are fitted into, and how far before the face they lie. */
export interface Face {
  readonly frame: Matrix4;
  readonly x: readonly [from: number, to: number];
  readonly y: readonly [from: number, to: number];
  readonly z: number;
  readonly seed: number;
}

export interface Fitting {
  /** How high a course is, and how long a stone. */
  readonly course?: number;
  readonly long?: number;
  readonly row?: number;
  readonly tone?: number;
  /** How much of the wall is drawn at all, 0 to 1. The rest melts into the wash. */
  readonly draw?: number;
  /** Whether a stone may lie there. */
  readonly keep?: (x: number, y: number) => boolean;
  /** How far its color drifts. */
  readonly vary?: number;
  /** Whether long and short blocks go up both ends. */
  readonly hasQuoins?: boolean;
}

const FITTING = {
  course: 0.15,
  long: 0.3,
  row: R.stone,
  tone: -0.1,
  draw: 1,
  keep: (): boolean => true,
  vary: 0.14,
  hasQuoins: false,
} as const;

class Mason {
  readonly #site: Site;
  readonly #face: Face;
  readonly #how: Required<Fitting>;
  readonly #draw: Draw;
  readonly #n: Vec3;
  readonly #turn: Turn;
  readonly #rows: number;
  /** How high one course came out. */
  readonly #h: number;
  /** The stretches of each course that runs of stones already fill. */
  readonly #filled: readonly Run[][];

  constructor(site: Site, face: Face, how: Fitting) {
    this.#site = site;
    this.#face = face;
    this.#how = { ...FITTING, ...how };
    this.#draw = drawsFrom(face.seed);
    this.#n = outOf(face.frame);
    this.#turn = oriented(wayIn(face.frame, 1, 0, 0), this.#n);
    const [y0, y1] = face.y;
    this.#rows = Math.max(1, Math.round((y1 - y0) / this.#how.course));
    this.#h = (y1 - y0) / this.#rows;
    this.#filled = Array.from({ length: this.#rows }, () => []);
  }

  #place(x: number, y: number): Vec3 {
    return placeIn(this.#face.frame, x, y, this.#face.z);
  }

  /** How strongly a place is drawn, how strongly its joints are, and the drift of color over the whole wall. */
  #about(
    x: number,
    y: number,
  ): { readonly here: number; readonly joints: number; readonly tone: number } {
    const { draw, tone, vary } = this.#how;
    const p = this.#place(x, y);
    const u = p[0] * 0.9 - p[2] * 0.8 + this.#face.seed * 0.13;
    const here = smooth(
      0.34,
      0.5,
      fbm(u * 0.55 + 30, y * 0.62, 2) + 0.42 * (draw - 0.5),
    );
    return {
      here,
      joints:
        here * smooth(0.3, 0.52, fbm(u * 1.1 + 60, y * 1.2, 2) + 0.16 * draw),
      tone: tone + (fbm(u * 0.42, y * 0.5 + 4, 3) - 0.5) * vary * 1.7,
    };
  }

  /** Lays runs of stones, wherever a whole one is kept. */
  runs(): void {
    const { long, hasQuoins } = this.#how;
    const h = this.#h;
    const [x0, x1] = this.#face.x;
    const wide = STONES.wide * h;
    const ends = hasQuoins ? long * 1.4 : 0.02;
    const many = Math.floor((x1 - x0 - 2 * ends - 0.5 * h) / wide);
    const from = (x0 + x1 - many * wide) / 2;
    const first = Math.floor(this.#draw() * 40);
    for (let j = 0; j + STONES.rows <= this.#rows; j += STONES.rows) {
      const y = this.#face.y[0] + (j + STONES.rows / 2) * h;
      for (let i = 0; i < many; i++) {
        const x = from + (i + 0.5) * wide;
        if (this.#isKept(x, y, wide)) this.#run(x, y, j, first + i * 5 + j * 4);
      }
    }
  }

  #isKept(x: number, y: number, wide: number): boolean {
    return [-0.5, -0.25, 0, 0.25, 0.5].every((a) =>
      [-1.5, -0.5, 0.5, 1.5].every((b) =>
        this.#how.keep(x + a * wide, y + b * this.#h),
      ),
    );
  }

  #run(x: number, y: number, j: number, nth: number): void {
    const { row } = this.#how;
    const { here, joints, tone } = this.#about(x, y);
    const h = this.#h;
    const half = (STONES.wide * h) / 2;
    for (let k = 0; k < STONES.rows; k++) {
      const by = setIn(k) * h;
      this.#filled[j + STONES.rows - 1 - k]?.push([
        x - half + by,
        x + half + by,
      ]);
    }
    const full = (0.62 * here + 2.1 * joints) / 2.72;
    if (full <= 0.06) return;
    this.#site.uses.addNth(row === R.clay ? "bricks" : "stones", nth, {
      p: this.#place(x, y),
      turn: this.#turn,
      size: h,
      full,
      row,
      tone,
    });
  }

  /** Lays stones one by one where no run fits. */
  singles(): void {
    const { long } = this.#how;
    const [x0, x1] = this.#face.x;
    for (let j = 0; j < this.#rows; j++) {
      const runs = this.#filled[j] as Run[];
      const y = this.#face.y[0] + (j + 0.5) * this.#h;
      let x = x0 - (this.#draw() * long) / 2;
      for (let isFirst = true; x < x1 - 0.03; isFirst = false) {
        const run = runs.find(([a, b]) => x > a - 0.04 && x < b - 0.01);
        if (run) {
          x = run[1];
          continue;
        }
        const { from, len, isCorner } = this.#next(x, j, isFirst);
        const next = runs.find(([a]) => a > from)?.[0] ?? Infinity;
        x = from + (from + len > next - long * 0.3 ? next - from : len);
        this.#single([from, x], y, isCorner);
      }
    }
  }

  /** Where the next stone begins and how long it is. Blocks at the corners are long and short by turns. */
  #next(
    x: number,
    j: number,
    isFirst: boolean,
  ): {
    readonly from: number;
    readonly len: number;
    readonly isCorner: boolean;
  } {
    const { long, hasQuoins } = this.#how;
    const [x0, x1] = this.#face.x;
    const len = long * (0.6 + 0.8 * this.#draw());
    if (hasQuoins && isFirst) {
      const block = long * (j % 2 > 0 ? 1.25 : 0.72);
      return { from: x0, len: block, isCorner: true };
    }
    const isCorner = hasQuoins && x1 - x < long * 1.5;
    return { from: x, len: isCorner ? x1 - x : len, isCorner };
  }

  #single([from, to]: Run, y: number, isCorner: boolean): void {
    const { row, keep } = this.#how;
    const draw = this.#draw;
    const h = this.#h;
    const [x0, x1] = this.#face.x;
    const a = Math.max(x0, from);
    const b = Math.min(x1, to);
    const c = (a + b) / 2;
    const half = (b - a) / 2;
    if (half < 0.025 || !keep(c, y)) return;
    const { here, joints, tone: drift } = this.#about(c, y);
    const isOdd = draw() < 0.066;
    const tone = drift + wobble(draw, 0.045) + (isCorner ? 0.035 : 0);
    if (draw() < here * (isCorner || isOdd ? 1 : 0.62)) {
      this.#lay([c, y], [half * 1.05, (h / 2) * 3.5], {
        mark: MARK.flat,
        row: isOdd ? this.#oddRow : row,
        tone,
        lift: 0.008,
        askew: wobble(draw, 0.02),
      });
    }
    this.#joints([a, b], y, tone, joints);
  }

  /** A soft line of shade beneath a stone and beside it, strong where the wall is drawn and lost where it is not. */
  #joints([a, b]: Run, y: number, tone: number, joints: number): void {
    const { row } = this.#how;
    const draw = this.#draw;
    const h = this.#h;
    const c = (a + b) / 2;
    const half = (b - a) / 2;
    const joint = { mark: MARK.streak, row };
    if (draw() < joints) {
      const size = [half * 1.12, 0.009 + 0.007 * draw() + 0.012 * h] as const;
      this.#lay([c, y - h / 2], size, {
        ...joint,
        tone: tone - 0.13 - 0.05 * joints,
        lift: 0.012,
        askew: wobble(draw, 0.03),
      });
    }
    if (b < this.#face.x[1] - 0.02 && draw() < joints * 0.85) {
      this.#lay([b, y], [h * 0.5, 0.008 + 0.007 * draw()], {
        ...joint,
        tone: tone - 0.12 - 0.05 * joints,
        lift: 0.012,
        askew: wobble(draw, 0.12),
        isUpright: true,
      });
    }
    if (row === R.clay || draw() >= joints * 0.4) return;
    this.#lay([c, y + h * 0.36], [half * 0.8, 0.012], {
      ...joint,
      tone: tone + 0.055,
      lift: 0.011,
      askew: wobble(draw, 0.03),
    });
  }

  /** The ramp of the few stones that differ. */
  get #oddRow(): number {
    return this.#how.row === R.clay ? R.timber : R.lichen;
  }

  #lay(
    [x, y]: readonly [number, number],
    [w, h]: readonly [number, number],
    { askew, isUpright = false, ...look }: Stroke,
  ): void {
    const { frame } = this.#face;
    this.#site.paint.bags.solids.add({
      ...look,
      p: this.#place(x, y),
      n: this.#n,
      dir: isUpright ? wayIn(frame, askew, 1, 0) : wayIn(frame, 1, askew, 0),
      w,
      h,
      face: 0,
      seed: this.#draw(),
    });
  }
}

/** One touch of the brush on a stone, and how far it leans. */
interface Stroke {
  readonly mark: number;
  readonly row: number;
  readonly tone: number;
  readonly lift: number;
  readonly askew: number;
  readonly isUpright?: boolean;
}

export function masonry(site: Site, face: Face, how: Fitting = {}): void {
  const mason = new Mason(site, face, how);
  mason.runs();
  mason.singles();
}
