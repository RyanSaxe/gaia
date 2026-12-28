// What whoever judges is told of each region, all of it in words: what its code is
// like, and how it stands among the others it lies beside.

import { TRAITS } from "./blocks.ts";
import type { PlanBrief } from "./brief.ts";
import type { Divided } from "./divide.ts";
import { DOING, wholeFacts } from "./facts.ts";
import {
  type CodeFile,
  type CodeModel,
  type History,
  dirsOf,
  isFile,
} from "./model.ts";
import type { Question } from "./judge.ts";
import { known, mostOf, sumOf } from "./numbers.ts";
import { careOf } from "./steps.ts";

/** How many of the other regions something holds for. */
function someOf(n: number, others: number): string {
  if (n === 0) return "none of them";
  if (n >= 0.6 * others) return "most of them";
  return n === 1 ? "one of them" : "a few of them";
}

function sizeAmong(share: number): string {
  if (share < 0.55) return "one of the small ones";
  return share < 1.35 ? "of middling size" : "one of the large ones";
}

function testsAmong(share: number): string {
  if (share === 0) return "none of its own";
  if (share < 0.12) return "a few";
  return share < 0.6 ? "many" : "it is mostly tests";
}

function ageOf(dated: readonly History[]): string {
  if (dated.some((h) => h.recent > 0)) {
    return "somebody worked on it in the last days";
  }
  return sumOf(dated, (h) => h.commits) / dated.length < 2
    ? "written once and left as it was"
    : "changed many times, and quiet now";
}

function depthOf(isRoot: boolean, usedBy: number, uses: number): string {
  if (isRoot) return "at the very front, where everybody comes in";
  if (usedBy === 0) {
    return "near the front, since no other region rests on it";
  }
  return uses === 0
    ? "deep inside, since others rest on it and it rests on none"
    : "between the front and what lies deep inside";
}

/** What whoever judges is told of a region, and the facts that his answer rests on (`Question`). */
export type Land = Pick<Question, "told" | "rests">;

/** `beside` holds the regions that lie beside each region, by index. */
export function landsOf(
  model: CodeModel,
  d: Divided,
  beside: readonly ReadonlySet<number>[],
  brief?: PlanBrief,
): Land[] {
  const files = d.regions.map((): CodeFile[] => []);
  const regionAt = new Map<string, number>();
  for (const f of dirsOf(model.root).flatMap((dir) => dir.files)) {
    const region = known(d.regionOf, f.entity.id);
    (files[region] as CodeFile[]).push(f);
    regionAt.set(f.path, region);
  }
  const usedBy = d.regions.map(() => new Set<number>());
  const uses = d.regions.map(() => new Set<number>());
  for (const l of model.links) {
    const from = known(regionAt, l.from);
    const to = known(regionAt, l.to);
    if (from === to) continue;
    uses[from]?.add(to);
    usedBy[to]?.add(from);
  }
  const cells = d.regions.map(({ index }) =>
    d.region.reduce((n, r) => n + (r === index ? 1 : 0), 0),
  );
  const mean = sumOf(cells, (c) => c) / cells.length;
  const others = d.regions.length - 1;
  const nameOf = (i: number): string => {
    const { lead, dir } = d.regions[i] as Divided["regions"][number];
    return isFile(lead) ? lead.path : dir.path || model.name;
  };
  return d.regions.map((r, i) => {
    const mine = files[i] as CodeFile[];
    const { traits } = wholeFacts(
      {
        name: "",
        path: r.dir.path,
        of: "directory",
        role: "",
        lines: 0,
        parts: mine.length,
        usedBy: 0,
        uses: 0,
      },
      mine.map((f) => f.facts),
    );
    const usedByCount = (usedBy[i] as Set<number>).size;
    const usesCount = (uses[i] as Set<number>).size;
    const dated = mine.flatMap(({ history }) =>
      history === undefined ? [] : [history],
    );
    const does = mostOf(DOING, (trait) => traits[trait]);
    const folder = nameOf(i);
    const lead = r.lead.entity.name;
    const holds = [...r.dirs, ...r.files]
      .map((m) => m.entity.name)
      .slice(0, 24);
    const db = brief?.districts.get(r.key);
    const told = {
      folder,
      "is known by": lead,
      holds,
      "its code": TRAITS[does],
      size: sizeAmong((cells[i] as number) / mean),
      lies: depthOf(r.dir.path === "", usedByCount, usesCount),
      "regions that use it": someOf(usedByCount, others),
      "regions it uses": someOf(usesCount, others),
      tests: testsAmong(
        mine.filter((f) => f.facts.test).length / Math.max(1, mine.length),
      ),
      ...careOf({ ...r.lead.entity, quality: r.quality }),
      ...(dated.length === 0 ? {} : { age: ageOf(dated) }),
      ...(db === undefined
        ? {}
        : {
            "architectural layer": db.layer,
            coupling: db.coupling,
            activity: db.churn,
            ...(db.languages.length > 0 ? { languages: db.languages } : {}),
            ...(db.bridges !== undefined && db.bridges.length > 0
              ? { bridges: db.bridges }
              : {}),
            "geography hint": db.geographyHint,
          }),
      "lies beside": [...(beside[i] as ReadonlySet<number>)]
        .toSorted((a, b) => a - b)
        .map(nameOf),
    };
    // Its size, its age and who uses it change with every few edits, and a land keeps its character through them.
    return { told, rests: { folder, lead, holds, does } };
  });
}
