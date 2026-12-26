// Where cells of the land take over from what stands in them. Whoever draws marks and
// whoever says what is visible have to agree on it to the meter.

import { clamp } from "@gaia/numbers";
import type { Camera } from "../view/camera.ts";

/** Meters over the ground from the eye to a cell's nearest edge, past which it is drawn as a whole. */
export const WHOLE = 110;

/** Some marks of a cell take over from those of its things before that: from 110 meters on in a picture whose meter has 1766 pixels at a distance of one, and nearer in a smaller one. */
const EARLY = { share: 110 / 1766, least: 40, most: 200 } as const;

/** Meters from the eye at which those marks take over. */
export const earlyFrom = ({ pixels, lens }: Camera): number =>
  clamp((EARLY.share * pixels) / lens.fine, EARLY.least, EARLY.most);

/** Marks for afar come in from `from` times such a distance on, and when all of them are there those for near by go out until `to` times it. So one of them is always whole. */
export const EASE = { from: 0.95, to: 1.05 } as const;
