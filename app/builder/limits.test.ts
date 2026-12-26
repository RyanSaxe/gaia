import { statfs } from "node:fs/promises";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { NoRoom, needRoom, roomForPieces } from "./limits.ts";

describe("a build", () => {
  it("begins only where the disk has room for its world", async () => {
    const asked: number[] = [];
    const room = (size: number): Promise<void> =>
      needRoom(tmpdir(), size, (bytes) => {
        asked.push(bytes);
        return Promise.resolve();
      });
    await room(10);
    expect(asked).toEqual([]);
    await expect(room(1e8)).rejects.toThrow(/needs about .* GB/);
    await expect(room(1e8)).rejects.toBeInstanceOf(NoRoom);
    expect(asked).toHaveLength(2);
  });

  it("keeps pieces in a tenth of the free disk at most", async () => {
    const { bavail, bsize } = await statfs(tmpdir());
    const room = await roomForPieces(tmpdir());
    expect(room).toBeGreaterThan(0);
    // Others write to this disk as well.
    expect(room).toBeLessThan(0.11 * bavail * bsize);
  });
});
