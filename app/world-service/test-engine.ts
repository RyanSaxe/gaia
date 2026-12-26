// Starts the real engine for tests, never with the person's key: it is live only
// against a loopback address.

import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { cargoEnv } from "../../tools/cargo-env.ts";
import { createEngineClient, type LineClient } from "./engine-client.ts";

const REPO = resolve(import.meta.dirname, "../..");
const ENGINE = join(
  REPO,
  "target",
  "debug",
  process.platform === "win32" ? "gaia-engine.exe" : "gaia-engine",
);

/** A clean build takes minutes on CI's machines, and another test file's build may hold cargo's lock meanwhile. */
export const ENGINE_BUILD_MS = 900_000;

export function buildEngine(): void {
  execFileSync("cargo", ["build", "-p", "gaia-engine", "--quiet"], {
    cwd: REPO,
    env: cargoEnv(),
    stdio: "inherit",
  });
}

export class TestEngines {
  readonly #running: ChildProcess[] = [];

  /** Starts one that keeps its store in `data`. It sends to `endpoint`, or without one has Jev off. */
  start(data: string, endpoint?: string): LineClient {
    const {
      OPENROUTER_API_KEY: _key,
      GAIA_JEV: _live,
      GAIA_JEV_ENDPOINT: _endpoint,
      ...env
    } = process.env;
    const child = spawn(ENGINE, ["rpc"], {
      env: {
        ...env,
        GAIA_DATA_DIR: data,
        ...(endpoint === undefined
          ? {}
          : { GAIA_JEV: "live", GAIA_JEV_ENDPOINT: endpoint }),
      },
      stdio: ["pipe", "pipe", "inherit"],
    });
    this.#running.push(child);
    const client = createEngineClient((line) =>
      child.stdin?.write(`${line}\n`),
    );
    if (child.stdout !== null) {
      createInterface({ input: child.stdout }).on("line", (line) =>
        client.receive(line),
      );
    }
    return client;
  }

  stop(): void {
    for (const engine of this.#running) engine.kill();
  }
}
