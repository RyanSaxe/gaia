// Resolves the Rust `gaia-engine` binary path across packaged app bundles,
// local development checkouts, and explicit `GAIA_ENGINE` overrides.

import { join } from "node:path";

export interface EnginePathOptions {
  readonly envPath?: string | undefined;
  readonly isPackaged: boolean;
  readonly resourcesPath: string;
  readonly repoRoot: string;
  readonly platform: NodeJS.Platform;
}

export function resolveEnginePath(options: EnginePathOptions): string {
  const override = options.envPath?.trim();
  if (override !== undefined && override.length > 0) return override;
  const binary =
    options.platform === "win32" ? "gaia-engine.exe" : "gaia-engine";
  if (options.isPackaged) return join(options.resourcesPath, binary);
  return join(options.repoRoot, "target", "debug", binary);
}
