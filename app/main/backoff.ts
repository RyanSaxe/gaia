// How long to wait before a process that ended is started again.

const WAIT = {
  /** Delay before the first restart, in milliseconds. */
  first: 250,
  max: 4000,
  /** A run of at least this many milliseconds resets the backoff. */
  stable: 10_000,
};

/** Gives the delay after each end, by how long the process ran. It doubles with each quick one. */
export function backoff(): (ranFor: number) => number {
  let failures = 0;
  return (ranFor) => {
    failures = ranFor >= WAIT.stable ? 1 : failures + 1;
    return Math.min(WAIT.max, WAIT.first * 2 ** (failures - 1));
  };
}
