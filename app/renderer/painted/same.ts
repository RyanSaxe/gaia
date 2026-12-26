/** Whether two values of numbers, words, lists and plain objects say the same. */
export function isSame(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object") return false;
  if (a === null || b === null) return false;
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) return isSameView(a, b);
  const [own, other] = [Object.entries(a), Object.entries(b)];
  const there = new Map(other);
  return (
    own.length === other.length &&
    own.every(([key, value]) => there.has(key) && isSame(value, there.get(key)))
  );
}

function isSameView(a: ArrayBufferView, b: ArrayBufferView): boolean {
  if (a.byteLength !== b.byteLength) return false;
  const [own, other] = [a, b].map(
    ({ buffer, byteOffset, byteLength }) =>
      new Uint8Array(buffer, byteOffset, byteLength),
  ) as [Uint8Array, Uint8Array];
  return own.every((byte, i) => byte === other[i]);
}
