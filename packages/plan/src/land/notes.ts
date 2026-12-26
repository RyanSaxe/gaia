// Notes from what a piece of the land is made, so that it can be used again as long as
// all of that stays the same. Everything that was measured of a land is read through
// something that is given these notes. Whoever adds a table has to do the same, and
// add what it holds to the readings of `@gaia/land`.

/** What can be read. Of the first there is one for every few meters of the land, and it holds all that is known about places there. The others are read as a whole. */
export const READ = ["patch", "rim", "hill", "square", "way", "yard"] as const;
export type Read = (typeof READ)[number];

/** Meters across a patch. */
export const PATCH = 16;
/** Patches and squares are counted from the middle of the land, and none lies so many away. */
const FAR = 2 ** 15;

/** One number for a column and a row. */
export const cellNumber = (a: number, b: number): number =>
  (a + FAR) * 2 * FAR + b + FAR;
export const cellPlace = (number: number): readonly [a: number, b: number] => [
  Math.floor(number / (2 * FAR)) - FAR,
  (number % (2 * FAR)) - FAR,
];

export interface Notes {
  /** Another number for every piece. Whoever remembers an answer has to ask again when it changes, or the new piece would not know what it was made from. */
  readonly piece: number;
  /** What was measured about a place is read. */
  readonly at: (x: number, z: number) => void;
  /** One of the other things is read. */
  readonly whole: (of: Read, number: number) => void;
  /** Works something out that is noted by its result, and not by what it is made from. */
  readonly aside: <T>(make: () => T) => T;
}

/** For whoever makes nothing that is kept, or reads only what the plan itself says. */
export const NO_NOTES: Notes = {
  piece: 0,
  at: () => {},
  whole: () => {},
  aside: (make) => make(),
};

type Tell = (of: Read, number: number) => void;

/** The notes of one thread, which makes one piece after another. */
export class Notebook implements Notes {
  piece = 0;
  #tell: Tell | undefined;
  readonly #told = new Set<number>();
  /** The last patch, since the same one is read many times in a row. */
  #a = NaN;
  #b = NaN;

  /** Makes a piece, and tells once of each thing that is read for it. */
  of<T>(tell: Tell, make: () => T): T {
    this.#turnTo(tell);
    this.#told.clear();
    try {
      return make();
    } finally {
      this.#turnTo(undefined);
    }
  }

  readonly at = (x: number, z: number): void => {
    if (this.#tell === undefined) return;
    const a = Math.floor(x / PATCH);
    const b = Math.floor(z / PATCH);
    if (a === this.#a && b === this.#b) return;
    this.#a = a;
    this.#b = b;
    this.whole("patch", cellNumber(a, b));
  };

  readonly whole = (of: Read, number: number): void => {
    if (this.#tell === undefined) return;
    const key = number * READ.length + READ.indexOf(of);
    if (this.#told.has(key)) return;
    this.#told.add(key);
    this.#tell(of, number);
  };

  readonly aside = <T>(make: () => T): T => {
    const tell = this.#tell;
    if (tell === undefined) return make();
    this.#turnTo(undefined);
    try {
      return make();
    } finally {
      this.#turnTo(tell);
    }
  };

  /** What others remember from before is forgotten each time. */
  #turnTo(tell: Tell | undefined): void {
    this.#tell = tell;
    this.piece++;
    this.#a = NaN;
  }
}

/** Remembers answers for as long as one piece is made. */
export class Remembered<Key, Answer> {
  readonly #notes: Notes;
  readonly #answers = new Map<Key, Answer>();
  #piece = 0;

  constructor(notes: Notes) {
    this.#notes = notes;
  }

  get(key: Key, ask: () => Answer): Answer {
    if (this.#piece !== this.#notes.piece) {
      this.#answers.clear();
      this.#piece = this.#notes.piece;
    }
    const had = this.#answers.get(key);
    if (had !== undefined) return had;
    const own = ask();
    this.#answers.set(key, own);
    return own;
  }
}
