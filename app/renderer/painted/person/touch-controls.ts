// Touch-only navigation controls: a bottom-right analog thumbstick while walking
// and compact top-right Map / Close buttons for touch screens. Hidden completely
// on desktop mouse/keyboard devices so the world stays free of overlays.

import "./touch-controls.css";
import type { Owner, State } from "../easel/owner.ts";
import type { Person } from "./person.ts";

/** Maximum knob travel in CSS pixels from the center of the stick. */
const MAX_RADIUS = 36;
/** Fractional radial deadzone below which tiny thumb tremors do not walk. */
const DEADZONE = 0.12;
/** Fractional radial push above which walking steps up to a brisk jog. */
const RUN_THRESHOLD = 0.88;

export interface StickOutput {
  readonly ahead: number;
  readonly aside: number;
  readonly run: boolean;
  readonly offsetX: number;
  readonly offsetY: number;
}

/** Maps raw pointer offset (dx, dy in CSS px) from stick center to clamped analog movement and knob position. */
export function stickVector(
  dx: number,
  dy: number,
  maxRadius = MAX_RADIUS,
): StickOutput {
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, maxRadius);
  const ratio = dist > 0 ? clamped / dist : 0;
  const offsetX = dx * ratio;
  const offsetY = dy * ratio;
  const mag = maxRadius > 0 ? clamped / maxRadius : 0;
  if (mag < DEADZONE) {
    return { ahead: 0, aside: 0, run: false, offsetX, offsetY };
  }
  const scaled = (mag - DEADZONE) / (1 - DEADZONE);
  const nx = dist > 0 ? dx / dist : 0;
  const ny = dist > 0 ? dy / dist : 0;
  return {
    ahead: -ny * scaled,
    aside: nx * scaled,
    run: mag >= RUN_THRESHOLD,
    offsetX,
    offsetY,
  };
}

const MAP_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>`;
const CLOSE_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
const stopEvent = (event: Event): void => {
  event.stopPropagation();
};

export interface TouchControlsOrder {
  readonly owner: Pick<Owner, "is" | "turn" | "back" | "onState">;
  readonly person: Pick<Person, "steer">;
}

/** Mounts touch-only controls onto document.body and returns a cleanup function. */
export function mountTouchControls({
  owner,
  person,
}: TouchControlsOrder): () => void {
  const root = document.createElement("div");
  root.className = "gaia-touch-root";

  const actions = document.createElement("div");
  actions.className = "gaia-touch-actions";

  const mapBtn = document.createElement("button");
  mapBtn.type = "button";
  mapBtn.className = "gaia-touch-btn";
  mapBtn.setAttribute("aria-label", "Open map");
  mapBtn.innerHTML = `${MAP_ICON}<span>Map</span>`;

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "gaia-touch-btn";
  closeBtn.setAttribute("aria-label", "Return to world");
  closeBtn.innerHTML = CLOSE_ICON;
  closeBtn.hidden = true;

  actions.append(mapBtn, closeBtn);

  const stick = document.createElement("div");
  stick.className = "gaia-touch-stick";
  stick.setAttribute("role", "slider");
  stick.setAttribute("aria-label", "Walk joystick");
  stick.dataset["active"] = "false";
  stick.dataset["running"] = "false";

  const knob = document.createElement("div");
  knob.className = "gaia-touch-knob";
  stick.append(knob);

  root.append(actions, stick);
  document.body.append(root);

  const coarse = matchMedia("(pointer: coarse)");
  let sawTouch = coarse.matches;
  const syncTouch = (): void => {
    root.dataset["touch"] = sawTouch ? "true" : "false";
  };
  syncTouch();

  const onFirstTouch = (event: PointerEvent): void => {
    if (event.pointerType === "touch" && !sawTouch) {
      sawTouch = true;
      syncTouch();
    }
  };
  const onCoarseChange = (): void => {
    if (coarse.matches) sawTouch = true;
    syncTouch();
  };
  window.addEventListener("pointerdown", onFirstTouch, {
    capture: true,
    passive: true,
  });
  coarse.addEventListener("change", onCoarseChange);

  let activeId: number | undefined;
  let center:
    | { readonly x: number; readonly y: number; readonly maxR: number }
    | undefined;

  const resetStick = (): void => {
    activeId = undefined;
    center = undefined;
    stick.dataset["active"] = "false";
    stick.dataset["running"] = "false";
    knob.style.transform = "translate3d(0, 0, 0)";
    person.steer(0, 0, false);
  };

  const applyStick = (clientX: number, clientY: number): void => {
    if (center === undefined) return;
    const out = stickVector(
      clientX - center.x,
      clientY - center.y,
      center.maxR,
    );
    knob.style.transform = `translate3d(${out.offsetX.toFixed(1)}px, ${out.offsetY.toFixed(1)}px, 0)`;
    stick.dataset["running"] = out.run ? "true" : "false";
    person.steer(out.ahead, out.aside, out.run);
  };

  stick.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    event.preventDefault();
    if (activeId !== undefined) return;
    const rect = stick.getBoundingClientRect();
    activeId = event.pointerId;
    center = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      maxR: Math.max(24, rect.width * 0.32),
    };
    stick.dataset["active"] = "true";
    try {
      stick.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or cancelled pointer events may not have an active OS pointer to capture.
    }
    applyStick(event.clientX, event.clientY);
  });

  stick.addEventListener("pointermove", (event) => {
    if (event.pointerId !== activeId) return;
    event.stopPropagation();
    event.preventDefault();
    applyStick(event.clientX, event.clientY);
  });

  const endStick = (event: PointerEvent): void => {
    if (event.pointerId !== activeId) return;
    event.stopPropagation();
    resetStick();
  };
  stick.addEventListener("pointerup", endStick);
  stick.addEventListener("pointercancel", endStick);
  stick.addEventListener("lostpointercapture", endStick);

  for (const btn of [mapBtn, closeBtn]) {
    btn.addEventListener("pointerdown", stopEvent);
    btn.addEventListener("pointerup", stopEvent);
  }
  mapBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    resetStick();
    owner.turn();
  });
  closeBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    resetStick();
    if (owner.is === "map") owner.back();
    else owner.back(99);
  });

  const applyState = (state: State): void => {
    const isWalking = state === "walking";
    const isStepping = state === "stepping";
    if (!isWalking) resetStick();
    stick.hidden = !isWalking;
    mapBtn.hidden = isStepping || state === "map";
    closeBtn.hidden = isWalking || isStepping;
  };
  const stopState = owner.onState(applyState);

  return (): void => {
    resetStick();
    stopState();
    window.removeEventListener("pointerdown", onFirstTouch, true);
    coarse.removeEventListener("change", onCoarseChange);
    root.remove();
  };
}
