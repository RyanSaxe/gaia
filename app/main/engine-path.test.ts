import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveEnginePath, resolveHastePath } from "./engine-path.ts";

it("finds the library for speed beside the engine, on macOS alone", () => {
  const resourcesPath = "/Applications/Gaia.app/Contents/Resources";
  const mac = { resourcesPath, repoRoot: "/repo", platform: "darwin" } as const;
  const name = "libgaia_haste.dylib";
  expect(resolveHastePath({ ...mac, isPackaged: true })).toBe(
    join(resourcesPath, name),
  );
  expect(resolveHastePath({ ...mac, isPackaged: false })).toBe(
    join("/repo", "target", "debug", name),
  );
  const linux = { ...mac, platform: "linux", isPackaged: true } as const;
  expect(resolveHastePath(linux)).toBeUndefined();
});

describe("resolveEnginePath", () => {
  it("prefers a non-empty GAIA_ENGINE override", () => {
    expect(
      resolveEnginePath({
        envPath: " /custom/gaia-engine ",
        isPackaged: true,
        resourcesPath: "/Applications/Gaia.app/Contents/Resources",
        repoRoot: "/repo",
        platform: "darwin",
      }),
    ).toBe("/custom/gaia-engine");
  });

  it("loads the bundled binary from resourcesPath when packaged", () => {
    expect(
      resolveEnginePath({
        envPath: "   ",
        isPackaged: true,
        resourcesPath: "/Applications/Gaia.app/Contents/Resources",
        repoRoot: "/repo",
        platform: "darwin",
      }),
    ).toBe(join("/Applications/Gaia.app/Contents/Resources", "gaia-engine"));

    expect(
      resolveEnginePath({
        isPackaged: true,
        resourcesPath: "C:\\Gaia\\resources",
        repoRoot: "C:\\repo",
        platform: "win32",
      }),
    ).toBe(join("C:\\Gaia\\resources", "gaia-engine.exe"));
  });

  it("falls back to target/debug in development", () => {
    expect(
      resolveEnginePath({
        isPackaged: false,
        resourcesPath: "/ignored",
        repoRoot: "/repo",
        platform: "linux",
      }),
    ).toBe(join("/repo", "target", "debug", "gaia-engine"));
  });
});
