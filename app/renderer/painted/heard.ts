// Wires the sound of the painted world to the page. The world is just as good without
// it, so nothing that goes wrong with it keeps a world from opening.

import { EARSHOT } from "../../builder/earshot.ts";
import type { WorldRecord } from "../../builder/records.ts";
import type { Gusts } from "./sound/gust.ts";
import type { Moment } from "./sound/moment.ts";
import type { Places } from "./sound/places.ts";
import { Sound } from "./sound/sound.ts";

/** What a walk asks of the sound. */
export interface Heard {
  /** A person stands in the world. */
  readonly enter: () => void;
  /** Once a frame, also while something hangs on the easel. */
  readonly frame: (moment: Moment) => void;
  /** Turns the sound off, and on again. */
  readonly silence: () => void;
  /** The land has become another, and goes on sounding by that. */
  readonly turnTo: (places: Places) => void;
}

const SILENT: Heard = {
  enter: () => {},
  frame: () => {},
  silence: () => {},
  turnTo: () => {},
};

const complain = (error: unknown): void => {
  const says = error instanceof Error ? error.message : String(error);
  console.error(`gaia: the world can't be heard: ${says}`);
};

/** Reads what can be heard where in a world. It gives nothing when that can't be read. */
export async function placesIn(
  files: readonly string[],
  read: (file: string) => Promise<readonly WorldRecord[]>,
): Promise<Places | undefined> {
  try {
    const own = files.filter((file) => file.includes(`/${EARSHOT}.`));
    const records = (await Promise.all(own.map(read))).flat();
    const places = records.find(({ type }) => type === "earshot");
    if (places?.type === "earshot") return places;
    throw new Error("Nothing says what is heard where.");
  } catch (error) {
    complain(error);
    return undefined;
  }
}

/** Makes the sound of a world, which stops the page for almost a tenth of a second. */
export function heardIn(
  places: Places | undefined,
  gusts: Gusts,
  seed: number,
): Heard {
  if (places === undefined) return SILENT;
  try {
    const sound = new Sound({ places, gusts, seed });
    let isBroken = false;
    return {
      enter: () => void sound.enter().catch(complain),
      frame: (moment): void => {
        if (isBroken) return;
        try {
          sound.frame(moment);
        } catch (error) {
          // The walk goes on by the same beat.
          isBroken = true;
          complain(error);
        }
      },
      silence: () => sound.silence(),
      turnTo: (next) => sound.turnTo(next),
    };
  } catch (error) {
    complain(error);
    return SILENT;
  }
}
