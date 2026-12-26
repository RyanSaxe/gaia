// Makes a place ready for somebody who comes there from afar: what stands there, its
// shadows, and all that the graphics chip does for the first time. It goes on in small
// steps while nothing of the walk is shown, so that the first picture is like any other.

import type { Eye, Lens } from "@gaia/draw";

/** A picture is rehearsed in so many parts each way. */
const PARTS = 3;

export interface ArrivalOptions {
  readonly eye: Eye;
  /** Resolves once all is loaded that somebody there sees, or with false when somebody went elsewhere meanwhile. */
  readonly load: () => Promise<boolean>;
  /** Makes a slice of the shadows there, and says whether they are ready. */
  readonly shade: (eye: Eye) => boolean;
  /** Paints a picture that nobody sees. */
  readonly rehearse: (eye: Eye, lens: Pick<Lens, "upright">) => void;
  /** The lens and the form of the picture there. */
  readonly lens: Pick<Lens, "height" | "upright" | "width">;
}

/** The part of a view in a row and a column, from the upper left, as a view of its own. */
function partOf(
  eye: Eye,
  { upright, width, height }: ArrivalOptions["lens"],
  part: number,
): { readonly eye: Eye; readonly upright: number } {
  const column = (part % PARTS) - (PARTS - 1) / 2;
  const row = Math.floor(part / PARTS) - (PARTS - 1) / 2;
  const across = 2 * Math.atan((Math.tan(upright / 2) * width) / height);
  return {
    eye: {
      ...eye,
      yaw: eye.yaw - (column * across) / PARTS,
      pitch: eye.pitch - (row * upright) / PARTS,
    },
    upright: upright / PARTS,
  };
}

export class Arrival {
  readonly #options: ArrivalOptions;
  /** Undefined while it is loading. */
  #isLoaded: boolean | undefined;
  #part = 0;

  constructor(options: ArrivalOptions) {
    this.#options = options;
    void options.load().then((isLoaded) => {
      this.#isLoaded = isLoaded;
    });
  }

  /** Goes on for a moment, once a picture. True when all is ready, false when it was given up for another place, and undefined until then. */
  step(): boolean | undefined {
    if (this.#isLoaded !== true) return this.#isLoaded;
    const { eye, shade, rehearse, lens } = this.#options;
    if (this.#part === 0 && !shade(eye)) return undefined;
    if (this.#part === PARTS ** 2) return true;
    const part = partOf(eye, lens, this.#part++);
    rehearse(part.eye, part);
    return undefined;
  }
}
