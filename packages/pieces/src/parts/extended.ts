// The shared parts of a second world behind those of the first, for a page that goes over
// from one to the other. Parts that both have stay where they are, so whatever uses them
// can stay on the graphics chip as well.

import { type Placements, WORDS } from "../placements.ts";
import { HEAD, rowsFor } from "./library.ts";

/** The parts of a world as its files have them, with their names in the order of their numbers. */
export interface NamedParts {
  readonly ids: readonly string[];
  readonly marks: Uint32Array;
  readonly heads: Float32Array;
}

/** Words of a mark. */
const MARK = 4;
/** A use tells its part in 16 bits. */
const MOST = 65_536;

/** Where the words of a part lie. The marks that stand for others come before those that were painted. */
function wordsOf(
  { marks, heads }: NamedParts,
  number: number,
): { readonly words: Uint32Array; readonly head: Float32Array } {
  const head = heads.subarray(number * HEAD, (number + 1) * HEAD);
  const first = head[3] as number;
  const joined = (4 ** (head[7] as number) - 1) / 3;
  const count = joined + (head[9] as number);
  return {
    head,
    words: marks.subarray(first * MARK, (first + count) * MARK),
  };
}

const countIn = (parts: NamedParts): number =>
  parts.ids.reduce(
    (sum, _, number) => sum + wordsOf(parts, number).words.length,
    0,
  );

/** Puts the parts that `next` has in addition behind those that are `held`. `numbers` says for each part of `next` which number it has there. */
export function extended(
  held: NamedParts,
  next: NamedParts,
): { readonly parts: NamedParts; readonly numbers: Uint16Array } {
  const known = new Map(held.ids.map((id, number) => [id, number]));
  const fresh = next.ids.flatMap((id, number) =>
    known.has(id) ? [] : [{ id, ...wordsOf(next, number) }],
  );
  const ids = [...held.ids, ...fresh.map(({ id }) => id)];
  if (ids.length > MOST) throw new Error("There are too many shared parts.");
  let at = countIn(held);
  const length = fresh.reduce((sum, { words }) => sum + words.length, at);
  const marks = new Uint32Array(rowsFor(length));
  marks.set(held.marks.subarray(0, at));
  const heads = new Float32Array(rowsFor(ids.length * HEAD));
  heads.set(held.heads.subarray(0, held.ids.length * HEAD));
  for (const [i, { id, head, words }] of fresh.entries()) {
    const number = held.ids.length + i;
    known.set(id, number);
    marks.set(words, at);
    heads.set(head, number * HEAD);
    heads[number * HEAD + 3] = at / MARK;
    at += words.length;
  }
  const numbers = Uint16Array.from(next.ids, (id) => known.get(id) as number);
  return { parts: { ids, marks, heads }, numbers };
}

/** The same uses with other numbers for their parts. */
export function renumbered(
  placements: Placements,
  numbers: Uint16Array,
): Placements {
  const words = placements.words.slice();
  for (let i = 0; i < placements.count; i++) {
    const o = i * WORDS + 1;
    const said = words[o] as number;
    words[o] = (said & 0xffff) | ((numbers[said >>> 16] as number) << 16);
  }
  return { ...placements, words };
}
