// The ways a large home grew. Every way has more than one outcome, so two houses
// of one kind are cousins and not copies.

import { backbone, strung } from "./strung.ts";
import { climbed, keepHouse } from "./climbed.ts";
import type { Draft } from "./draft.ts";
import { court, elbow } from "./elbow.ts";
import { crossed, gathered, twins } from "./gathered.ts";

export type Growth = "gathered" | "strung" | "elbow" | "climbed";

export const GROWTHS: Readonly<
  Record<Growth, readonly ((d: Draft) => void)[]>
> = {
  gathered: [gathered, crossed, twins],
  strung: [strung, backbone],
  elbow: [elbow, court],
  climbed: [climbed, keepHouse],
};
