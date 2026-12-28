// The person in the world: where they stand, where they look, and how both go on with
// the keys they hold and the way they drag the view.

import { KEYS } from "../../../keys.ts";
import type { Eye } from "@gaia/draw";
import { clamp } from "@gaia/numbers";
import type { Traveller, Trip } from "../go/trip.ts";
import { NATURAL, STILL } from "../walk/feel.ts";
import type { Ground } from "../walk/ground.ts";
import type { Wish } from "../walk/pace.ts";
import { type Ring, ringOf } from "../walk/rings.ts";
import { AT_REST, TURN, type Turning, turn } from "../walk/turn.ts";
import type { Underfoot } from "../walk/underfoot.ts";
import { LEVEL, type Walker, levelled, stand, step } from "../walk/walker.ts";
import type { HeldKeys } from "../easel/held.ts";
import { freeNear } from "../walk/free.ts";

/** Radians to the side and up for each pixel that the view is dragged. */
const DRAG = [0.0042, 0.0036] as const;
/** How far down and up a head goes. */
const PITCH = [-1.2, 1.1] as const;
/** A head this near to level has come back. */
const IS_LEVEL = 0.002;
/** Whoever drags the view up or down by more than this keeps it so. */
const MEANT = 0.05;
/** Seconds in which a head comes most of the way to what it nods to. */
const NODS = 0.9;
/** Meters a second from which on somebody walks. */
const WALKS = 0.5;

const { ahead: AHEAD, back: BACK, lookUp: UP, lookDown: DOWN } = KEYS;

/** A ground whose rock is worked out on the way. */
export type PersonGround = Ground & Pick<Underfoot, "prepare" | "ready">;

/** Where somebody is set down. */
export interface Place {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch?: number;
}

/** A look up or down that ends by itself once one walks on. */
interface Tilt {
  readonly pitch: number;
  /** Seconds walked since. */
  readonly walked: number;
}

