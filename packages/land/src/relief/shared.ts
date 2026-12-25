// Large tables of numbers that every thread reads and none keeps a copy of.

type Numbers = Float64Array | Float32Array | Int32Array | Int16Array;

/** The same numbers in memory that all threads share. */
export function shared<T extends Numbers>(of: T): T {
  const Kind = of.constructor as new (memory: SharedArrayBuffer) => T;
  const out = new Kind(new SharedArrayBuffer(of.byteLength));
  out.set(of);
  return out;
}

/** The same for every typed array in a record or a list, however deep. */
export function allShared<T>(of: T): T {
  if (ArrayBuffer.isView(of)) return shared(of as unknown as Numbers) as T;
  if (Array.isArray(of)) return of.map(allShared) as T;
  if (typeof of !== "object" || of === null) return of;
  return Object.fromEntries(
    Object.entries(of).map(([name, value]) => [name, allShared(value)]),
  ) as T;
}
