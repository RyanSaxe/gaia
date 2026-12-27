// Runs the builder, the process that makes the files of painted worlds, and connects it to
// the world service. When it ends, it is started again.

import { join } from "node:path";
import {
  MessageChannelMain,
  type MessagePortMain,
  utilityProcess,
} from "electron";
import { BUILDER_FLAGS } from "../builder/flags.ts";
import type { FromMain } from "../world-service/protocol.ts";
import { backoff } from "./backoff.ts";

/** `haste` is the library by which its threads ask for speed, where there is one. */
export function startBuilder(
  here: string,
  toService: (message: FromMain, ports?: MessagePortMain[]) => void,
  haste: string | undefined,
): { stop(): void } {
  const delayAfter = backoff();
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const start = (): Electron.UtilityProcess => {
    const startedAt = Date.now();
    const started = utilityProcess.fork(join(here, "builder.js"), [], {
      serviceName: "Gaia builder",
      stdio: "inherit",
      execArgv: BUILDER_FLAGS,
      env: { ...(haste && { GAIA_HASTE: haste }), ...process.env },
    });
    const { port1, port2 } = new MessageChannelMain();
    started.postMessage(null, [port1]);
    toService({ type: "builder.port" }, [port2]);
    started.on("exit", (code) => {
      const reason = `exited with code ${code}`;
      toService({ type: "builder.down", reason });
      if (stopped) return;
      const delay = delayAfter(Date.now() - startedAt);
      console.error(`gaia: the builder ${reason}; restarting in ${delay} ms`);
      timer = setTimeout(() => (builder = start()), delay);
    });
    return started;
  };
  let builder = start();
  return {
    stop(): void {
      stopped = true;
      clearTimeout(timer);
      builder.kill();
    },
  };
}
