// Asks a question at even points all over a land and keeps the answers as bytes.

import type { Sheet } from "../../earshot.ts";

/** An answer from 0 to 255 for a place. */
type Ask = (x: number, z: number) => number;

/** Records are kept by so many bytes. */
const RECORD = 4;

export const byte = (share: number): number =>
  Math.round(255 * Math.min(1, Math.max(0, share)));

const empty = (half: number, step: number): Sheet => {
  const side = Math.floor((2 * half) / step) + 1;
  const length = Math.ceil((side * side) / RECORD) * RECORD;
  return { step, side, data: new Uint8Array(length) };
};

/** The answers at every point. */
export function sheetOf(half: number, step: number, ask: Ask): Sheet {
  const sheet = empty(half, step);
  const { side, data } = sheet;
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      data[j * side + i] = ask(i * step - half, j * step - half);
    }
  }
  return sheet;
}

/** Meters between the points of a patch that are asked first, counted in steps. */
const PATCH = 4;
const UNASKED = 255;

/** The same for a slow question that has few answers: it is asked at the corners and in the middle of every patch, and closer only where those differ. */
export function patchesOf(half: number, step: number, ask: Ask): Sheet {
  const sheet = empty(half, step);
  const { side, data } = sheet;
  data.fill(UNASKED, 0, side * side);
  const at = (i: number, j: number): number => {
    const k = j * side + i;
    const had = data[k] as number;
    if (had !== UNASKED) return had;
    const own = ask(i * step - half, j * step - half);
    data[k] = own;
    return own;
  };
  const patch = (i: number, j: number): void => {
    const a = Math.min(side - 1, i + PATCH);
    const b = Math.min(side - 1, j + PATCH);
    const first = at(i, j);
    const middle = at((i + a) >> 1, (j + b) >> 1);
    const others = [at(a, j), at(i, b), at(a, b), middle];
    const isOne = others.every((other) => other === first);
    for (let q = j; q <= b; q++) {
      for (let p = i; p <= a; p++) {
        const k = q * side + p;
        if (!isOne) at(p, q);
        else if (data[k] === UNASKED) data[k] = first;
      }
    }
  };
  for (let j = 0; j < side; j += PATCH) {
    for (let i = 0; i < side; i += PATCH) patch(i, j);
  }
  return sheet;
}
