/** Rounded to a hundredth, which is a centimeter for a length. */
export const cents = (x: number): number => Math.round(x * 100) / 100;

export function byText(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

export const sumOf = <T>(
  of: readonly T[],
  amount: (one: T) => number,
): number => of.reduce((sum, one) => sum + amount(one), 0);

/** The first of the entries whose amount is the largest. */
export const mostOf = <T>(of: readonly T[], amount: (one: T) => number): T =>
  of.reduce((a, b) => (amount(b) > amount(a) ? b : a));

/** What a map holds for a key, made and kept when it holds nothing yet. */
export function heldIn<K, V>(map: Map<K, V>, key: K, make: () => V): V {
  const had = map.get(key);
  if (had !== undefined) return had;
  const made = make();
  map.set(key, made);
  return made;
}

/** What a map holds for a key that has to be there. */
export function known<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) {
    throw new Error(`Nothing is known of ${String(key)}`);
  }
  return value;
}
