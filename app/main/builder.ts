// Starts the builder, the process that makes the files of painted worlds, and
// connects it to the world service.

import { join } from "node:path";
import {
  MessageChannelMain,
  type MessagePortMain,
  utilityProcess,
} from "electron";
import { BUILDER_FLAGS } from "../builder/flags.ts";
import type { FromMain } from "../world-service/protocol.ts";

export function startBuilder(
  here: string,
  toService: (message: FromMain, ports?: MessagePortMain[]) => void,
): { stop(): void } {
  const builder = utilityProcess.fork(join(here, "builder.js"), [], {
    serviceName: "Gaia builder",
    stdio: "inherit",
    execArgv: BUILDER_FLAGS,
  });
  const { port1, port2 } = new MessageChannelMain();
  builder.postMessage(null, [port1]);
  toService({ type: "builder.port" }, [port2]);
  builder.on("exit", (code) =>
    toService({ type: "builder.down", reason: `exited with code ${code}` }),
  );
  return {
    stop(): void {
      builder.kill();
    },
  };
}
