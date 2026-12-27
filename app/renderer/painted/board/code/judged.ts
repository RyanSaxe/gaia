// What Jev's judgment says about a file and its parts, as plain facts: two
// numbers, and the few parts that are weak and that others rely on.

import type { Concept } from "../../../../world-service/project-code.ts";

/** A score below this is poor. */
export const POOR = 0.7;
/** Lines a part must have to be worth a mark, marks in one file, and the share of its parts that may have one. */
const LEAST = 5;
const HANDFUL = 5;
const SHARE = 0.1;

/** What a file or a part of it was judged. Both go from 0 to 1, and are null where nobody judged. */
export interface Judgment {
  readonly quality: number | null;
  readonly importance: number | null;
}
/** A definition of a file with its judgment. */
export interface Part extends Judgment {
  /** Its first and its last line, from 1. */
  readonly line: number;
  readonly end: number;
  readonly name: string;
  readonly role: string;
  readonly low: readonly Concept[];
  /** How many other files use it. */
  readonly users: number;
}

/** Whether there is anything to say of a part. */
export const isJudged = ({ quality, importance, low }: Part): boolean =>
  quality !== null || importance !== null || low.length > 0;

/** A score as one reads it, of 100. It is cut and not rounded, so what counts as poor never reads as the first number that doesn't. */
export const of100 = (score: number): number => Math.floor(score * 100 + 1e-6);

/** A part whose quality is known. */
type Weak = Part & { readonly quality: number };

/** How much it matters that a part is weak: how far it is from sound, how much the project rests on it, and how many files use it. */
const matters = ({ quality, importance, users }: Weak): number =>
  (POOR - quality) *
  (0.25 + (importance ?? 0)) *
  (1 + Math.log2(1 + users) / 3);

type Span = Pick<Part, "line" | "end" | "role">;
const isInside = (a: Span, b: Span): boolean =>
  a !== b && a.line >= b.line && a.end <= b.end;

/** What the engine calls a thing that can be called, and what only says a shape. */
const CALLED = new Set(["function", "method", "constructor", "macro"]);
const SHAPES = new Set(["interface", "type"]);

/** Only what does something can need work: what is called, and a class that has something to call. */
function doesSomething(part: Span, all: readonly Span[]): boolean {
  if (all.some((p) => SHAPES.has(p.role) && isInside(part, p))) return false;
  if (CALLED.has(part.role)) return true;
  return (
    part.role === "class" &&
    all.some((p) => CALLED.has(p.role) && isInside(p, part))
  );
}

/** The weak parts of a file to mark, never more than a handful. */
export function weakOnes(parts: readonly Part[]): Part[] {
  const doing = parts.filter(
    (p): p is Weak => p.quality !== null && doesSomething(p, parts),
  );
  const most = Math.min(HANDFUL, Math.max(1, Math.round(doing.length * SHARE)));
  const poor = doing
    .filter((p) => p.end - p.line + 1 >= LEAST && p.quality < POOR)
    .toSorted((a, b) => matters(b) - matters(a));
  const marked: Weak[] = [];
  for (const part of poor) {
    const isMarked = marked.some((m) => isInside(part, m) || isInside(m, part));
    if (marked.length < most && !isMarked) marked.push(part);
  }
  return marked.toSorted((a, b) => a.line - b.line);
}
