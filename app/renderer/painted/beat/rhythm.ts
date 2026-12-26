// Which beats of the screen get a picture. On a screen with 120 beats a second, a chip
// that can't paint on each of them paints after one beat, then after two, then after
// one again. The eye sees that as jerks, however many pictures there are. A picture on
// every second beat looks smoother, and leaves the chip some rest.

/** The least milliseconds between two pictures of the steady rhythm: every second beat at 120 a second, and every beat of a screen that has 90 or fewer. */
const LEAST = 11;
/** Milliseconds for which the chip has to show that it could paint on every beat, before it is asked to. */
const PROOF = 5000;
/** In so many milliseconds on every beat, no more than so many pictures may come late. */
const WATCH = 1000;
const LATE = 5;
/** Beats a second that have to be looked at for a proof, and the share of them at which the chip may be too slow. */
const LOOKS = 40;
const SLOW = 0.02;

export interface Rhythm {
  readonly isEvery: boolean;
  /** Milliseconds that the next proof takes. */
  readonly proof: number;
  /** How many beats were looked at since `from`, and at how many the chip was too slow. */
  readonly from: number;
  readonly seen: number;
  readonly slow: number;
}

/** A world opens in the steady rhythm. */
export const STEADY: Rhythm = {
  isEvery: false,
  proof: PROOF,
  from: 0,
  seen: 0,
  slow: 0,
};

/** One beat of the screen. */
export interface Beat {
  /** In milliseconds. */
  readonly now: number;
  /** Milliseconds since the last beat that got a picture. */
  readonly since: number;
  /** Whether the chip has finished all pictures, and whether it can take another one. */
  readonly isIdle: boolean;
  readonly hasRoom: boolean;
}

/** On every beat a picture may come late, and in between the chip may not be done. */
function onEvery(was: Rhythm, { now, since, hasRoom }: Beat): Rhythm {
  const seen = was.seen + Number(hasRoom);
  const slow = was.slow + Number(hasRoom && since >= LEAST);
  // Each time that it didn't hold, it takes twice as long to be trusted again, so changes become rarer and rarer.
  if (slow > LATE) return { ...STEADY, proof: was.proof * 2, from: now };
  if (now - was.from < WATCH) return { ...was, seen, slow };
  return { ...was, from: now, seen: 0, slow: 0 };
}

/** The beats left out tell whether the chip had time to spare. */
function steadily(was: Rhythm, { now, since, isIdle }: Beat): Rhythm {
  const isLeftOut = since < LEAST;
  const seen = was.seen + Number(isLeftOut);
  const slow = was.slow + Number(isLeftOut && !isIdle);
  if (now - was.from < was.proof) return { ...was, seen, slow };
  const isEvery = seen > (was.proof / 1000) * LOOKS && slow <= seen * SLOW;
  return { ...was, isEvery, from: now, seen: 0, slow: 0 };
}

export const rhythmAt = (was: Rhythm, beat: Beat): Rhythm =>
  was.isEvery ? onEvery(was, beat) : steadily(was, beat);

/** Whether a beat gets a picture as far as the rhythm goes. */
export const isInRhythm = ({ isEvery }: Rhythm, since: number): boolean =>
  isEvery || since >= LEAST;
