// The shadows of parts. A shadow is soft, so four marks stand for each part at most, and
// they are the same from wherever a map is made.

import type { Group } from "../../view/seen.ts";
import { PER_STAND, STILL } from "../../view/stand.ts";
import { type Call, Calls } from "../chip/calls.ts";
import { roomFor } from "./kept.ts";
import { ROW, squaresFor, writeRow } from "./row.ts";
import type { HeldRun, HeldUses } from "./uses.ts";

const LEVEL = 1;
/** Every mark is drawn, in full and as a whole. */
const ALL = {
  isShaded: false,
  leave: 0,
  near: 0,
  cut: 0,
  crown: 0,
} as const;

export class PartShadows {
  readonly #calls: Calls;
  #rows = new Float32Array(ROW * 256);
  #used = 0;

  constructor(gl: WebGL2RenderingContext, squares: WebGLBuffer) {
    this.#calls = new Calls(gl, ROW, squares);
  }

  begin(): void {
    this.#calls.begin();
    this.#used = 0;
  }

  addThings(
    uses: HeldUses,
    drape: number,
    stands: Float32Array,
    group: Group,
  ): void {
    for (const run of uses.runs) {
      if (!run.look.isCast) continue;
      for (let i = 0; i < group.count; i++) {
        const at = (group.first + i) * PER_STAND;
        this.#add(uses, run, { stands, at }, drape);
      }
    }
  }

  /** What lies in the world's own meters. */
  addStill(uses: HeldUses): void {
    for (const run of uses.runs) {
      if (run.look.isCast) this.#add(uses, run, { stands: STILL, at: 0 }, 0);
    }
  }

  #add(
    uses: HeldUses,
    run: HeldRun,
    stand: { readonly stands: Float32Array; readonly at: number },
    drape: number,
  ): void {
    const level = Math.min(LEVEL, run.levels);
    const slots = level === run.levels ? run.most : 4 ** level;
    const { page, strip } = uses.spot;
    const alike = {
      look: run.look,
      page,
      texture: strip.texture,
      isClumps: false,
      isShaded: false,
      isSmall: false,
    };
    for (let from = 0; from < run.count;) {
      const room = squaresFor(run.count - from, slots);
      const most = Math.max(1, Math.floor(room / slots));
      const count = Math.min(run.count - from, most);
      const i = this.#used++;
      this.#rows = roomFor(this.#rows, (i + 1) * ROW);
      const share = { from, count, slots, level };
      writeRow(this.#rows, i, { uses, run }, stand, { ...ALL, drape }, share);
      this.#calls.of({ ...alike, room }).show(this.#rows, i, 1);
      from += count;
    }
  }

  draw(prepare: (call: Call) => void): void {
    this.#calls.draw(false, (a, b) => a.id - b.id, prepare);
  }

  drop(): void {
    this.#calls.drop();
  }
}
