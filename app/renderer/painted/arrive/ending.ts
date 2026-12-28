// The way out of a painting into the world, for the painter's room and for the
// easel in the meadow alike. The canvas is taken out of its frame and carried aside.
// Behind it, in the frame, stands the place itself, in the same size and at the same
// spot, for it is drawn there all the time. Then what stands round the frame goes
// softly, and one is there. The eye never moves.
//
// Only where the same picture hangs behind the canvas, finished, there is nowhere to go:
// then he steps back, and his strokes give way to it where they are.

/** Milliseconds for the canvas and for stepping through the frame, for somebody who asked for less motion, and how much faster it goes for somebody in a hurry. */
const ASIDE = 760;
const STEP_IN = 540;
const SOFTLY = 620;
const CALM = 320;
const HURRY = 2.4;

export interface EndingOrder {
  /** The layers with everything round the opening, with a hole for it. The world is drawn beneath them. */
  readonly around: readonly HTMLElement[];
  /** The painted canvas over that hole. */
  readonly canvas: HTMLElement;
  readonly isCalm: boolean;
  readonly isHurried: boolean;
  /** The canvas stays where it is and gives way to what is behind it. */
  readonly isMelting?: true;
  /** Everything is gone. */
  readonly ended: () => void;
}

const softly = (duration: number): [Keyframe[], KeyframeAnimationOptions] => [
  [{ opacity: 1 }, { opacity: 0 }],
  { duration, fill: "forwards", easing: "ease-in-out" },
];
/** Steps straight through the frame opening so the walls and easel expand smoothly past the screen edges. */
function stepIn(
  around: HTMLElement,
  origin: readonly [number, number],
): Animation {
  around.style.transformOrigin = `${origin[0].toFixed(1)}px ${origin[1].toFixed(1)}px`;
  around.style.willChange = "transform, opacity";
  return around.animate(
    [
      { transform: "scale(1)", opacity: 1 },
      { transform: "scale(1.42)", opacity: 0 },
    ],
    {
      duration: STEP_IN,
      fill: "forwards",
      easing: "cubic-bezier(.32,0,.2,1)",
    },
  );
}
/** Out of the window to the right, with its shadow. */
function aside(canvas: HTMLElement): Animation {
  const { left, height } = canvas.getBoundingClientRect();
  const far = innerWidth - left + height * 0.12;
  canvas.style.boxShadow = `0 ${height * 0.012}px ${height * 0.05}px rgba(24,18,10,.42)`;
  return canvas.animate(
    [{ transform: "none" }, { transform: `translate3d(${far}px,0,0)` }],
    {
      duration: ASIDE,
      fill: "forwards",
      easing: "cubic-bezier(.58,.02,.48,.98)",
    },
  );
}

export class Ending {
  readonly #order: EndingOrder;
  readonly #origin: readonly [number, number];
  #running: Animation[];
  #isHurried = false;
  /** Whether nothing hides the place any more. Whoever wants to walk may. */
  isAway = false;
  #isOver = false;

  constructor(order: EndingOrder) {
    const { canvas, isCalm, isHurried, isMelting } = order;
    this.#order = order;
    const rect = canvas.getBoundingClientRect();
    this.#origin = [rect.left + rect.width / 2, rect.top + rect.height / 2];
    const first =
      isCalm || isMelting
        ? canvas.animate(...softly(isCalm ? CALM : SOFTLY))
        : aside(canvas);
    this.#running = [first];
    first.addEventListener("finish", () => this.#uncover(), { once: true });
    if (isHurried) this.hurry();
  }

  hurry(): void {
    this.#isHurried = true;
    this.#quicken();
  }
  /** At once, for a window that has another size now. */
  finish(): void {
    if (!this.isAway) this.#uncover();
    this.#end();
  }

  #quicken(): void {
    if (!this.#isHurried) return;
    for (const it of this.#running) it.updatePlaybackRate(HURRY);
  }
  #uncover(): void {
    if (this.#isOver) return;
    const { around, canvas, isCalm } = this.#order;
    canvas.style.visibility = "hidden";
    this.#running = around.map((it) =>
      isCalm ? it.animate(...softly(CALM)) : stepIn(it, this.#origin),
    );
    this.#quicken();
    const [last] = this.#running;
    if (last === undefined) this.#end();
    else last.addEventListener("finish", () => this.#end(), { once: true });
  }
  #end(): void {
    if (this.#isOver) return;
    this.#isOver = true;
    this.isAway = true;
    for (const it of this.#running) it.cancel();
    this.#running = [];
    this.#order.ended();
  }
}
