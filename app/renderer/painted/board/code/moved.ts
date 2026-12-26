// Where a line is after a commit. The code can change while somebody reads it, and what
// they look at must not move.

/** Lines that are alike at the beginning of two texts, or at their end. */
function alike(
  before: readonly string[],
  after: readonly string[],
  from: "start" | "end",
): number {
  const most = Math.min(before.length, after.length);
  const at = (of: readonly string[], i: number): string | undefined =>
    from === "start" ? of[i] : of.at(-1 - i);
  let i = 0;
  while (i < most && at(before, i) === at(after, i)) i++;
  return i;
}

const isOnce = (line: string, of: readonly string[]): boolean =>
  of.indexOf(line) >= 0 && of.indexOf(line) === of.lastIndexOf(line);

/** Where a line of a text, from 0, is in the text that took its place. Where it was rewritten, it goes by the nearest line above it that is still there. */
export function movedTo(
  before: readonly string[],
  after: readonly string[],
  line: number,
): number {
  const longer = after.length - before.length;
  if (line < alike(before, after, "start")) return line;
  if (line >= before.length - alike(before, after, "end")) return line + longer;
  for (let above = line; above >= 0; above--) {
    const text = before[above] as string;
    if (!isOnce(text, before) || !isOnce(text, after)) continue;
    return Math.min(after.indexOf(text) + line - above, after.length - 1);
  }
  return Math.max(0, Math.min(line, after.length - 1));
}
