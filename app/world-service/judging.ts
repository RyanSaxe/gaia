// What came of judging a project, and what of it a person is told in the dialog for
// the key.

import type { CodeGraph, JevStop } from "@gaia/schema";

/** Why something was left open: there is no key, requests failed, it was asked too often of late (`pace.ts`), or the terms or the network stopped it. */
export type LeftOpen = JevStop | "key" | "failed" | "later";

export interface Judging {
  /** Files that Jev has judged, of all that hold text. */
  readonly files: number;
  readonly of: number;
  /** Whether anything in the world stands for code by a guess, since Jev hasn't chosen what. */
  readonly isGuessed: boolean;
  readonly why: LeftOpen | null;
  /** What the project has cost this month, in US dollars. Null when nothing could be asked. */
  readonly spentUsd: number | null;
}

export function filesJudged(graph: CodeGraph): Pick<Judging, "files" | "of"> {
  const files = graph.nodes.filter((n) => n.kind === "file" && !n.binary);
  const judged = files.filter(
    (n) => typeof n.judged?.value?.quality === "number",
  );
  return { files: judged.length, of: files.length };
}

/** What stopped Jev, where a person can do something about it. */
const TO_MEND: Partial<Readonly<Record<LeftOpen, string>>> = {
  cost: "The limit for this month is reached.",
  offline: "OpenRouter could not be reached.",
  refused: "OpenRouter refused the key.",
  credit:
    "There is no credit left at OpenRouter. Add some at openrouter.ai/settings/credits, and Gaia goes on by itself.",
};

/** What the dialog for the key says of a project: what it has cost, and what one can mend. Null when that is nothing. */
export function dialogSays({
  why,
  spentUsd,
}: Pick<Judging, "why" | "spentUsd">): string | null {
  const says = [
    spentUsd !== null && spentUsd >= 0.01
      ? `This project has cost $${spentUsd.toFixed(2)} this month.`
      : undefined,
    why === null ? undefined : TO_MEND[why],
  ];
  return says.filter((one) => one !== undefined).join(" ") || null;
}

/** One line for the log. */
export function lineOf({ files, of, why, spentUsd }: Judging): string {
  const cost = spentUsd === null ? "" : `, $${spentUsd.toFixed(4)} this month`;
  return `${files} of ${of} files judged${cost}${why === null ? "" : `, left open: ${why}`}`;
}
