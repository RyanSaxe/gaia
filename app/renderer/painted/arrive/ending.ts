// The way out of a painting into the world, for the painter's room and for the
// easel in the meadow alike. The canvas is taken out of its frame and carried aside.
// Behind it, in the frame, stands the place itself, in the same size and at the same
// spot, for it is drawn there all the time. Then the person leaps straight through
// the solid wooden frame (with zero opacity fade) into the 3D world.
//
// Only where the same picture hangs behind the canvas, finished, there is nowhere to go:
// then he steps back, and his strokes give way to it where they are.

import { clamp } from "@gaia/numbers";

/** Milliseconds for the canvas slide, melting, reduced-motion fade, and hurry playback multiplier. */
const ASIDE = 640;
const SOFTLY = 620;
const CALM = 320;
const HURRY = 2.4;

/** Real-gravity first-person Clean Leap parameters (seconds & meters). */
export const PORTAL_LEAP = {
  /** Distance from eyes to the wooden easel plane at the start of the leap, in meters. */
  distance: 2.0,
  /** Brief natural knee bend before takeoff, in seconds. */
  dip: 0.12,
  /** Parabolic flight duration through the portal plane, in seconds. */
  flight: 0.48,
  /** Critically damped grass-landing knee settle, in seconds. */
  land: 0.26,
  /** Total leap duration in seconds. */
  total: 0.86,
  /** Peak forward travel into the 3D world, in meters. */
  maxForward: 2.2,
} as const;

export interface LeapPose {
  /** Meters moved forward into the 3D world since the start of the leap. */
  readonly forward: number;
  /** Vertical eye offset relative to standing eye height, in meters (positive = up). */
  readonly lift: number;
  /** True on the final frame once touchdown and knee settle are complete. */
  readonly isDone: boolean;
}

export interface LeapSample extends LeapPose {
  /** Exact 1/z pinhole perspective scale for the solid easel/room plane. */
  readonly easelScale: number;
  /** Vertical screen shift factor for the easel plane relative to eye height. */
  readonly easelDyMeters: number;
  /** True once all four wooden rails have physically cleared the viewport edges. */
  readonly easelCleared: boolean;
}

const smoothstep = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const easeOutCubic = (t: number): number => 1 - (1 - clamp(t, 0, 1)) ** 3;

/** Evaluates the Clean Leap (g = 9.8) camera and solid wooden frame projection at `elapsedSec`. */
export function portalLeapAt(
  elapsedSec: number,
  clearScale: number,
): LeapSample {
  const { distance: z0, dip, flight, total, maxForward } = PORTAL_LEAP;
  const tSec = clamp(elapsedSec, 0, total);
  const landStart = dip + flight;
  const peakH = 0.28;
  const dipDepth = 0.085;

  let zTravel = 0;
  let eyeY = 0;

  if (tSec < dip) {
    const u = tSec / dip;
    eyeY = -dipDepth * Math.sin(Math.PI * u * 0.5);
    zTravel = 0.16 * smoothstep(u);
  } else if (tSec < landStart) {
    const u = (tSec - dip) / flight;
    eyeY = (1 - u) * (1 - u) * -dipDepth + 4 * peakH * u * (1 - u);
    zTravel = 0.16 + 2.59 * (0.28 * u + 0.72 * smoothstep(u));
  } else {
    const lt = tSec - landStart;
    const k = 12.5;
    const settleU = clamp(lt / Math.max(0.001, total - landStart), 0, 1);
    const taper = 1 - smoothstep((settleU - 0.55) / 0.45);
    eyeY = -0.095 * (lt * k) * Math.exp(1 - lt * k) * taper;
    zTravel = 2.75 + 0.35 * easeOutCubic(settleU);
  }

  const dist = z0 - zTravel;
  const easelScale = dist <= 0.12 ? clearScale + 1 : z0 / dist;
  const easelCleared = dist <= 0.12 || easelScale >= clearScale;
  const easelDyMeters = eyeY / Math.max(0.45, dist);
  const isDone = elapsedSec >= total;
  const forward = easeOutCubic(clamp(zTravel / 3.1, 0, 1)) * maxForward;

  return {
    forward: isDone ? maxForward : forward,
    lift: isDone ? 0 : eyeY,
    isDone,
    easelScale,
    easelDyMeters,
    easelCleared,
  };
}

export interface EndingOrder {
  /** The layers with everything round the opening, with a hole for it. The world is drawn beneath them. */
  readonly around: readonly HTMLElement[];
  /** The painted canvas over that hole. */
  readonly canvas: HTMLElement;
  readonly isCalm: boolean;
  readonly isHurried: boolean;
  /** The canvas stays where it is and gives way to what is behind it. */
  readonly isMelting?: true;
  /** Drives the live 3D camera in sync with the first-person leap through the open portal. */
  readonly onLeap?: (pose: LeapPose) => void;
  /** Everything is gone. */
  readonly ended: () => void;
}

