// Listens to the keys and the pointer of whoever walks.

import type { HeldKeys } from "../easel/held.ts";
import type { PictureSpot } from "../go/ray.ts";
import type { Person } from "./person.ts";

/** Keys that would scroll the page, or leave it in some browsers. */
const SCROLLS = /^(?:arrow|page)/i;
/** A press that moves farther (in pixels, a finger is less exact) or lasts longer (in milliseconds) is no click. */
const CLICK = { far: 6, finger: 12, long: 500 } as const;
/** A second click belongs to the first if it comes so soon after it and so near to it. */
const TWICE = { soon: 360, near: 28 } as const;

export interface Clicks {
  /** Somebody clicked on a spot of the picture. */
  readonly once: (spot: PictureSpot) => void;
  /** And right after it once more. */
  readonly twice: () => void;
}

function onKeys(keys: HeldKeys): void {
  window.addEventListener("keydown", (event) => {
    if (keys.press(event) && SCROLLS.test(event.key)) event.preventDefault();
  });
  window.addEventListener("keyup", (event) => keys.release(event));
  window.addEventListener("blur", () => keys.forget());
}

type At = Pick<PointerEvent, "clientX" | "clientY" | "timeStamp">;
const gap = (a: At, b: At): number =>
  Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

/** Drags the view with the pointer that went down first, and tells drags from clicks. */
function onPointer(
  canvas: HTMLCanvasElement,
  person: Person,
  { once, twice }: Clicks,
): void {
  let held: { readonly down: PointerEvent; last: At; far: number } | undefined;
  let clicked: At | undefined;
  const click = (at: PointerEvent): void => {
    const isSecond =
      clicked !== undefined &&
      at.timeStamp - clicked.timeStamp < TWICE.soon &&
      gap(at, clicked) < TWICE.near;
    clicked = isSecond ? undefined : at;
    if (isSecond) {
      twice();
      return;
    }
    const { width, height } = canvas.getBoundingClientRect();
    once({ x: at.offsetX / width, y: at.offsetY / height });
  };
  const end = (event: PointerEvent): void => {
    if (event.pointerId !== held?.down.pointerId) return;
    const { down, far } = held;
    held = undefined;
    person.hold(false);
    const most = event.pointerType === "touch" ? CLICK.finger : CLICK.far;
    const isShort = event.timeStamp - down.timeStamp < CLICK.long;
    if (event.type === "pointerup" && far < most && isShort) click(event);
  };
  canvas.addEventListener("pointerdown", (event) => {
    if (held || event.button !== 0) return;
    held = { down: event, last: event, far: 0 };
    canvas.setPointerCapture(event.pointerId);
    person.hold(true);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== held?.down.pointerId) return;
    const { clientX, clientY } = held.last;
    person.drag(event.clientX - clientX, event.clientY - clientY);
    held.last = event;
    held.far = Math.max(held.far, gap(event, held.down));
  });
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
}

export function listen(
  canvas: HTMLCanvasElement,
  { person, keys }: { readonly person: Person; readonly keys: HeldKeys },
  clicks: Clicks,
): void {
  onKeys(keys);
  onPointer(canvas, person, clicks);
}
