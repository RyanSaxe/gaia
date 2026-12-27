// The window that one looks through: how large it is, and how many pixels of the screen
// lie in one of the page's.

export interface Size {
  readonly width: number;
  readonly height: number;
  readonly fine: number;
}

/** Milliseconds between two new sizes of the picture. Whoever drags the edge of a window gives it another size with every beat, and a new film each time would hold the picture up. In between the last picture is only cut or drawn larger. */
const REST = 120;
/** Pixels of the screen for each of the page's, at the most. */
const FINEST = 2;

/** Tells how large a canvas is. The browser says so itself when that changes: whoever asks a canvas has the whole page laid out first, in the middle of a beat. */
export function sizeOf(canvas: HTMLCanvasElement): () => Size {
  let [width, height] = [canvas.clientWidth, canvas.clientHeight];
  new ResizeObserver(() => {
    [width, height] = [canvas.clientWidth, canvas.clientHeight];
  }).observe(canvas);
  return () => ({
    width,
    height,
    fine: Math.min(FINEST, window.devicePixelRatio || 1),
  });
}

/** Follows the window. */
export class Screen {
  readonly #look: () => Size;
  #size: Size;
  #since = -Infinity;

  constructor(look: () => Size) {
    this.#look = look;
    this.#size = look();
  }

  get size(): Size {
    return this.#size;
  }

  /** Is asked before a picture is painted, and says whether its size has changed. */
  hasChanged(now: number): boolean {
    const { width, height, fine } = this.#look();
    // A window that is put away has no size.
    if (width <= 0 || height <= 0 || now - this.#since < REST) return false;
    const was = this.#size;
    if (width === was.width && height === was.height && fine === was.fine) {
      return false;
    }
    this.#size = { width, height, fine };
    this.#since = now;
    return true;
  }
}
