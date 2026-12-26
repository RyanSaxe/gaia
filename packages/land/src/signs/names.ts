// The one name a village goes by in the world: its sign, the posts that point to it and
// the map must agree. It is the shortest end of its path that no other village has.
// Where several paths end alike and the folder above holds nothing else, that end tells
// nobody anything, so it is left out and the part above speaks: `engine`, not
// `engine/src`. No list of words like `src` decides that, only the paths of the villages.

import type { Plan } from "@gaia/plan";

type Village = Pick<Plan["regions"][number], "lead" | "name">;
type Path = readonly string[];

/** Every end of a path, the shortest first. */
const endsOf = (path: Path): string[] =>
  path.map((_, i) => path.slice(-1 - i).join("/"));

function tallyOf(all: readonly string[]): Map<string, number> {
  const count = new Map<string, number>();
  for (const v of all) count.set(v, (count.get(v) ?? 0) + 1);
  return count;
}

/** For every folder the parts that lead on from it to a village, and an empty one where it is a village itself. */
function leadingOn(paths: readonly Path[]): Map<string, Set<string>> {
  const below = new Map<string, Set<string>>();
  for (const path of paths) {
    for (let i = 0; i <= path.length; i++) {
      const at = path.slice(0, i).join("/");
      below.set(at, (below.get(at) ?? new Set()).add(path[i] ?? ""));
    }
  }
  return below;
}

/** The part of each path that says something: ends that several share are left out while nothing else stands beside them. */
function sayingOf(paths: readonly Path[]): Path[] {
  const below = leadingOn(paths);
  let said = [...paths];
  for (;;) {
    const tails = said.map((path, i) =>
      (paths[i] as Path).slice(path.length - 1).join("/"),
    );
    const count = tallyOf(tails);
    const next = said.map((path, i) => {
      const above = path.slice(0, -1);
      const isShared = (count.get(tails[i] as string) as number) > 1;
      const isAlone = below.get(above.join("/"))?.size === 1;
      return path.length > 1 && isShared && isAlone ? above : path;
    });
    if (next.every((path, i) => path === said[i])) return said;
    said = next;
  }
}

/** The name of a package without its scope. */
export const unscoped = (name: string): string => name.replace(/^@[^/]+\//, "");

/** The names of all villages, by the id of the entity whose landmark stands at their heart. The village at the root goes by the project's name. */
export function villageNames(
  regions: readonly Village[],
): ReadonlyMap<string, string> {
  const paths = regions.map((r): Path =>
    r.lead
      .replace(/^(dir|file):/, "")
      .split("/")
      .filter(Boolean),
  );
  /** The names each could have, the best first. */
  const forms = sayingOf(paths).map((path, i) => [
    ...new Set([...endsOf(path), ...endsOf(paths[i] as Path)]),
  ]);
  const count = tallyOf(forms.flat());
  const names = paths.map(
    (path, i) =>
      (forms[i] as string[]).find((n) => count.get(n) === 1) ?? path.join("/"),
  );
  const lower = new Set(names.filter(Boolean).map((n) => n.toLowerCase()));
  return new Map(
    regions.map((r, i) => {
      const name = names[i] as string;
      const project = unscoped(r.name);
      const atRoot = lower.has(project.toLowerCase()) ? "/" : project;
      return [r.lead, name === "" ? atRoot : name];
    }),
  );
}
