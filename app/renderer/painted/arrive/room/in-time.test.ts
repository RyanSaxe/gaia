import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inTime } from "./in-time.ts";

const after = (ms: number): Promise<string> =>
  new Promise((resolve) => {
    setTimeout(() => resolve("lantern"), ms);
  });

describe("what a room waits for", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("is there when it comes in time", async () => {
    const came = inTime(after(300), 500);
    await vi.advanceTimersByTimeAsync(300);
    expect(await came).toBe("lantern");
  });

  it("is given up once it is late, and doesn't come after all", async () => {
    const came = inTime(after(800), 500);
    await vi.advanceTimersByTimeAsync(500);
    expect(await came).toBeUndefined();
  });

  it("is given up at once when it fails", async () => {
    const told = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const gone = Promise.reject(new Error("no such file"));
    expect(await inTime(gone, 500)).toBeUndefined();
    expect(told).toHaveBeenCalledOnce();
  });
});
