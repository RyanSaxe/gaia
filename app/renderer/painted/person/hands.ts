// Listens to the keys and the pointer of whoever walks.

import type { HeldKeys } from "../easel/held.ts";
import type { Person } from "./person.ts";

/** Keys that would scroll the page, or leave it in some browsers. */
const SCROLLS = /^(?:arrow|page)/i;

function onKeys(keys: HeldKeys): void {
  window.addEventListener("keydown", (event) => {
    if (keys.press(event) && SCROLLS.test(event.key)) event.preventDefault();
  });
  window.addEventListener("keyup", (event) => keys.release(event));
  window.addEventListener("blur", () => keys.forget());
}

/** Drags the view with the pointer that went down first. */
function onPointer(canvas: HTMLCanvasElement, person: Person): void {
  let held: { readonly id: number; x: number; y: number } | undefined;
  const end = ({ pointerId }: PointerEvent): void => {
    if (pointerId !== held?.id) return;
    held = undefined;
    person.hold(false);
  };
  canvas.addEventListener("pointerdown", ({ pointerId, clientX, clientY }) => {
    if (held) return;
    held = { id: pointerId, x: clientX, y: clientY };
    canvas.setPointerCapture(pointerId);
    person.hold(true);
  });
  canvas.addEventListener("pointermove", ({ pointerId, clientX, clientY }) => {
    if (pointerId !== held?.id) return;
    person.drag(clientX - held.x, clientY - held.y);
    [held.x, held.y] = [clientX, clientY];
  });
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
}

export function listen(
  canvas: HTMLCanvasElement,
  { person, keys }: { readonly person: Person; readonly keys: HeldKeys },
): void {
  onKeys(keys);
  onPointer(canvas, person);
}