const softly = (duration: number): [Keyframe[], KeyframeAnimationOptions] => [
  [{ opacity: 1 }, { opacity: 0 }],
  { duration, fill: "forwards", easing: "ease-in-out" },
];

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

/** Minimum uniform scale around `origin` at which the inner portal hole completely encloses the viewport. */
function clearScaleFor(
  rect: Pick<DOMRect, "left" | "top" | "width" | "height">,
  viewport: { readonly width: number; readonly height: number },
): number {
  const hw = Math.max(1, rect.width / 2);
  const hh = Math.max(1, rect.height / 2);
  const cx = rect.left + hw;
  const cy = rect.top + hh;
  const need = Math.max(
    cx / hw,
    (viewport.width - cx) / hw,
    cy / hh,
    (viewport.height - cy) / hh,
  );
  return Math.max(1.8, need * 1.15);
}

export class Ending {
  readonly #order: EndingOrder;
  readonly #origin: readonly [number, number];
  readonly #clearScale: number;
  readonly #viewportHeight: number;
  #running: Animation[];
  #leapRaf = 0;
  #leapElapsed = 0;
  #leapLast = 0;
  #didLeap = false;
  #isHurried = false;
  /** Whether nothing hides the place any more. Whoever wants to walk may. */
  isAway = false;
  #isOver = false;

  constructor(order: EndingOrder) {
    const { canvas, isCalm, isHurried, isMelting } = order;
    this.#order = order;
    const rect = canvas.getBoundingClientRect();
    const viewW = typeof innerWidth === "number" ? innerWidth : 1280;
    const viewH = typeof innerHeight === "number" ? innerHeight : 720;
    this.#viewportHeight = viewH;
    this.#origin = [rect.left + rect.width / 2, rect.top + rect.height / 2];
    this.#clearScale = clearScaleFor(rect, { width: viewW, height: viewH });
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
    const { around, canvas, isCalm, isMelting } = this.#order;
    canvas.style.visibility = "hidden";
    if (around.length === 0 || isMelting) {
      this.#end();
      return;
    }
    if (isCalm) {
      this.#running = around.map((it) => it.animate(...softly(CALM)));
      this.#quicken();
      const [last] = this.#running;
      if (last === undefined) this.#end();
      else last.addEventListener("finish", () => this.#end(), { once: true });
      return;
    }
    this.#startLeap();
  }
  #startLeap(): void {
    const { around } = this.#order;
    const [ox, oy] = this.#origin;
    for (const it of around) {
      it.style.opacity = "1";
      it.style.transformOrigin = `${ox.toFixed(1)}px ${oy.toFixed(1)}px`;
      it.style.willChange = "transform";
    }
    this.#didLeap = true;
    this.#leapElapsed = 0;
    this.#leapLast = performance.now();
    const tick = (now: number): void => {
      if (this.#isOver) return;
      const dt = Math.min(0.05, Math.max(0, (now - this.#leapLast) / 1000));
      this.#leapLast = now;
      this.#leapElapsed += dt * (this.#isHurried ? HURRY : 1);
      const sample = portalLeapAt(this.#leapElapsed, this.#clearScale);
      const dyPx = sample.easelDyMeters * (this.#viewportHeight * 0.34);
      for (const it of around) {
        if (sample.easelCleared) {
          it.style.visibility = "hidden";
        } else {
          it.style.visibility = "visible";
          it.style.transform = `translate3d(0px,${dyPx.toFixed(2)}px,0px) scale(${sample.easelScale.toFixed(4)})`;
        }
      }
      if (sample.isDone) {
        this.#end();
      } else {
        this.#order.onLeap?.({
          forward: sample.forward,
          lift: sample.lift,
          isDone: false,
        });
        this.#leapRaf = requestAnimationFrame(tick);
      }
    };
    this.#leapRaf = requestAnimationFrame(tick);
  }
  #end(): void {
    if (this.#isOver) return;
    this.#isOver = true;
    this.isAway = true;
    if (this.#leapRaf !== 0) {
      cancelAnimationFrame(this.#leapRaf);
      this.#leapRaf = 0;
    }
    if (this.#didLeap) {
      this.#didLeap = false;
      this.#order.onLeap?.({
        forward: PORTAL_LEAP.maxForward,
        lift: 0,
        isDone: true,
      });
    }
    for (const it of this.#running) it.cancel();
    this.#running = [];
    this.#order.ended();
  }
}
