import { isMarkedAsUntransferable } from "node:worker_threads";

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

/** The memory of all arrays in a result, which is handed over and not copied. What threads share stays where it is. */
export function memoryOf(
  value: unknown,
  into = new Set<ArrayBuffer>(),
): ArrayBuffer[] {
  if (ArrayBuffer.isView(value)) {
    const { buffer } = value;
    // Small arrays that come from the disk may lie in memory that Node keeps for its own buffers. They are copied.
    const isOwn = !isMarkedAsUntransferable(buffer);
    if (buffer instanceof ArrayBuffer && isOwn) into.add(buffer);
  } else if (typeof value === "object" && value !== null) {
    for (const one of Object.values(value)) memoryOf(one, into);
  }
  return [...into];
}
