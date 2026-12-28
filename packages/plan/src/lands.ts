// What whoever judges is told of each region, all of it in words: what its code is
// like, and how it stands among the others it lies beside.

import { TRAITS } from "./blocks.ts";
import type { PlanBrief } from "./brief.ts";
import type { Divided, RegionDir } from "./divide.ts";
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
  if (usedBy === 0 && uses === 0) {
    return "a self-standing domain quarter of its own";
  }
  if (usedBy === 0) {
    return "near the front, since no other region rests on it";
  }
  return uses === 0
    ? "deep inside, since others rest on it and it rests on none"
    : "between the front and what lies deep inside";
}

/** Generic folder names that say nothing about a district or landmark on their own. */
export const GENERIC_SEGMENTS: ReadonlySet<string> = new Set([
  "src",
  "lib",
  "internal",
  "pkg",
  "source",
  "sources",
]);

const GENERIC_FALLBACK_SUFFIX: Readonly<Record<string, string>> = {
  src: "core",
  source: "core",
  sources: "core",
  lib: "library",
  internal: "internals",
  pkg: "packages",
};

const unscopedName = (name: string): string =>
  name.includes("/") ? (name.split("/").at(-1) ?? name) : name;

function meaningfulSegments(r: RegionDir, projectName: string): string[] {
  const { lead } = r;
  if (lead.path === "") return [projectName];
  const raw = lead.path.split("/").filter(Boolean);
  const cleaned = raw.map((seg, idx) =>
    isFile(lead) && idx === raw.length - 1
      ? seg.replace(/(?<=.)\.[^.]*$/, "")
      : seg,
  );
  const meaningful = cleaned.filter(
    (s) => !GENERIC_SEGMENTS.has(s.toLowerCase()),
  );
  if (meaningful.length > 0) return meaningful;
  const lastGeneric = (cleaned.at(-1) ?? "src").toLowerCase();
  const suffix = GENERIC_FALLBACK_SUFFIX[lastGeneric] ?? "core";
  return [`${unscopedName(projectName)} ${suffix}`];
}

function baseRegionName(r: RegionDir, projectName: string): string {
  const { name, of } = r.lead.entity;
  if (isFile(r.lead)) return name.replace(/(?<=.)\.[^.]*$/, "");
  if (of === "package") return name;
  if (r.lead.path === "") return projectName;
  const segs = meaningfulSegments(r, projectName);
  return segs.at(-1) ?? name;
}

/**
 * Computes unique, human-readable names for every region in a world:
 * never bare `src`/`lib`/`internal`/`pkg`, and disambiguates colliding names
 * such as `app/renderer/terrain` vs `packages/terrain/src` with their nearest
 * distinguishing parent folder.
 */
export function regionDisplayNames(
  regions: readonly RegionDir[],
  projectName: string,
): readonly string[] {
  const names = regions.map((r) => baseRegionName(r, projectName));
  const segs = regions.map((r) => meaningfulSegments(r, projectName));
  for (let depth = 2; depth <= 6; depth++) {
    const counts = new Map<string, number>();
    for (const n of names) {
      const k = n.toLowerCase();
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    let changed = false;
    for (let i = 0; i < names.length; i++) {
      if ((counts.get((names[i] as string).toLowerCase()) ?? 0) <= 1) continue;
      const parts = segs[i] as string[];
      if (parts.length >= depth) {
        names[i] = parts.slice(-depth).join("/");
        changed = true;
      }
    }
    if (!changed) break;
  }
  const seen = new Map<string, number>();
  return names.map((n) => {
    const k = n.toLowerCase();
    const count = (seen.get(k) ?? 0) + 1;
    seen.set(k, count);
    return count === 1 ? n : `${n} (${count})`;
  });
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
  const displayNames = regionDisplayNames(d.regions, model.name);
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
    const lead = displayNames[i] as string;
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
