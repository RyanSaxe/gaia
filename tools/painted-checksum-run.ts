// Runs inside Electron for `painted-checksum.ts`. It plans a world, paints and
// packs some stones, builds the sky into the folder it is given and writes the
// checksums beside it, one line a piece.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { type Age, Parts, rock } from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import {
  DOORSTEP,
  FAR,
  MIDDLE,
  factsOf,
  packLibrary,
  packed,
  shaped,
} from "@gaia/pieces";
import { CATALOG, compose } from "@gaia/plan";
import { type Sky, readSky, skySeedOf } from "@gaia/sky";
import { buildWorld } from "../app/builder/build.ts";
import { snapshotGraphOf } from "../app/renderer/terrain/snapshot-facts.ts";

const folder = process.argv[2];
if (folder === undefined) throw new Error("No folder to build into.");

const checksum = (bytes: Uint8Array | string): string =>
  createHash("sha256").update(bytes).digest("hex").slice(0, 16);
const bytesOf = (list: NodeJS.TypedArray): Uint8Array =>
  new Uint8Array(list.buffer, list.byteOffset, list.byteLength);

const LEVELS = [DOORSTEP, MIDDLE, ...FAR];
const STONES = [
  "boulders",
  "mossy",
  "slabs",
  "steps",
  "standing",
  "cairn",
  "wall",
] as const;

/** One stone of each form, painted, packed and shaped, and the parts they share. */
function stones(): string[] {
  const parts = new Parts();
  const lines = STONES.map((form, i) => {
    const age = (i % 5) as Age;
    const asked = { form, stone: "warm", weight: 1, age } as const;
    const { paints } = rock({ ...asked, rand: streamOf(form) }, parts);
    const { skins, bags, placements } = packed(paints, {
      body: "thing",
      seed: i,
      factsFor: ({ id }) => factsOf(parts.all.get(id) ?? []),
    });
    const { pools, shapes } = shaped(skins, { levels: LEVELS });
    const marks = Object.values(bags).flatMap(({ near, middle, far }) =>
      [near, middle, far].flatMap((level) => level?.words ?? []),
    );
    const sums = [
      [placements?.words ?? new Uint32Array()],
      marks,
      pools.map(({ corners }) => corners),
      shapes.map(({ index }) => index),
    ].map((lists) => checksum(Buffer.concat(lists.map(bytesOf))));
    return `stone ${form} ${sums.join(" ")}`;
  });
  const { marks, heads } = packLibrary(parts.all);
  const library = [marks, heads].map((list) => checksum(bytesOf(list)));
  return [...lines, `parts ${library.join(" ")}`];
}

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

const graph = snapshotGraphOf("showcase");
const planned = Object.entries(compose(graph, CATALOG)).map(
  ([part, value]) => `plan ${part} ${checksum(JSON.stringify(value))}`,
);

const world = await buildWorld(
  { sky: skySeedOf(graph.projectId) },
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
const clouds = sky.bodies.map((body) => {
  const pictures = [
    ...[cover, open, first].map((picture) => cut(sky, picture, body, 1)),
    ...Object.values(halves).map((picture) => cut(sky, picture, body, 2)),
  ];
  return `cloud ${body.key} ${body.w}x${body.h} ${pictures.map(checksum).join(" ")}`;
});
// The last line covers the whole file. The clouds before it say which of them differ, for whoever can't run the system they differ on.
writeFileSync(
  join(folder, "checksums.txt"),
  `${[...planned, ...stones(), ...clouds, `sky ${checksum(file)}`].join("\n")}\n`,
);
