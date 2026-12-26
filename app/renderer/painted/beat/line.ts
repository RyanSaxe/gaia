// The line of pictures that the graphics chip has not finished. They are handed to it
// faster than a slow one paints them, and the browser lets four or five wait. Each of
// those is old by the time it is seen, and that is felt with every turn of the mouse.

import { type Rhythm, STEADY, isInRhythm, rhythmAt } from "./rhythm.ts";

/** Pictures that may be with the chip at once: one that it paints, one that it finds ready when that is done, and one that the page and the browser are still busy with. With two, the chip was often idle where the page takes most of a beat. */
const MOST = 3;
/** Milliseconds after which a picture no longer holds up the next one, even if nobody has said that it is finished. */
const PATIENCE = 500;

/** It only ever asks, since waiting for the chip would hold up the walk. All times are those of the beats, in milliseconds. */
export class Line {
  readonly #gl: WebGL2RenderingContext;
  readonly #unfinished: { readonly end: WebGLSync; readonly at: number }[] = [];
  #rhythm: Rhythm = STEADY;
  #last = -Infinity;

  constructor(gl: WebGL2RenderingContext) {
    this.#gl = gl;
  }

  /**
   * Whether this beat gets a picture: it has its turn, and the chip would paint it soon.
   * If not, the beat goes by without one, and the next picture shows where the person is
   * by then. It is asked once on every beat. Only a walk shows what the chip can do,
   * since a page on the easel is hardly painted anew, so around the easel the
   * steady rhythm holds.
   */
  hasRoom(now: number, isWalk = true): boolean {
    this.#forgetFinished();
    const [oldest] = this.#unfinished;
    const hasRoom =
      oldest === undefined ||
      this.#unfinished.length < MOST ||
      now - oldest.at > PATIENCE;
    const since = now - this.#last;
    const isIdle = oldest === undefined;
    this.#rhythm = isWalk
      ? rhythmAt(this.#rhythm, { now, since, isIdle, hasRoom })
      : { ...STEADY, proof: this.#rhythm.proof, from: now };
    return hasRoom && isInRhythm(this.#rhythm, since);
  }

  #forgetFinished(): void {
    const gl = this.#gl;
    for (let [first] = this.#unfinished; first; [first] = this.#unfinished) {
      const status = gl.getSyncParameter(first.end, gl.SYNC_STATUS) as GLenum;
      if (status === gl.UNSIGNALED) return;
      gl.deleteSync(first.end);
      this.#unfinished.shift();
    }
  }

  /** Is told as soon as a picture has been handed over. */
  sent(now: number): void {
    const gl = this.#gl;
    this.#last = now;
    // These have been silent for too long, and the count goes on once they are reported.
    if (this.#unfinished.length >= MOST) return;
    const end = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    // There is none once the browser has taken the chip away.
    if (end) this.#unfinished.push({ end, at: now });
    gl.flush();
  }
}
