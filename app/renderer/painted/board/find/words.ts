// How words lie in code: where one begins, and how well a few letters fit it.

const IN_WORD = /[A-Za-z0-9_$]/;
const isUpper = (sign: string): boolean => sign >= "A" && sign <= "Z";
const isLower = (sign: string): boolean => sign >= "a" && sign <= "z";
export const isInWord = (sign: string | undefined): boolean =>
  sign !== undefined && IN_WORD.test(sign);

/** A text in small letters. It never changes its length, so a place in one is the same place in the other. */
export function lowered(text: string): string {
  const low = text.toLowerCase();
  if (low.length === text.length) return low;
  // Only this one letter becomes two.
  return text.replace(/[^\u0130]+/g, (part) => {
    const small = part.toLowerCase();
    return small.length === part.length ? small : part;
  });
}

/** Whether a word begins here: after a sign, or at a hump as in renderTree and HTMLNode. */
export function beginsWord(text: string, at: number): boolean {
  const before = text[at - 1];
  if (at === 0 || before === "_" || !isInWord(before)) return true;
  if (!isUpper(text[at] as string)) return false;
  return !isUpper(before as string) || isLower(text[at + 1] ?? "");
}

/** Whether these letters are no part of a longer word. */
export function isWhole(text: string, at: number, length: number): boolean {
  const end = at + length;
  const isCutBefore = isInWord(text[at - 1]) && isInWord(text[at]);
  const isCutAfter = isInWord(text[end]) && isInWord(text[end - 1]);
  return !isCutBefore && !isCutAfter;
}

/** Longer texts and questions are not looked through for loose letters. */
const LONGEST = { text: 200, letters: 60 } as const;
const NEVER = -1e9;
/** Below this a way was never open. */
const OPEN = -1e8;
/** What it is worth that a letter stands there, begins a word, or follows the last one, and what a gap costs. */
const WORTH = { letter: 4, begins: 9, follows: 7, gap: 3, further: 0.6 };

// One set of tables for all, or every word of a project would make its own.
const begins = new Float32Array(LONGEST.text);
let ends = new Float32Array(LONGEST.text);
let endsBefore = new Float32Array(LONGEST.text);
const cameFrom = new Int16Array(LONGEST.text * LONGEST.letters);

export interface Fit {
  readonly score: number;
  /** Where each letter lies. */
  readonly at: readonly number[];
}

function liesIn(letters: string, text: string): boolean {
  let i = 0;
  for (let j = 0; j < text.length && i < letters.length; j++) {
    if (text[j] === letters[i]) i++;
  }
  return i === letters.length;
}

/** Works out for the first letter how good it is to begin at each place. */
function beginAt(letter: string, low: string): void {
  for (let j = 0; j < low.length; j++) {
    if (low[j] !== letter) continue;
    ends[j] = WORTH.letter + (begins[j] as number) - Math.min(4, j * 0.15);
  }
}

/** Works out for the letter with number `k` how good the best way is that ends at each place. */
function goOnTo(k: number, letter: string, low: string): void {
  let best = NEVER;
  let from = -1;
  for (let j = 1; j < low.length; j++) {
    best -= WORTH.further;
    const leap = j > 1 ? (endsBefore[j - 2] as number) - WORTH.gap : -Infinity;
    if (leap > best) {
      best = leap;
      from = j - 2;
    }
    if (low[j] !== letter) continue;
    const own = begins[j] as number;
    const last = endsBefore[j - 1] as number;
    const run = last > OPEN ? last + WORTH.follows : NEVER;
    const gap = best > OPEN ? best + own : NEVER;
    const isRun = run >= gap;
    const score = isRun ? run + WORTH.letter + own * 0.4 : gap + WORTH.letter;
    ends[j] = score < OPEN ? NEVER : score;
    cameFrom[k * LONGEST.text + j] = isRun ? j - 1 : from;
  }
}

/** The place where the best way ends. */
function bestEnd(length: number): number {
  let end = 0;
  for (let j = 1; j < length; j++) {
    if ((ends[j] as number) > (ends[end] as number)) end = j;
  }
  return end;
}

/** The place of every letter on the way that ends at `end`. */
function wayTo(end: number, letters: number): number[] {
  const at = [end];
  for (let k = letters - 1, j = end; k > 0; k--) {
    j = cameFrom[k * LONGEST.text + j] as number;
    at.unshift(j);
  }
  return at;
}

/** The best way these letters lie in a text in their order, or null if they don't. Beginnings of words and unbroken runs count, and gaps cost. */
export function looseFit(
  letters: string,
  text: string,
  low: string = text.toLowerCase(),
): Fit | null {
  const [n, m] = [letters.length, low.length];
  const isTooLong = n > LONGEST.letters || m > LONGEST.text;
  if (isTooLong || !liesIn(letters, low)) return null;
  for (let j = 0; j < m; j++) {
    begins[j] = beginsWord(text, j) ? WORTH.begins : 0;
  }
  for (let k = 0; k < n; k++) {
    [ends, endsBefore] = [endsBefore, ends];
    ends.fill(NEVER, 0, m);
    if (k === 0) beginAt(letters[0] as string, low);
    else goOnTo(k, letters[k] as string, low);
  }
  const end = bestEnd(m);
  const score = ends[end] as number;
  if (score < OPEN) return null;
  return { score: score / n - (m - n) * 0.03, at: wayTo(end, n) };
}

/** Which letters a text holds, one bit for each, so that most texts are ruled out at a glance. */
export function lettersIn(text: string): number {
  let mask = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 97 && code <= 122) mask |= 1 << (code - 97);
    else if (code >= 48 && code <= 57) mask |= 1 << 26;
    else mask |= code === 95 ? 1 << 27 : 1 << 28;
  }
  return mask;
}