export class Person implements Traveller {
  readonly #ground: PersonGround;
  readonly #keys: HeldKeys;
  /** Asks whether the person wants an eye that never sways. */
  readonly #isCalm: () => boolean;
  #trip: Trip | undefined;
  #walker: Walker;
  #yaw: number;
  #pitch: number;
  #aside: Turning = AT_REST;
  #upward: Turning = AT_REST;
  #tilt: Tilt | undefined;
  #isDragging = false;
  /** Pixels from where one took hold of the view. */
  #dragged: readonly [x: number, y: number] = [0, 0];
  /** Analog touch-stick input in [-1, 1], cleared on halt. */
  #stick: {
    readonly ahead: number;
    readonly aside: number;
    readonly run: boolean;
  } = {
    ahead: 0,
    aside: 0,
    run: false,
  };

  constructor(
    ground: PersonGround,
    start: Place,
    {
      keys,
      isCalm,
    }: { readonly keys: HeldKeys; readonly isCalm: () => boolean },
  ) {
    this.#ground = ground;
    this.#keys = keys;
    this.#isCalm = isCalm;
    ground.ready(start.x, start.z);
    this.#walker = stand(ground, start.x, start.z);
    this.#yaw = start.yaw;
    this.#pitch = start.pitch ?? LEVEL;
  }

  /** Sets the person down somewhere else. Eyes on something high or low come back to level once one walks on. */
  standAt({ x, z, yaw, pitch = LEVEL }: Place): void {
    this.#ground.ready(x, z);
    this.#walker = stand(this.#ground, x, z);
    this.#yaw = yaw;
    this.#pitch = pitch;
    this.#tilt = { pitch, walked: 0 };
    this.#trip = undefined;
  }

  /** The land has become another. One stays where one is, or steps to the nearest free ground if something stands there now, and looks the same way. Where there is none one stands at the `start`. */
  settle(start: Place): void {
    const { x, z } = this.#walker.eye;
    this.#ground.ready(x, z);
    const free = freeNear(this.#ground, { x, z }, this.#yaw);
    if (free) this.#walker = stand(this.#ground, free.x, free.z);
    else this.standAt(start);
  }

  /** Stops, for something else to be looked at. Nobody goes on by the pace they had before. */
  halt(): void {
    this.#walker = { ...this.#walker, pace: [0, 0] };
    this.#trip = undefined;
    this.#aside = AT_REST;
    this.#upward = AT_REST;
    this.#stick = { ahead: 0, aside: 0, run: false };
    this.hold(false);
  }

  /** Sets analog movement input (for a touch thumbstick), clamped to [-1, 1]. */
  steer(ahead: number, aside: number, run = false): void {
    this.#stick = {
      ahead: clamp(ahead, -1, 1),
      aside: clamp(aside, -1, 1),
      run,
    };
  }

  /** Where the eye would be of somebody who was set down at a place. */
  eyeAt({ x, z, yaw, pitch = LEVEL }: Place): Eye {
    this.#ground.ready(x, z);
    const { eye } = stand(this.#ground, x, z);
    return { at: [eye.x, eye.y, eye.z], yaw, pitch };
  }

  /** Where one stands, looking as one does. */
  get place(): Required<Place> {
    const { x, z } = this.#walker;
    return { x, z, yaw: this.#yaw, pitch: this.#pitch };
  }

  get walker(): Walker {
    return this.#walker;
  }

  get yaw(): number {
    return this.#yaw;
  }

  get isDragging(): boolean {
    return this.#isDragging;
  }

  turnBy(angle: number): void {
    this.#yaw += angle;
  }

  nodTo(pitch: number, dt: number): void {
    this.#pitch += (pitch - this.#pitch) * (1 - Math.exp(-dt / NODS));
    this.#tilt = undefined;
  }

  /** The trip that somebody is on. Whoever takes a key leaves it and goes on their own. */
  get trip(): Trip | undefined {
    return this.#trip;
  }

  set trip(trip: Trip | undefined) {
    this.#trip = trip;
    if (trip) this.#tilt = { pitch: this.#pitch, walked: 0 };
  }

  get eye(): Eye {
    const { x, y, z, roll, nod } = this.#walker.eye;
    const pitch = this.#pitch + nod;
    return { at: [x, y, z], yaw: this.#yaw, pitch, roll };
  }

  /** Takes hold of the view, or lets it go. */
  hold(isDragging: boolean): void {
    this.#isDragging = isDragging;
    this.#dragged = [0, 0];
  }

  /** Drags the view by so many pixels. */
  drag(dx: number, dy: number): void {
    this.#yaw -= dx * DRAG[0];
    this.#pitch = clamp(this.#pitch - dy * DRAG[1], ...PITCH);
    this.#dragged = [this.#dragged[0] + dx, this.#dragged[1] + dy];
    this.#trip?.pull(Math.hypot(...this.#dragged));
    if (this.#tilt && Math.abs(this.#pitch - this.#tilt.pitch) > MEANT) {
      this.#tilt = undefined;
    }
  }

  /** The next `dt` seconds, and the ring that the body has made in the water. */
  goOn(dt: number): Ring | undefined {
    const turnsHead = this.#turn(dt);
    const was = this.#walker;
    const own = this.#wish();
    if (turnsHead || own.ahead !== 0 || own.aside !== 0) this.#trip = undefined;
    const wish = this.#trip?.lead(dt) ?? own;
    if (this.#trip?.isOver) this.#trip = undefined;
    const feel = this.#isCalm() ? STILL : NATURAL;
    this.#walker = step(was, wish, dt, this.#ground, feel);
    this.#comeLevel(dt);
    const { x, z } = this.#walker.eye;
    this.#ground.prepare(x, z);
    return ringOf(was, this.#walker, wish, this.#ground);
  }

  /** What one of two keys asks for: 1, -1, or 0 with both or none. */
  #side(more: readonly string[], less: readonly string[]): number {
    const keys = this.#keys;
    return Number(keys.has(...more)) - Number(keys.has(...less));
  }

  #tapped(more: readonly string[], less: readonly string[]): number {
    const keys = this.#keys;
    return Number(keys.struck(...more)) - Number(keys.struck(...less));
  }

  #wish(): Wish {
    const isLook = this.#keys.has("alt");
    const [ahead, back] = isLook ? [[AHEAD[0]], [BACK[0]]] : [AHEAD, BACK];
    const keyAhead = this.#side(ahead, back);
    const keyAside = this.#side(KEYS.right, KEYS.left);
    const hasKeys = keyAhead !== 0 || keyAside !== 0;
    return {
      yaw: this.#yaw,
      ahead: hasKeys ? keyAhead : this.#stick.ahead,
      aside: hasKeys ? keyAside : this.#stick.aside,
      run: this.#keys.has(...KEYS.run) || (!hasKeys && this.#stick.run),
    };
  }

  /** Turns the head with the keys, and says whether one of them is held or was struck. With Alt the arrows that walk look up and down, for a hand that has no page keys beside them. */
  #turn(dt: number): boolean {
    const isSoft = !this.#isCalm();
    const ask = (
      more: readonly string[],
      less: readonly string[],
    ): Parameters<typeof turn>[1] => ({
      wish: this.#side(more, less),
      struck: this.#tapped(more, less),
    });
    const top = this.#keys.has(...KEYS.run) ? TURN.run : TURN.walk;
    const wide = ask(KEYS.turnLeft, KEYS.turnRight);
    const aside = turn(this.#aside, wide, top, dt, isSoft);
    this.#aside = aside.now;
    this.#yaw += aside.by;
    const isLook = this.#keys.has("alt");
    const own = isLook
      ? ask([...UP, AHEAD[1]], [...DOWN, BACK[1]])
      : ask(UP, DOWN);
    // An arrow that was struck for a step must not count as a look once Alt goes down.
    this.#tapped([AHEAD[1]], [BACK[1]]);
    const upward = turn(this.#upward, own, TURN.look, dt, isSoft);
    this.#upward = upward.now;
    if (upward.by !== 0) {
      this.#pitch = clamp(this.#pitch + upward.by, ...PITCH);
      this.#tilt = { pitch: this.#pitch, walked: 0 };
    }
    // A head turns on for a moment after its key is let go, and that asks for nothing.
    return [wide, own].some(({ wish, struck }) => wish !== 0 || struck !== 0);
  }

  #comeLevel(dt: number): void {
    if (this.#tilt === undefined || this.#isDragging) return;
    const { walked } = this.#tilt;
    const isWalking = Math.hypot(...this.#walker.gets) > WALKS;
    this.#tilt = isWalking
      ? levelled({ pitch: this.#pitch, walked }, dt)
      : { pitch: this.#pitch, walked };
    this.#pitch = this.#tilt.pitch;
    if (Math.abs(this.#pitch - LEVEL) < IS_LEVEL) this.#tilt = undefined;
  }
}
