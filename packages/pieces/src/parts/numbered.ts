// Uses of parts that were packed before anybody knew the whole library.

import {
  PART_STEPS,
  type Placements,
  type Run,
  WORDS,
  partSize,
  showing,
} from "../placements.ts";
import type { Growing, PackedPart } from "./library.ts";

/** The largest of what a run uses, as the library has it. */
function measured(run: Run, words: Uint32Array, library: Growing): Run {
  let [levels, most, radius, blade, size] = [0, 1, 0.02, 0.005, 0.1];
  for (let i = run.start; i < run.start + run.count; i++) {
    const part = library.at((words[i * WORDS + 1] as number) >>> 16);
    const said = words[i * WORDS + 3] as number;
    const mark = partSize((said >>> 8) & 255);
    size = Math.max(size, partSize(said & 255));
    levels = Math.max(levels, part.levels);
    most = Math.max(most, showing(part.marks, (said >>> 24) / 255));
    radius = Math.max(radius, part.radius * mark);
    blade = Math.max(blade, part.blade * mark);
  }
  const coarse = Math.max(radius, size * 0.65);
  return { ...run, levels, most, radius, blade, coarse };
}

/** The same uses with the numbers that their parts have in a library, and the sizes in which it packs their marks. */
export function numbered(placements: Placements, library: Growing): Placements {
  const own = placements.parts.map((id) => {
    const part = library.get(id);
    if (part === undefined) throw new Error(`The library lacks ${id}.`);
    return part;
  });
  const words = placements.words.slice();
  for (let i = 0; i < placements.count; i++) {
    const o = i * WORDS;
    const named = words[o + 1] as number;
    const { number, shrink } = own[named >>> 16] as PackedPart;
    words[o + 1] = (named & 0xffff) | (number << 16);
    if (shrink === 1) continue;
    const said = words[o + 3] as number;
    const mark = ((said >>> 8) & 255) + PART_STEPS * Math.log2(shrink);
    words[o + 3] = (said & ~0xff00) | (Math.min(255, mark) << 8);
  }
  const runs = placements.runs.map((run) => measured(run, words, library));
  return { ...placements, words, runs, parts: [] };
}
