import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { needRoom, threadsFor } from "./limits.ts";

describe("a build", () => {
  it("takes the threads it is offered, but fewer the wider the land is", () => {
    expect(threadsFor(4, 320)).toBe(4);
    const [small, large, vast] = [320, 800, 1e5].map((size) =>
      threadsFor(1000, size),
    );
    expect(small).toBeLessThan(12);
    expect(large).toBeLessThan(small as number);
    expect(large).toBeGreaterThan(5);
    expect(vast).toBe(1);
  });

  it("begins only where the disk has room for its world", async () => {
    await expect(needRoom(tmpdir(), 10)).resolves.toBeUndefined();
    await expect(needRoom(tmpdir(), 1e8)).rejects.toThrow(/needs about .* GB/);
  });
});
