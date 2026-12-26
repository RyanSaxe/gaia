// A map is made in slices, and each casts its share of the things. A thing is never
// cut in two.

import type { Group, Seen } from "../view/seen.ts";

/** The stands from `first` to `last` of a list, where the group's own begin at `at`. */
function cut(group: Group, at: number, first: number, last: number): Group {
  const from = Math.max(0, first - at);
  const to = Math.min(group.count, last - at);
  const own = (of: ArrayLike<number>): ArrayLike<number> =>
    Array.prototype.slice.call(of, from, to) as number[];
  return {
    ...group,
    first: group.first + from,
    count: to - from,
    things: own(group.things),
    shared: own(group.shared),
  };
}

/** Share `part` of `parts` of all that casts a shadow. */
export function shareOf(seen: Seen, part: number, parts: number): Seen {
  if (parts === 1) return seen;
  const all = seen.near.reduce((sum, { count }) => sum + count, 0);
  const first = Math.floor((all * part) / parts);
  const last = Math.floor((all * (part + 1)) / parts);
  const near: Group[] = [];
  let at = 0;
  for (const group of seen.near) {
    if (at < last && at + group.count > first) {
      near.push(cut(group, at, first, last));
    }
    at += group.count;
  }
  return {
    ...seen,
    near,
    pieces: seen.pieces.filter((_, i) => i % parts === part),
  };
}
