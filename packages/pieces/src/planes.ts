// Sorts numbers so that a zip can make them small, and gives back the very same.
//
// An array holds records of many short fields, and a zip sees only noise in them.
// Here every pair of bytes of a record goes into streams of its own, over all
// arrays of a kind: as it is, or as its difference from the last record, whichever
// says less. Nothing here knows what the fields mean, so a layout can change freely.

const TYPES = {
  Uint8Array,
  Uint16Array,
  Uint32Array,
  Int16Array,
  Int32Array,
  Float32Array,
  Float64Array,
} as const;
type Numbers =
  | Uint8Array
  | Uint16Array
  | Uint32Array
  | Int16Array
  | Int32Array
  | Float32Array
  | Float64Array;
type Type = keyof typeof TYPES;

/** An array that lies in streams: its bytes, its type, the bytes of a record, and how each pair of them was told. */
export type Kept = readonly [
  bytes: number,
  type: Type,
  stride: number,
  how: string,
];

const zigzag = (difference: number, bits: 16 | 32): number => {
  const d = (difference << (32 - bits)) >> (32 - bits);
  return (d << 1) ^ (d >> 31);
};
const back = (z: number): number => (z >>> 1) ^ -(z & 1);

/** Bytes that grow. */
class Stream {
  #bytes = new Uint8Array(1024);
  length = 0;

  /** Room for more bytes, which the caller fills. */
  room(more: number): Uint8Array {
    const need = this.length + more;
    if (need > this.#bytes.length) {
      const larger = new Uint8Array(Math.max(need, this.#bytes.length * 2));
      larger.set(this.bytes);
      this.#bytes = larger;
    }
    const own = this.#bytes.subarray(this.length, need);
    this.length = need;
    return own;
  }

  get bytes(): Uint8Array {
    return this.#bytes.subarray(0, this.length);
  }
}

/** Two streams of a pair of bytes. */
type Pair = readonly [Uint8Array, Uint8Array];

/** What a pair of bytes becomes after the last one, and what that was. */
interface Way {
  readonly told: (x: number, y: number, a: number, b: number) => number;
  readonly read: (told: number, a: number, b: number) => number;
}

/** Ways to tell a pair: as it is, each byte's difference, the difference of both as one number, and which bits differ. */
const WAYS: readonly Way[] = [
  { told: (x, y) => x | (y << 8), read: (told) => told },
  {
    told: (x, y, a, b) => ((x - a) & 255) | (((y - b) & 255) << 8),
    read: (told, a, b) => ((a + told) & 255) | (((b + (told >> 8)) & 255) << 8),
  },
  {
    told: (x, y, a, b) => zigzag((x | (y << 8)) - (a | (b << 8)), 16) & 0xffff,
    read: (told, a, b) => ((a | (b << 8)) + back(told)) & 0xffff,
  },
  {
    told: (x, y, a, b) => (x ^ a) | ((y ^ b) << 8),
    read: (told, a, b) => told ^ (a | (b << 8)),
  },
];

/** The bits that a byte of a stream says, on average, times how many there are. */
function said(bytes: Uint8Array): number {
  const counts = new Uint32Array(256);
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i] as number;
    counts[byte] = (counts[byte] as number) + 1;
  }
  let bits = 0;
  for (const count of counts) {
    if (count > 0) bits -= count * Math.log2(count / bytes.length);
  }
  return bits;
}

function toldBy(
  { told }: Way,
  bytes: Uint8Array,
  first: number,
  stride: number,
): Pair {
  const count = bytes.length / stride;
  const pair: Pair = [new Uint8Array(count), new Uint8Array(count)];
  let [a, b] = [0, 0];
  for (let i = 0, o = first; i < count; i++, o += stride) {
    const [x, y] = [bytes[o] as number, bytes[o + 1] as number];
    const word = told(x, y, a, b);
    pair[0][i] = word;
    pair[1][i] = word >> 8;
    a = x;
    b = y;
  }
  return pair;
}

/** How a list of corners is told: the next one that was never named, a cut, one near the last, or one far from it. */
const FRESH = 0;
const END = 1;
const NEAR = 2;
const LONG = 255;
const BY_CORNER = "corners";

const bytesOf = ({ buffer, byteOffset, byteLength }: Numbers): Uint8Array =>
  new Uint8Array(buffer, byteOffset, byteLength);

/** The names of all streams with their lengths, and the streams one after another. */
export interface StreamsOf {
  readonly table: readonly (readonly [name: string, length: number])[];
  readonly bytes: readonly Uint8Array[];
}

/** Takes arrays apart into streams. */
export class Planes {
  readonly #streams = new Map<string, Stream>();

