// Resolves the paths of what Rust builds, the `gaia-engine` binary and the small
// library for speed, across packaged app bundles, local development checkouts, and
// explicit `GAIA_ENGINE` overrides.

import { join } from "node:path";

export interface EnginePathOptions {
  readonly envPath?: string | undefined;
  readonly isPackaged: boolean;
  readonly resourcesPath: string;
  readonly repoRoot: string;
  readonly platform: NodeJS.Platform;
}

const builtByRust = (
  name: string,
  { isPackaged, resourcesPath, repoRoot }: Omit<EnginePathOptions, "envPath">,
): string =>
  isPackaged
    ? join(resourcesPath, name)
    : join(repoRoot, "target", "debug", name);

/** The library by which the builder's threads ask for speed (`app/builder/haste.ts`). Only macOS needs it. */
export const resolveHastePath = (
  options: Omit<EnginePathOptions, "envPath">,
): string | undefined =>
  options.platform === "darwin"
    ? builtByRust("libgaia_haste.dylib", options)
    : undefined;

export function resolveEnginePath(options: EnginePathOptions): string {
  const override = options.envPath?.trim();
  if (override !== undefined && override.length > 0) return override;
  const binary =
    options.platform === "win32" ? "gaia-engine.exe" : "gaia-engine";
  return builtByRust(binary, options);
}
