// What a build may take of the computer it runs on. The numbers were measured on
// two worlds, 320 and 800 meters wide, with six and twelve threads.

import { statfs } from "node:fs/promises";

const MB = 2 ** 20;
const GB = 2 ** 30;

/** The memory a build is planned for. It has to stay under 4 GB: all threads of a process share that much for their objects, and running out would end the process. No land wider than 800 meters was measured, so there is some to spare. */
const MEMORY = 3.5 * GB;
/** What a build takes whatever the number of its threads. */
const BASE = 750 * MB;
/** What each thread takes on top, and how much more for each meter that the land is wide. */
const THREAD = 200 * MB;
const WIDER = 0.25 * MB;

/** How many threads build a land so many meters wide: as many as are offered, if there is memory for them. */
export function threadsFor(offered: number, size: number): number {
  const most = Math.floor((MEMORY - BASE) / (THREAD + WIDER * size));
  return Math.max(1, Math.min(offered, most));
}

/** Bytes that a world has on the disk, a little more than measured: for its sky, and for each square meter of land. */
const SKY = 40 * MB;
const LAND = 3500;

const inGigabytes = (bytes: number): string => (bytes / GB).toFixed(1);

/** What all finished worlds may have of the disk together: at least two as large as the largest measured, or some fifteen small ones. */
export const WORLDS = 5 * GB;

/** What all kept pieces may have of it, and which share of what is free: they only save time. */
const PIECES = { most: 3 * GB, share: 0.1 } as const;

async function freeAt(folder: string): Promise<number> {
  const { bavail, bsize } = await statfs(folder);
  return bavail * bsize;
}

/** The bytes that all kept pieces in a folder may have together now. */
export const roomForPieces = async (folder: string): Promise<number> =>
  Math.min(PIECES.most, PIECES.share * (await freeAt(folder)));

/** Makes sure that the disk of a folder has room for a world with a land so many meters wide. `letGo` frees what it can of the bytes that are missing. */
export async function needRoom(
  folder: string,
  size: number,
  letGo: (bytes: number) => Promise<void>,
): Promise<void> {
  const need = SKY + LAND * size ** 2;
  const left = (await freeAt(folder)) - need;
  if (left >= 0) return;
  await letGo(-left);
  const free = await freeAt(folder);
  if (free >= need) return;
  throw new Error(
    `The world needs about ${inGigabytes(need)} GB on the disk, and only ${inGigabytes(free)} GB are free.`,
  );
}
