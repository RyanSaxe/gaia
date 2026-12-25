// A sky as one file: the length of its head, its head as JSON, then its bytes.
// Each byte of a picture is kept as its difference from its left neighbor, so
// whoever zips the file afterward makes it small. Reading gives back the same
// bytes on every machine, which a lossy picture format would not.

import {
  FULL_PICTURES,
  HALF_PICTURES,
  type PictureName,
  type PlacedBody,
  type Sky,
} from "./atlas.ts";

interface Head {
  readonly seed: number;
  readonly size: readonly [number, number];
  readonly peak: number;
  readonly bodies: readonly PlacedBody[];
  /** How many weights follow the pictures. */
  readonly weights: number;
}

const LENGTH = Uint32Array.BYTES_PER_ELEMENT;

/** The pictures in the order of the file, with their widths and heights. */
const layoutOf = ([wide, high]: Head["size"]): readonly {
  readonly name: PictureName;
  readonly w: number;
  readonly h: number;
}[] => [
  ...FULL_PICTURES.map((name) => ({ name, w: wide, h: high })),
  ...HALF_PICTURES.map((name) => ({ name, w: wide / 2, h: high / 2 })),
];

function writeRows(picture: Uint8Array, w: number, out: Uint8Array): void {
  for (let i = 0; i < picture.length; i++) {
    const left = i % w === 0 ? 0 : (picture[i - 1] as number);
    out[i] = (picture[i] as number) - left;
  }
}

function readRows(rows: Uint8Array, w: number): Uint8Array {
  const picture = new Uint8Array(rows.length);
  let left = 0;
  for (let i = 0; i < rows.length; i++) {
    if (i % w === 0) left = 0;
    left = (left + (rows[i] as number)) & 255;
    picture[i] = left;
  }
  return picture;
}

export function writeSky(sky: Sky): Uint8Array {
  const { seed, size, peak, bodies, pictures, tables } = sky;
  const head: Head = { seed, size, peak, bodies, weights: tables.length };
  const headBytes = new TextEncoder().encode(JSON.stringify(head));
  const layout = layoutOf(size);
  const pictured = layout.reduce((sum, { w, h }) => sum + w * h, 0);
  const file = new Uint8Array(
    LENGTH + headBytes.length + pictured + tables.length * 2,
  );
  const view = new DataView(file.buffer);
  view.setUint32(0, headBytes.length, true);
  file.set(headBytes, LENGTH);
  let at = LENGTH + headBytes.length;
  for (const { name, w, h } of layout) {
    writeRows(pictures[name], w, file.subarray(at, at + w * h));
    at += w * h;
  }
  for (const weight of tables) {
    view.setInt16(at, weight, true);
    at += 2;
  }
  return file;
}

export function readSky(file: Uint8Array): Sky {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const headLength = view.getUint32(0, true);
  let at = LENGTH + headLength;
  const head = JSON.parse(
    new TextDecoder().decode(file.subarray(LENGTH, at)),
  ) as Head;
  const pictures = {} as Record<PictureName, Uint8Array>;
  for (const { name, w, h } of layoutOf(head.size)) {
    pictures[name] = readRows(file.subarray(at, at + w * h), w);
    at += w * h;
  }
  if (file.length !== at + head.weights * 2) {
    throw new Error("The file of the sky is not whole.");
  }
  const tables = Int16Array.from({ length: head.weights }, (_, i) =>
    view.getInt16(at + i * 2, true),
  );
  const { seed, size, peak, bodies } = head;
  return { seed, size, peak, bodies, pictures, tables };
}
