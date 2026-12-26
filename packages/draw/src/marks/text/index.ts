// The texts of all programs that draw marks.

import { VERSION } from "../../light/text/index.ts";
import type { ProgramText } from "../../gl/program.ts";
import { pixelsOf } from "./brush.ts";
import type { Touch } from "./form.ts";
import { plainText } from "./mark.ts";
import { partText } from "./part.ts";

export type { Form, Touch } from "./form.ts";

/** Plain marks, or those of shared parts and clumps. */
export type Sort = "plain" | "part";

/** How often a mark asks for its shadow. A blade of the ground lies in one with its neighbors, so an unsteady edge would be seen. */
const TAPS = { blade: 8, other: 2 } as const;

export function textOf(sort: Sort, touch: Touch): ProgramText {
  const { form, isSoft, isBlade } = touch;
  const taps = isBlade ? TAPS.blade : TAPS.other;
  const what = [isSoft && "soft", isBlade && "blade", sort, "marks", form];
  return {
    label: what.filter(Boolean).join(" "),
    vertex: (sort === "plain" ? plainText : partText)(touch, taps),
    fragment: VERSION + pixelsOf(touch),
  };
}
