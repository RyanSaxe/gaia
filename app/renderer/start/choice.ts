// The start page's interface, the text for each refused address, and the
// helpers that turn a recent world or a folder into a `StartChoice`.

import { EXAMPLE_NAME } from "../../example/named.ts";
import type { StartChoice, StartOffer } from "../../world-service/protocol.ts";

/** The start page. It shows an offer and resolves once a place is chosen. */
export interface StartPage {
  /** Shows the offer, or shows it again with why an address failed, and resolves with the chosen place. */
  offer(offer: StartOffer): Promise<StartChoice>;
  /** Sets the world's hour, which lights the table. */
  hour(h: number): void;
  /**
   * Called once a place is chosen, or when a world opens without the start page. The page stops taking choices, and the
   * table stays behind the wait with its card risen into the wait's sheet.
   */
  leave(): void;
  /** Called when the wait has lifted and the world shows. The page releases all its resources. */
  close(): void;
}

const FULL =
  "There isn't enough space on this computer. Free some, then try again.";
const UNREADABLE = "Gaia can't read any code in this folder.";

/** The text for each reason an address failed. */
export const REFUSALS: Readonly<
  Record<NonNullable<StartOffer["refused"]>["why"], string>
> = {
  address: "An address looks like github.com/someone/something.",
  missing: "There is no public repository at this address.",
  offline: "GitHub can't be reached. Try again later.",
  large: "This project is too large for Gaia.",
  slow: "Fetching took too long. Try again later.",
  git: "Gaia needs Git to fetch a project. Install Git, then try again.",
  room: FULL,
};

/** The text for each reason why no painted world came of a place. */
export const UNBUILT: Readonly<
  Record<NonNullable<StartOffer["failed"]>["why"], string>
> = {
  empty: UNREADABLE,
  read: UNREADABLE,
  room: FULL,
  build: "This world could not be built.",
};

/** The choice that reopens a recent world. A GitHub world reopens through its address, so its clone is updated first. */
export function placeOf({
  example,
  github,
  root,
}: StartOffer["recent"][number]): StartChoice {
  if (example) return { example };
  return github === undefined
    ? { folder: root }
    : { address: `github.com/${github}` };
}

/** What a person calls a place. */
export function nameOf(place: StartChoice): string {
  if ("example" in place) return EXAMPLE_NAME;
  return "folder" in place ? place.folder : place.address;
}

/** Asks the app for a local folder. Returns null when the person cancels, or outside the app. */
export async function askFolder(): Promise<string | null> {
  return (await window.gaiaShell?.chooseFolder()) ?? null;
}
