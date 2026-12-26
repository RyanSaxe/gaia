// Says in plain words how much of a project Jev has judged, what that cost, and
// why not all of it is judged.

import type { CodeGraph, JevStop } from "@gaia/schema";
import { WAIT_MS } from "./jev-terms.ts";

/** Why something was not judged: there is no key, requests failed, or the terms or the network stopped it. */
export type Unjudged = JevStop | "key" | "failed";

/** What came of judging a project. */
export interface Judging {
  /** Files that Jev has judged, of all that hold text. */
  readonly files: number;
  readonly of: number;
  /** Whether anything in the world stands for code by a guess, since Jev hasn't chosen what. */
  readonly isGuessed: boolean;
  readonly why: Unjudged | null;
  /** What the project has cost this month, in US dollars. Null when nothing could be asked. */
  readonly spentUsd: number | null;
  readonly limitUsd: number;
}

export function filesJudged(graph: CodeGraph): Pick<Judging, "files" | "of"> {
  const files = graph.nodes.filter((n) => n.kind === "file" && !n.binary);
  const judged = files.filter(
    (n) => typeof n.judged?.value?.quality === "number",
  );
  return { files: judged.length, of: files.length };
}

function usd(amount: number): string {
  if (amount > 0 && amount < 0.01) return "less than a cent";
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}
const count = (n: number): string => n.toLocaleString("en-US");

const BECAUSE: Readonly<Record<Unjudged, string>> = {
  key: "because Gaia has no OpenRouter key",
  cost: "because this project has reached its limit for this month",
  time: `because Gaia waits ${WAIT_MS / 60_000} minutes at most. It goes on the next time you open this project`,
  offline: "because OpenRouter could not be reached",
  refused: "because OpenRouter refused the key or has no credit for it",
  failed: "because some requests failed",
};

export function sentenceOf(judging: Judging): string {
  const { files, of, isGuessed, why, spentUsd, limitUsd } = judging;
  const judged =
    files === of
      ? `Jev judged all ${count(of)} files of this project`
      : `Jev judged ${count(files)} of ${count(of)} files of this project`;
  const cost =
    spentUsd === null
      ? ""
      : `, for ${usd(spentUsd)} of at most ${usd(limitUsd)} this month`;
  const missing = [
    ...(files < of ? [`the other ${count(of - files)} are not judged`] : []),
    ...(isGuessed
      ? ["what stands for the code is guessed where he has not chosen it"]
      : []),
  ];
  if (missing.length === 0) return `${judged}${cost}.`;
  const rest = missing.join(", and ");
  const reason = why === null ? "" : `, ${BECAUSE[why]}`;
  return `${judged}${cost}. ${rest[0]?.toUpperCase()}${rest.slice(1)}${reason}.`;
}
