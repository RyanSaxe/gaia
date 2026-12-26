/** Numbers in memory that all threads share, so they are never copied on their way. */
export function shared(numbers: ArrayLike<number>): Float32Array {
  const all = new Float32Array(new SharedArrayBuffer(numbers.length * 4));
  all.set(numbers);
  return all;
}

export function sharedBytes(bytes: Uint8Array): Uint8Array {
  const all = new Uint8Array(new SharedArrayBuffer(bytes.length));
  all.set(bytes);
  return all;
}

/** The bytes of all arrays in a record, however deep. */
export function bytesIn(value: unknown): number {
  if (typeof value !== "object" || value === null) return 0;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  return Object.values(value).reduce(
    (sum: number, own) => sum + bytesIn(own),
    0,
  );
}
