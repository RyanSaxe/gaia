// The last view as a file: a line of JSON, and after it the lists of all its looks.

import type { Seen } from "../seen.ts";
import { HOURS, type LastView } from "./view.ts";

interface Head extends Pick<LastView, "from" | "frame"> {
  /** Another one can't be read. */
  readonly format: 1;
  readonly width: number;
  readonly height: number;
}
const LINE = 10;

/** What a spot is and how far off stays the same all day, so it is taken from the first look. */
export function bytesOf({ from, frame, looks }: LastView): Uint8Array {
  const [first] = looks as readonly [Seen];
  const { width, height, distances, kinds, materials } = first;
  const head: Head = { format: 1, from, frame, width, height };
  const parts = [
    new TextEncoder().encode(`${JSON.stringify(head)}\n`),
    new Uint8Array(distances.slice().buffer),
    kinds,
    materials ?? new Uint8Array(kinds.length),
    ...looks.map(({ colors }) =>
      Uint8Array.from(colors, (v) => Math.round(255 * v)),
    ),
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
  const looks = HOURS.map(() => ({
    width,
    height,
    kinds,
    distances,
    materials,
    colors: Float32Array.from(next(count * 3), (v) => v / 255),
  }));
  return { from, frame, looks };
}
