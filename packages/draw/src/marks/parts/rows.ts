// The rows of the marks of parts and clumps. Things and pieces keep theirs, and what of
// them lies in view goes into the calls of a picture. Until somebody has to choose
// anew, a picture asks only what is in view.

import type { Planes } from "../../view/camera.ts";
import { PER_STAND } from "../../view/stand.ts";
import { type Call, Calls, type Order } from "../chip/calls.ts";
import { Chooser } from "./chooser.ts";
import { type Kept, type Moment, roomFor } from "./kept.ts";
import { AT, ROW, squaresFor } from "./row.ts";

const hard: Order = (a, b) =>
  Number(a.isSmall) - Number(b.isSmall) ||
  Number(b.isShaded) - Number(a.isShaded) ||
  Number(a.isClumps) - Number(b.isClumps) ||
  a.look.number - b.look.number ||
  a.id - b.id;
const soft: Order = (a, b) =>
  Number(a.isSmall) - Number(b.isSmall) ||
  Number(a.isShaded) - Number(b.isShaded) ||
  a.look.number - b.look.number ||
  a.id - b.id;

/** So many marks a row may have to be drawn whole although the edge of the view cuts it. To cut it would take longer. */
const WHOLE = 256;

/** What `cutting` says of a ball that is out of view. */
const OUT = -1;
/** All sides of the view, one bit for each. */
const ALL = 0b111111;

/** Which sides of the view cut a ball, one bit for each: none if all of it is in view. Only the sides `among` are asked, since what cuts nothing of a whole cuts none of its parts. */
function cutting(
  planes: Planes,
  balls: Float32Array,
  i: number,
  among: number,
): number {
  const o = i * 4;
  const x = balls[o] as number;
  const y = balls[o + 1] as number;
  const z = balls[o + 2] as number;
  const r = balls[o + 3] as number;
  let cuts = 0;
  for (let side = 0; among >> side > 0; side++) {
    if (((among >> side) & 1) === 0) continue;
    const p = side * 4;
    const away =
      (planes[p] as number) * x +
      (planes[p + 1] as number) * y +
      (planes[p + 2] as number) * z +
      (planes[p + 3] as number);
    if (away < -r) return OUT;
    if (away < r) cuts |= 1 << side;
  }
  return cuts;
}

export class PartRows {
  readonly #calls: Calls;
  readonly #chooser: Chooser;
  #planes!: Planes;
  /** Rows of this picture that the edge of the view cuts. */
  #cuts = new Float32Array(ROW * 256);
  #cut = 0;

  constructor(gl: WebGL2RenderingContext, squares: WebGLBuffer) {
    this.#calls = new Calls(gl, ROW, squares);
    this.#chooser = new Chooser(this.#calls);
  }

  begin(planes: Planes): void {
    this.#calls.begin();
    this.#planes = planes;
    this.#cut = 0;
  }

  /** Whether the rows kept for a stand, some uses and `how` they are drawn are still the ones that would be chosen now. */
  holds(
    kept: Kept,
    now: Moment,
    stands: Float32Array,
    at: number,
    near: object | undefined,
    far: object | undefined,
    how: number,
  ): boolean {
    return (
      kept.since.holds(now, near, far, how) && stoodAt(kept.stand, stands, at)
    );
  }

  /** Begins to choose them anew. The chooser takes what is added until `close`. */
  open(
    kept: Kept,
    now: Moment,
    stands: Float32Array,
    at: number,
    near: object | undefined,
    far: object | undefined,
    how: number,
  ): Chooser {
    kept.stand.set(stands.subarray(at, at + PER_STAND));
    kept.since.start(now, near, far, how);
    this.#chooser.open(kept, now);
    return this.#chooser;
  }

  close(kept: Kept): void {
    kept.since.slack = this.#chooser.close();
  }

  /** Puts what is in view of the rows into this picture. */
  place(kept: Kept): void {
    if (kept.count === 0) return;
    const cuts = cutting(this.#planes, kept.ball, 0, ALL);
    if (cuts === OUT) return;
    if (cuts === 0) {
      for (let i = 0; i < kept.count;) {
        const alike = kept.alike[i] as number;
        (kept.calls[i] as Call).show(kept.rows, i, alike);
        i += alike;
      }
      return;
    }
    for (let i = 0; i < kept.count; i++) this.#placeRow(kept, i, cuts);
  }

  #placeRow(kept: Kept, i: number, among: number): void {
    const cuts = cutting(this.#planes, kept.balls, i, among);
    if (cuts === OUT) return;
    const o = i * ROW;
    const marks =
      (kept.rows[o + AT.count] as number) * (kept.rows[o + AT.slots] as number);
    if (cuts === 0 || marks <= WHOLE) {
      (kept.calls[i] as Call).show(kept.rows, i, 1);
    } else {
      this.#trim(kept, i, cuts);
    }
  }

  /** Puts a row into this picture without its blocks that are out of view. */
  #trim(kept: Kept, i: number, among: number): void {
    const first = kept.of[i * 3] as number;
    const blocks = kept.of[i * 3 + 1] as number;
    const each = kept.of[i * 3 + 2] as number;
    const count = kept.rows[i * ROW + AT.count] as number;
    const end = first + count;
    // A row may begin and end within a block.
    let from = -1;
    for (let b = Math.floor(first / each); b * each < end; b++) {
      const start = Math.max(first, b * each);
      const cuts = cutting(this.#planes, kept.blocks, blocks + b, among);
      const isSeen = cuts !== OUT;
      if (isSeen && from < 0) from = start;
      if (!isSeen && from >= 0) {
        this.#part(kept, i, from - first, start - from);
        from = -1;
      }
    }
    if (from === first) (kept.calls[i] as Call).show(kept.rows, i, 1);
    else if (from >= 0) this.#part(kept, i, from - first, end - from);
  }

  /** Draws so many uses of a row from one of them on. */
  #part(kept: Kept, i: number, from: number, count: number): void {
    const call = kept.calls[i] as Call;
    const o = i * ROW;
    const slots = kept.rows[o + AT.slots] as number;
    for (let done = 0; done < count;) {
      const room = squaresFor(count - done, slots);
      const most = Math.max(1, Math.floor(room / slots));
      const take = Math.min(count - done, most);
      const to = this.#cut++;
      this.#cuts = roomFor(this.#cuts, (to + 1) * ROW);
      const cuts = this.#cuts;
      cuts.set(kept.rows.subarray(o, o + ROW), to * ROW);
      cuts[to * ROW + AT.start] =
        (kept.rows[o + AT.start] as number) + from + done;
      cuts[to * ROW + AT.count] = take;
      this.#calls.sized(call, room).show(cuts, to, 1);
      done += take;
    }
  }

  draw(isSoft: boolean, prepare: (call: Call) => void): void {
    this.#calls.draw(isSoft, isSoft ? soft : hard, prepare);
  }

  drop(): void {
    this.#calls.drop();
  }
}

function stoodAt(was: Float32Array, stands: Float32Array, at: number): boolean {
  for (let i = 0; i < PER_STAND; i++) {
    if (was[i] !== stands[at + i]) return false;
  }
  return true;
}
