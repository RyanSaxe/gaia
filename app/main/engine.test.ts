import { afterEach, describe, expect, it } from "vitest";
import { type Engine, superviseEngine } from "./engine.ts";

// A stand-in engine that echoes each line and exits with code 3 on "quit".
const ECHO =
  "require('readline').createInterface({ input: process.stdin }).on('line', (l) => (l === 'quit' ? process.exit(3) : console.log(l)))";

const noop = (): void => {};

/** Returns a promise and the function that resolves it. */
function signal(): { promise: Promise<void>; resolve: () => void } {
  let resolve = noop;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

let engine: Engine | undefined;
afterEach(() => engine?.stop());

describe("the engine supervisor", () => {
  it("relays lines both ways and restarts the engine when it exits", async () => {
    const events: string[] = [];
    let ups = 0;
    const steps = { first: signal(), echoed: signal(), second: signal() };
    engine = superviseEngine(process.execPath, ["-e", ECHO], {
      up: () => {
        events.push("up");
        (++ups === 1 ? steps.first : steps.second).resolve();
      },
      down: (reason) => events.push(`down: ${reason}`),
      line: (line) => {
        events.push(`line: ${line}`);
        steps.echoed.resolve();
      },
    });
    await steps.first.promise;
    expect(engine.send("hello")).toBe(true);
    await steps.echoed.promise;
    engine.send("quit");
    await steps.second.promise;
    expect(events).toEqual([
      "up",
      "line: hello",
      "down: exited with code 3",
      "up",
    ]);
  });

  it("restarts immediately with a refreshed environment from options.env", async () => {
    const ENV_ECHO =
      "require('readline').createInterface({ input: process.stdin }).on('line', () => console.log(process.env.GAIA_TEST_KEY ?? 'none'))";
    let keyValue = "first";
    let ups = 0;
    const steps = {
      firstUp: signal(),
      firstLine: signal(),
      secondUp: signal(),
      secondLine: signal(),
    };
    const lines: string[] = [];
    engine = superviseEngine(
      process.execPath,
      ["-e", ENV_ECHO],
      {
        up: () => {
          (++ups === 1 ? steps.firstUp : steps.secondUp).resolve();
        },
        down: () => {},
        line: (line) => {
          lines.push(line);
          (lines.length === 1 ? steps.firstLine : steps.secondLine).resolve();
        },
      },
      { env: () => ({ ...process.env, GAIA_TEST_KEY: keyValue }) },
    );
    await steps.firstUp.promise;
    engine.send("ping");
    await steps.firstLine.promise;
    keyValue = "second";
    engine.restart();
    await steps.secondUp.promise;
    engine.send("ping");
    await steps.secondLine.promise;
    expect(lines).toEqual(["first", "second"]);
  });
});
