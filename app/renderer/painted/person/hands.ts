// Listens to the keys and the pointer. Whatever is open takes them first, and what it
// leaves is for whoever walks.

import type { HeldKeys } from "../easel/held.ts";
import type { Owner, ScreenSpot } from "../easel/owner.ts";
import type { Person } from "./person.ts";

/** Keys that would scroll the page, or leave it in some browsers. */
const SCROLLS = /^(?:arrow|page)/i;

type Taker = Pick<Owner, "forget" | "is" | "key" | "pointer" | "release">;

export interface Listeners {
  readonly canvas: HTMLCanvasElement;
  readonly owner: Taker;
  readonly person: Person;
  readonly keys: HeldKeys;
}

function onKeys({ owner, keys }: Listeners): void {
  window.addEventListener("keydown", (event) => {
    if (owner.key(event)) return;
    if (keys.press(event) && SCROLLS.test(event.key)) event.preventDefault();
  });
  window.addEventListener("keyup", (event) => {
    keys.release(event);
    owner.release(event);
  });
  window.addEventListener("blur", () => {
    keys.forget();
    owner.forget();
  });
}

const spotOf = ({ clientX, clientY }: MouseEvent): ScreenSpot => {
  const { innerWidth: width, innerHeight: height } = window;
  return { x: clientX / width, y: clientY / height, width, height };
};

/** Left mouse button or any touch finger (so a second finger can look around while a thumb holds the joystick). */
const isMeant = ({ isPrimary, button, pointerType }: PointerEvent): boolean =>
  button === 0 && (isPrimary || pointerType === "touch");

/** Pixels a held pointer must travel before turning the view, so tremors during a double-click never rotate the camera. */
export const DRAG_DEADZONE = 6;

interface HeldPointer {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  lastX: number;
  lastY: number;
  isDragging: boolean;
}

/** Clicks, and drags of the view. */
function onPointer({ canvas, owner, person }: Listeners): void {
  let isDown = false;
  let held: HeldPointer | undefined;
  const letGo = (): void => {
    const wasDragging = held?.isDragging === true;
    held = undefined;
    if (wasDragging) person.hold(false);
  };
  canvas.addEventListener("pointerdown", (event) => {
    if (!isMeant(event)) return;
    if (held !== undefined && event.pointerType === "touch") return;
    isDown = true;
    if (owner.pointer("down", event, spotOf(event))) return;
    held = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      isDragging: false,
    };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (owner.pointer("move", event, spotOf(event))) {
      // Something has opened under a view that is being dragged.
      if (held) letGo();
      return;
    }
    if (event.pointerId !== held?.pointerId) return;
    if (!held.isDragging) {
      const travel = Math.hypot(
        event.clientX - held.startX,
        event.clientY - held.startY,
      );
      if (travel < DRAG_DEADZONE) return;
      held.isDragging = true;
      person.hold(true);
    }
    person.drag(event.clientX - held.lastX, event.clientY - held.lastY);
    held.lastX = event.clientX;
    held.lastY = event.clientY;
  });
  // The letters of a board lie over the land, and a press beside them may end there.
  window.addEventListener("pointerup", (event) => {
    if (!isDown || !isMeant(event)) return;
    if (held !== undefined && event.pointerId !== held.pointerId) return;
    isDown = false;
    if (held) letGo();
    owner.pointer("up", event, spotOf(event));
  });
  canvas.addEventListener("pointercancel", ({ isPrimary, pointerId }) => {
    if (held !== undefined && pointerId !== held.pointerId) return;
    if (held === undefined && !isPrimary) return;
    isDown = false;
    letGo();
  });
  // Onto the letters of a board, or out of the window.
  canvas.addEventListener("pointerleave", (event) => {
    if (owner.is !== "walking") owner.pointer("move", event, spotOf(event));
  });
  canvas.addEventListener(
    "wheel",
    (event) => void owner.pointer("wheel", event, spotOf(event)),
    { passive: true },
  );
}

export function listen(listeners: Listeners): void {
  onKeys(listeners);
  onPointer(listeners);
}
