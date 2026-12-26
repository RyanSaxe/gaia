// How a head turns while keys are held down: it gathers speed softly and stops at once,
// and a key that is only tapped turns it by one small step, always the same. Each moment
// is worked out exactly, so the way does not depend on how many pictures there are.

/** One way a head can turn, to the side or up. Turning left and looking up count as more. */
export interface Turning {
  /** Radians a second just now. */
  readonly rate: number;
  /** What is still missing of the step that one tap makes, in radians, and which way it goes. */
  readonly owed: number;
  /** For how many seconds the key has been held. */
  readonly held: number;
}
export const AT_REST: Turning = { rate: 0, owed: 0, held: 0 };
/** Radians a second at a walk and at a run, and for looking up and down. */
export const TURN = { walk: 1.9, run: 2.7, look: 1.1 } as const;
/** What a tap turns: a door ten steps away is wider than that. */
export const TAP = 0.044;

/** The seconds in which most of the speed is gathered and lost. */
const GATHERS = 0.22;
const ENDS = 0.03;
/** How fast a step that a tap began is finished at least. */
const FINISH = 0.5;
/** How long a key is held before it means more than a tap to somebody who wants no softness. */
const WAITS = 0.2;

type Turned = Pick<Turning, "rate" | "owed"> & {
  /** Radians. */
  readonly by: number;
};

/** The speed is there at once and gone at once, for whoever asks their system for less motion. */
function plainly(
  { owed, held }: Turning,
  wish: number,
  top: number,
  dt: number,
): Turned {
  const rate = (wish || Math.sign(owed)) * top;
  if (owed !== 0) {
    return { rate, owed, by: Math.abs(owed) < top * dt ? owed : rate * dt };
  }
  return { rate, owed, by: wish !== 0 && held > WAITS ? rate * dt : 0 };
}

function softly(
  { rate: was, owed }: Turning,
  wish: number,
  top: number,
  dt: number,
): Turned {
  if (wish !== 0) {
    const left = Math.exp(-dt / GATHERS);
    const full = wish * top;
    const by = full * dt + (was - full) * GATHERS * (1 - left);
    return { rate: full + (was - full) * left, owed, by };
  }
  if (owed !== 0) {
    const goes = Math.sign(owed);
    const rate = goes * Math.max(FINISH, was * goes);
    const by = Math.abs(owed) < Math.abs(rate) * dt ? owed : rate * dt;
    return { rate, owed, by };
  }
  const left = Math.exp(-dt / ENDS);
  const rate = was * left;
  const by = was * ENDS * (1 - left);
  return { rate: Math.abs(rate) < 0.01 ? 0 : rate, owed, by };
}

/** What a turn leaves for the next moment. A tap ends on its step. */
function after(
  { rate, owed, by }: Turned,
  wish: number,
  held: number,
): Turning {
  if (owed === 0) return { rate, owed, held };
  const left = by * owed >= owed * owed ? 0 : owed - by;
  return { rate: left === 0 && wish === 0 ? 0 : rate, owed: left, held };
}

/** What a person asks of their head: `wish` is -1, 0 or 1, and `struck` the direction of a key that has gone down since the last moment, even if it is up again. */
export interface Ask {
  readonly wish: number;
  readonly struck: number;
}

/** A key that has just gone down asks for one step anew. */
const tapped = (at: Turning, struck: number): Turning =>
  struck === 0 ? at : { ...at, owed: struck * TAP, held: 0 };

/** One moment of a turn. `top` is the full speed. */
export function turn(
  at: Turning,
  { wish, struck }: Ask,
  top: number,
  dt: number,
  isSoft = true,
): { readonly now: Turning; readonly by: number } {
  const fresh = tapped(at, struck);
  if (!(dt > 0)) return { now: fresh, by: 0 };
  // The other key may have taken over.
  const isOther = wish !== 0 && Math.sign(fresh.owed) !== wish;
  const owed = isOther ? 0 : fresh.owed;
  const held = wish === 0 ? 0 : fresh.held + dt;
  if (wish === 0 && owed === 0 && fresh.rate === 0) {
    return { now: AT_REST, by: 0 };
  }
  const how = isSoft ? softly : plainly;
  const turned = how({ rate: fresh.rate, owed, held }, wish, top, dt);
  return { now: after(turned, wish, held), by: turned.by };
}
