// Runs the engine binary and restarts it whenever it exits. The restart delay
// doubles with each quick exit, from `BACKOFF.first` up to `BACKOFF.max`.

import { type ChildProcess, spawn } from "node:child_process";
import { createInterface } from "node:readline";

export interface EngineEvents {
  /** A new engine process started. */
  readonly up: () => void;
  /** The engine process exited or could not start. */
  readonly down: (reason: string) => void;
  /** One line the engine wrote to stdout. */
  readonly line: (line: string) => void;
}

export interface Engine {
  /** Writes one line to the engine's stdin. Returns false when no engine is running. */
  send(line: string): boolean;
  /** Replaces the running engine immediately using a fresh environment from `options.env`. */
  restart(): void;
  /** Stops the engine and cancels any restart. */
  stop(): void;
}

export interface EngineOptions {
  /** Returns the environment for each spawned engine process. */
  readonly env?: () => NodeJS.ProcessEnv;
}

const BACKOFF = {
  /** Delay before the first restart, in milliseconds. */
  first: 250,
  max: 4000,
  /** A run of at least this many milliseconds resets the backoff. */
  stable: 10_000,
};

export function superviseEngine(
  command: string,
  args: readonly string[],
  on: EngineEvents,
  options?: EngineOptions,
): Engine {
  let child: ChildProcess | null = null;
  /** Consecutive exits. A run that lasted `BACKOFF.stable` resets the count to 1. */
  let failures = 0;
  let generation = 0;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const start = (): void => {
    const mine = ++generation;
    const startedAt = Date.now();
    const proc = spawn(command, args, {
      stdio: ["pipe", "pipe", "inherit"],
      ...(options?.env === undefined ? {} : { env: options.env() }),
    });
    child = proc;
    // A write to an engine that just exited must not crash the main process.
    proc.stdin?.on("error", () => {});
    if (proc.stdout !== null) {
      createInterface({ input: proc.stdout }).on("line", (line) => {
        if (mine === generation) on.line(line);
      });
    }
    proc.once("spawn", () => {
      if (mine === generation) on.up();
    });

    let ended = false;
    const end = (reason: string): void => {
      if (ended || mine !== generation) return;
      ended = true;
      if (child === proc) child = null;
      on.down(reason);
      if (stopped) return;
      failures = Date.now() - startedAt >= BACKOFF.stable ? 1 : failures + 1;
      const delay = Math.min(BACKOFF.max, BACKOFF.first * 2 ** (failures - 1));
      console.error(`gaia: the engine ${reason}; restarting in ${delay} ms`);
      timer = setTimeout(start, delay);
    };
    proc.once("error", (error) => end(`could not start: ${error.message}`));
    proc.once("exit", (code, signal) =>
      end(
        signal === null
          ? `exited with code ${code}`
          : `was killed by ${signal}`,
      ),
    );
  };

  start();

  return {
    send(line): boolean {
      const stdin = child?.stdin;
      if (stdin === null || stdin === undefined || !stdin.writable) {
        return false;
      }
      stdin.write(`${line}\n`);
      return true;
    },
    restart(): void {
      clearTimeout(timer);
      timer = undefined;
      failures = 0;
      stopped = false;
      const previous = child;
      child = null;
      // Advance generation before killing so the old child's async exit cannot schedule a duplicate restart.
      generation++;
      if (previous !== null) {
        previous.kill();
        on.down("restarting");
      }
      start();
    },
    stop(): void {
      stopped = true;
      clearTimeout(timer);
      child?.kill();
    },
  };
}
