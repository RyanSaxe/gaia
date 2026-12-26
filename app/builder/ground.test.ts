import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Settled } from "@gaia/land";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { groundFile, rememberGround, rememberedGround } from "./ground.ts";

const numbers = (count: number): Float64Array =>
  Float64Array.from({ length: count }, (_, i) => Math.sqrt(i));

/** Large tables lie in memory that all threads share. */
function shared(from: Float64Array): Float64Array {
  const table = new Float64Array(new SharedArrayBuffer(from.byteLength));
  table.set(from);
  return table;
}

describe("the ground of a project's last world", () => {
  let project: string;
  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), "gaia-ground-"));
  });
  afterEach(() => {
    rmSync(project, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("comes back to the last digit", async () => {
    const ground: Settled = {
      drawn: 320,
      tables: { base: shared(numbers(64)), near: Float32Array.of(0.1, 0.7) },
      floors: [],
      treads: {
        numbers: numbers(8),
        files: {
          size: 12,
          corner: [0, 0],
          wide: 1,
          deep: 1,
          starts: Int32Array.of(0, 1),
          things: Int32Array.of(0),
        },
      },
      voice: 0.1 + 0.2,
    };
    const worlds = join(project, "worlds");
    await rememberGround(worlds, ground);
    const back = rememberedGround(groundFile(worlds));
    expect(back).toEqual({
      ...ground,
      tables: { ...ground.tables, base: numbers(64) },
    });
  });

  it("is none before the first world, or when its file is broken", () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const path = groundFile(join(project, "worlds"));
    expect(rememberedGround(path)).toBeUndefined();
    expect(said).not.toHaveBeenCalled();
    writeFileSync(path, "no ground");
    expect(rememberedGround(path)).toBeUndefined();
    expect(said).toHaveBeenCalledOnce();
  });
});
