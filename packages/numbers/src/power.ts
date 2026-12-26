// A power that is the same on every system. Electron takes `**` from the system's own
// math library, and those disagree in the last digit about once in a thousand times.
//
// It reckons with pairs of numbers, a value and what rounding cut off it, and so
// knows about thirty digits before it rounds once, at the end.

type Pair = readonly [value: number, rest: number];

/** Splits a number into two halves of 26 bits, whose products are exact. */
const SPLIT = 2 ** 27 + 1;
const LN2: Pair = [Math.LN2, 2.3190468138462996e-17];
/** Steps of the series for `e ** x - 1`, and how often `x` is halved before it, so that they are enough. */
const TERMS = 12;
const HALVINGS = 8;

/** The sum of two numbers, the first of them the larger. */
function joined(a: number, b: number): Pair {
  const sum = a + b;
  return [sum, b - (sum - a)];
}

function sumOf(a: number, b: number): Pair {
  const sum = a + b;
  const of = sum - a;
  return [sum, a - (sum - of) + (b - of)];
}

function plus(a: Pair, b: Pair): Pair {
  const [high, cut] = sumOf(a[0], b[0]);
  const [low, rest] = sumOf(a[1], b[1]);
  const [value, over] = joined(high, cut + low);
  return joined(value, over + rest);
}

function halves(a: number): Pair {
  const by = SPLIT * a;
  const high = by - (by - a);
  return [high, a - high];
}

function times(a: Pair, b: Pair): Pair {
  const value = a[0] * b[0];
  const [ah, al] = halves(a[0]);
  const [bh, bl] = halves(b[0]);
  const cut = ah * bh - value + ah * bl + al * bh + al * bl;
  return joined(value, cut + a[0] * b[1] + a[1] * b[0]);
}

/** One divided by each whole number from `TERMS` down to 1. */
const PARTS = Array.from({ length: TERMS }, (_, i): Pair => {
  const by = TERMS - i;
  const part = 1 / by;
  const [value, rest] = times([part, 0], [by, 0]);
  return [part, (1 - value - rest) / by];
});

/** `e ** a`, as a number near 1 and how often it is doubled. */
function grown(a: Pair): readonly [Pair, doubled: number] {
  const doubled = Math.round(a[0] / LN2[0]);
  const [x, rest] = plus(a, times([-doubled, 0], LN2));
  const small: Pair = [x / 2 ** HALVINGS, rest / 2 ** HALVINGS];
  let sum: Pair = [0, 0];
  for (const part of PARTS) {
    sum = times(times(plus(sum, [1, 0]), small), part);
  }
  for (let i = 0; i < HALVINGS; i++) {
    sum = plus([2 * sum[0], 2 * sum[1]], times(sum, sum));
  }
  return [plus(sum, [1, 0]), doubled];
}

/** The logarithm of `x`: the usual one, set right by what it misses. */
function logarithm(x: number): Pair {
  const log = Math.log(x);
  const [near, doubled] = grown([-log, 0]);
  const off = plus(times(near, [x * 2 ** doubled, 0]), [-1, 0]);
  return plus([log, 0], plus(off, times(times(off, off), [-0.5, 0])));
}

/** `x ** y` for an `x` of 0 or more, for whatever may lie exactly at a limit, where the last digit would decide. It takes some microseconds, so all else keeps to `**`. */
export function power(x: number, y: number): number {
  if (x === 0 || y === 0) return x ** y;
  const [[value, rest], doubled] = grown(times(logarithm(x), [y, 0]));
  return (value + rest) * 2 ** doubled;
}