  #room(name: string, count: number): Uint8Array {
    const stream = this.#streams.get(name) ?? new Stream();
    this.#streams.set(name, stream);
    return stream.room(count);
  }

  /** Adds an array of records with an even number of bytes. Arrays of one kind should be alike. */
  add(kind: string, numbers: Numbers, stride: number): Kept {
    const bytes = bytesOf(numbers);
    const count = bytes.length / stride;
    if (!Number.isInteger(count) || stride % 2 === 1) {
      throw new Error(`${kind} has no records of ${stride} bytes.`);
    }
    let how = "";
    for (let first = 0; first < stride; first += 2) {
      const pairs = WAYS.map((way) => toldBy(way, bytes, first, stride));
      const costs = pairs.map(([a, b]) => said(a) + said(b));
      const best = costs.indexOf(Math.min(...costs));
      how += String(best);
      for (const [k, own] of (pairs[best] as Pair).entries()) {
        this.#room(`${kind}/${stride}/${first + k}`, count).set(own);
      }
    }
    return [bytes.length, typeOf(numbers), stride, how];
  }

  /** Adds a list that names corners by number, the largest number of its type being a cut. */
  addIndex(kind: string, index: Uint16Array | Uint32Array): Kept {
    const cut = index instanceof Uint16Array ? 0xffff : 0xffffffff;
    const near = this.#room(`${kind}/near`, index.length);
    const far: number[] = [];
    let [next, last] = [0, 0];
    for (const [i, corner] of index.entries()) {
      if (corner === cut) {
        near[i] = END;
        continue;
      }
      const step = zigzag(corner - last, 32) >>> 0;
      if (corner === next) near[i] = FRESH;
      else if (step < LONG - NEAR) near[i] = step + NEAR;
      else {
        near[i] = LONG;
        far.push(step);
      }
      if (corner >= next) next = corner + 1;
      last = corner;
    }
    for (let k = 0; k < 4; k++) {
      const own = this.#room(`${kind}/far${k}`, far.length);
      for (const [i, step] of far.entries()) own[i] = step >>> (k * 8);
    }
    return [index.byteLength, typeOf(index), 0, BY_CORNER];
  }

  /** Adds all that lies in the streams of another. */
  join({ table, bytes }: StreamsOf): void {
    for (const [i, [name, length]] of table.entries()) {
      this.#room(name, length).set(bytes[i] as Uint8Array);
    }
  }

  get streams(): StreamsOf {
    const all = [...this.#streams];
    return {
      table: all.map(([name, { length }]) => [name, length]),
      bytes: all.map(([, { bytes }]) => bytes),
    };
  }
}

const typeOf = (numbers: Numbers): Type => numbers.constructor.name as Type;

/** Puts arrays together again. They have to be asked for in the order in which they were added. */
export class PlanesReader {
  readonly #streams = new Map<string, { bytes: Uint8Array; at: number }>();

  constructor(
    table: readonly (readonly [name: string, length: number])[],
    bytes: Uint8Array,
  ) {
    let first = 0;
    for (const [name, length] of table) {
      const own = bytes.subarray(first, first + length);
      this.#streams.set(name, { bytes: own, at: 0 });
      first += length;
    }
  }

  #take(name: string, count: number): Uint8Array {
    const stream = this.#streams.get(name);
    if (stream === undefined) throw new Error(`There is no stream ${name}.`);
    const first = stream.at;
    stream.at += count;
    return stream.bytes.subarray(first, first + count);
  }

  read(kind: string, [length, type, stride, how]: Kept): Numbers {
    const numbers = new TYPES[type](length / TYPES[type].BYTES_PER_ELEMENT);
    if (how === BY_CORNER) {
      this.#index(kind, numbers as Uint16Array | Uint32Array);
      return numbers;
    }
    const bytes = bytesOf(numbers);
    const count = length / stride;
    for (const [pair, best] of Array.from(how, Number).entries()) {
      const { read } = WAYS[best] as Way;
      const first = pair * 2;
      const low = this.#take(`${kind}/${stride}/${first}`, count);
      const high = this.#take(`${kind}/${stride}/${first + 1}`, count);
      let [a, b] = [0, 0];
      for (let i = 0, o = first; i < count; i++, o += stride) {
        const told = (low[i] as number) | ((high[i] as number) << 8);
        const word = read(told, a, b);
        a = word & 255;
        b = word >> 8;
        bytes[o] = a;
        bytes[o + 1] = b;
      }
    }
    return numbers;
  }

  #index(kind: string, index: Uint16Array | Uint32Array): void {
    const cut = index instanceof Uint16Array ? 0xffff : 0xffffffff;
    const near = this.#take(`${kind}/near`, index.length);
    const count = near.reduce((sum, step) => sum + Number(step === LONG), 0);
    const far = [0, 1, 2, 3].map((k) => this.#take(`${kind}/far${k}`, count));
    let [next, last, from] = [0, 0, 0];
    for (const [i, told] of near.entries()) {
      if (told === END) {
        index[i] = cut;
        continue;
      }
      if (told === FRESH) last = next;
      else if (told < LONG) last += back(told - NEAR);
      else {
        const step = far.reduce(
          (sum, own, k) => sum | ((own[from] as number) << (k * 8)),
          0,
        );
        last += back(step);
        from++;
      }
      if (last >= next) next = last + 1;
      index[i] = last;
    }
  }
}
