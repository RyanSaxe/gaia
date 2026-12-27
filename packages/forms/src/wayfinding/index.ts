// Wayfinding fixtures: wayside street lanterns, noticeboards, carved
// milestones, roofed timber lychgates, and curved stone bench alcoves.

import type { Stream } from "@gaia/numbers";
import type { Age, Form, Weight } from "../form.ts";
import type { Parts } from "../paint/paint.ts";
import { type BenchAlcoveAsked, benchAlcove } from "./bench-alcove.ts";
import { type LychgateAsked, lychgate } from "./lychgate.ts";
import { type MilestoneAsked, milestone } from "./milestone.ts";
import { type NoticeboardAsked, noticeboard } from "./noticeboard.ts";
import { type StreetLanternAsked, streetLantern } from "./street-lantern.ts";

export {
  type BenchAlcoveAsked,
  type LychgateAsked,
  type MilestoneAsked,
  type NoticeboardAsked,
  type StreetLanternAsked,
  benchAlcove,
  lychgate,
  milestone,
  noticeboard,
  streetLantern,
};

const WAYFINDING = {
  "street-lantern": streetLantern,
  noticeboard,
  milestone,
  lychgate,
  "bench-alcove": benchAlcove,
} as const;

export type WayfindingKind = keyof typeof WAYFINDING;

export interface WayfindingAsked {
  readonly form: WayfindingKind;
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Dispatches any wayfinding fixture by kind. */
export function wayfinding(asked: WayfindingAsked, parts: Parts): Form {
  return WAYFINDING[asked.form](asked, parts);
}
