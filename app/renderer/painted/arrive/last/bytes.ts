// The last view as a file: a line of JSON, and after it all its lists.

import { HOURS, type LastView } from "./view.ts";

interface Head extends Pick<LastView, "from" | "frame" | "width" | "height"> {
  /** Another one can't be read. */
  readonly format: 1;
}
const LINE = 10;

export function bytesOf(view: LastView): Uint8Array {
  const { from, frame, width, height, distances, kinds, materials } = view;
  const head: Head = { format: 1, from, frame, width, height };
  const parts = [
    new TextEncoder().encode(`${JSON.stringify(head)}\n`),
    new Uint8Array(distances.slice().buffer),
    kinds,
    materials,
    ...view.lights,
  ];
  const bytes = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

/** Fails if it is not such a file. */
export function viewIn(bytes: Uint8Array): LastView {
  const start = bytes.indexOf(LINE) + 1;
  const text = new TextDecoder().decode(bytes.subarray(0, start));
  const { format, from, frame, width, height } = JSON.parse(text) as Head;
  const count = width * height;
  let at = start;
  const next = (length: number): Uint8Array => bytes.slice(at, (at += length));
  if (format !== 1 || bytes.length !== start + count * (6 + 3 * HOURS.length)) {
    throw new Error("It is no view of this Gaia.");
  }
  const distances = new Float32Array(next(count * 4).buffer);
  const [kinds, materials] = [next(count), next(count)];
  const lights = HOURS.map(() => next(count * 3));
  return { from, frame, width, height, distances, kinds, materials, lights };
}
