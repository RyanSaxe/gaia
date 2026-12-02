import { describe, expect, it } from "vitest";
import { laySnapshot } from "./snapshot.ts";
import { snapshotGraphOf } from "./snapshot-facts.ts";

describe("the bundled worlds from their snapshots", () => {
  // Each bundled snapshot opens wherever the page runs with no engine, so it
  // must lay out from its saved answers alone. Each lays out whole, including
  // judging, in about two seconds alone and longer while other work shares the
  // machine.
  it.each(["showcase", "showcase-fixed", "fd"] as const)(
    "lays %s out on Jev's kept answers alone, with its things and every file of its graph",
    { timeout: 60_000 },
    async (of) => {
      const [{ world, summary }, graph] = await Promise.all([
        laySnapshot("a test", of),
        snapshotGraphOf(of),
      ]);
      if (of !== "fd") {
        expect(world.trails.length).toBeGreaterThan(0);
      }
      expect(world.things.length).toBeGreaterThan(0);
      expect(world.patches.map((p) => p.path).toSorted()).toEqual(
        graph.nodes
          .flatMap((n) => (n.kind === "file" ? [n.path] : []))
          .toSorted(),
      );
      expect(summary).toContain("judged by Jev");
    },
  );
});
