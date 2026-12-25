/** A stream of random numbers that depends on nothing but its seed. */
export interface Stream {
  /** The next number, in [0, 1). */
  next(): number;
  range(low: number, high: number): number;
  pick<T>(of: readonly T[]): T;
}

function hashText(text: string): number {
  let h = 0x9e3779be | 0;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x5bd1e995);
    h ^= h >>> 15;
  }
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return (h ^ (h >>> 15)) >>> 0;
}

export function streamOf(seed: string): Stream {
  let state = hashText(seed) | 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (low, high) => low + (high - low) * next(),
    pick: <T>(of: readonly T[]): T => {
      const one = of[Math.floor(next() * of.length)];
      if (one === undefined) throw new Error("There is nothing to pick from");
      return one;
    },
  };
}
