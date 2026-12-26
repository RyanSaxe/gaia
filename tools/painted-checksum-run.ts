// Runs inside Electron for `painted-checksum.ts`. It builds a world into the
// folder it is given and writes the checksums beside it, one line a piece.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { type Sky, readSky, skySeedOf } from "@gaia/sky";
import { buildWorld } from "../app/builder/build.ts";

const folder = process.argv[2];
if (folder === undefined) throw new Error("No folder to build into.");

const checksum = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex").slice(0, 16);

/** The rows of one body on a picture that is `by` times smaller than the full ones. */
function cut(
  sky: Sky,
  picture: Uint8Array,
  { x, y, w, h }: Sky["bodies"][number],
  by: number,
): Uint8Array {
  const wide = sky.size[0] / by;
  return Buffer.concat(
    Array.from({ length: h / by }, (_, row) => {
      const at = (y / by + row) * wide + x / by;
      return picture.subarray(at, at + w / by);
    }),
  );
}

const world = await buildWorld(
  { sky: skySeedOf("painted-checksum") },
  {
    folder,
    module: new URL("./builder-thread.mjs", import.meta.url),
    threads: availableParallelism(),
    signal: new AbortController().signal,
    progress: () => {},
  },
);
const file = gunzipSync(readFileSync(join(folder, world.sky)));
const sky = readSky(file);
const { cover, open, first, ...halves } = sky.pictures;
const lines = sky.bodies.map((body) => {
  const pictures = [
    ...[cover, open, first].map((picture) => cut(sky, picture, body, 1)),
    ...Object.values(halves).map((picture) => cut(sky, picture, body, 2)),
  ];
  return `cloud ${body.key} ${body.w}x${body.h} ${pictures.map(checksum).join(" ")}`;
});
// The last line covers the whole file. The ones before it name the clouds that differ, for whoever can't run the system they differ on.
writeFileSync(
  join(folder, "checksums.txt"),
  `${[...lines, `sky ${checksum(file)}`].join("\n")}\n`,
);
