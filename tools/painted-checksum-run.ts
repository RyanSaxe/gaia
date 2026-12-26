// Runs inside Electron for `painted-checksum.ts`. It plans a world, builds a
// small part of it whole into the folder it is given and writes the checksums
// beside it, one line a piece.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { CATALOG, compose } from "@gaia/plan";
import type { CodeGraph, GraphNode } from "@gaia/schema";
import { type Sky, readSky, skySeedOf } from "@gaia/sky";
import { buildWorld } from "../app/builder/build.ts";
import type { BuiltWorld } from "../app/builder/protocol.ts";
import { closeRecordsIn } from "../app/builder/close.ts";
import type { LandRecord, WorldRecord } from "../app/builder/records.ts";
import { recordsIn } from "../app/builder/shelved.ts";
import { Watched } from "../app/builder/watched.ts";
import { worldsOf } from "../app/world-service/world-files.ts";
import { snapshotGraphOf } from "../app/renderer/terrain/snapshot-facts.ts";

const [, , folder, kept] = process.argv;
if (folder === undefined) throw new Error("No folder to build into.");

const checksum = (bytes: Uint8Array | string): string =>
  createHash("sha256").update(bytes).digest("hex").slice(0, 16);

/** The file or folder that a node lies in. */
function pathOf(node: GraphNode): string {
  if ("path" in node) return node.path;
  const within = node.kind === "def" ? node.file : node.def;
  return within.replace(/^\w+:/, "").replace(/#.*$/, "");
}

/** The part of a graph that lies in some paths. */
function partOf(graph: CodeGraph, isIn: (path: string) => boolean): CodeGraph {
  const nodes = graph.nodes.filter((node) => isIn(pathOf(node)));
  const ids = new Set(nodes.map(({ id }) => id));
  const edges = graph.edges.filter(
    ({ from, to }) => ids.has(from) && ids.has(to),
  );
  return { ...graph, nodes, edges };
}

/** Everything in a record, its arrays by their bytes. */
function checksumOf(record: WorldRecord): string {
  const hash = createHash("sha256");
  const text = JSON.stringify(record, (_, value: unknown) => {
    if (!ArrayBuffer.isView(value)) return value;
    const { buffer, byteOffset, byteLength } = value;
    hash.update(new Uint8Array(buffer, byteOffset, byteLength));
    return byteLength;
  });
  return hash.update(text).digest("hex").slice(0, 16);
}

/** What tells a record from others of its type. */
function nameOf(record: WorldRecord): string {
  const own: Readonly<Record<string, unknown>> = { ...record };
  const keys = ["build", "range", "id", "number", "i", "j"];
  return keys
    .flatMap((key) => (key in own ? [String(own[key])] : []))
    .join(" ");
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
const planned = Object.entries(compose(graph, CATALOG).plan).map(
  ([part, value]) => `plan ${part} ${checksum(JSON.stringify(value))}`,
);

const dataDir = join(folder, "data");
const worlds = worldsOf(dataDir, "showcase");
// Small, with water, homes, two landmarks and a lot that is badly kept.
const part = partOf(
  graph,
  (path) => path === "" || path === "v1" || path.startsWith("v1/"),
);
const build = (own: CodeGraph, progress: () => void): Promise<BuiltWorld> =>
  buildWorld(
    {
      sky: skySeedOf(graph.projectId),
      graph: own,
      says: {},
      isComplete: false,
    },
    {
      worlds,
      dataDir,
      version: "checksum",
      module: new URL("./builder-thread.mjs", import.meta.url),
      threads: availableParallelism(),
      signal: new AbortController().signal,
      progress,
      laid: () => {},
      watched: new Watched(() => {}),
    },
  );
if (kept !== undefined) {
  await build(
    partOf(part, (path) => path !== "v1/migrate.ts"),
    () => {},
  );
}
const world = await build(part, () => {});
// The same graph, and one that comes to the same plan.
for (const same of [part, { ...part, commit: "another" }]) {
  await build(same, () => {
    throw new Error("A finished world was built again.");
  });
}
const built = join(worlds, world.name);
const records = world.land
  .filter((name) => name.endsWith(".gz"))
  .flatMap((name) => recordsIn(gunzipSync(readFileSync(join(built, name)))));
const { close } = records.find(
  (record) => record.type === "land",
) as LandRecord;
const land = [...records, ...closeRecordsIn(built, close)].map(
  (record) => `${record.type} ${nameOf(record)} ${checksumOf(record)}`,
);
const file = gunzipSync(readFileSync(join(built, world.sky)));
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
  `${[...planned, ...land, ...clouds, `sky ${checksum(file)}`].join("\n")}\n`,
);
