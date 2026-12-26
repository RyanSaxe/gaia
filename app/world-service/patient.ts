// An engine that is asked again. It may end in the middle of a question, and main starts
// it anew. Whoever asks through this one hears nothing of it and only waits longer.

import type { EngineClient, EngineMethods } from "@gaia/schema";
import { EngineGone } from "./engine-client.ts";

/** So often one question is asked. One that ends the engine every time will not be answered. */
export const TRIES = 3;

/** Whether an answer costs money. It may have been paid for although it never came, so whoever asks has to know. */
function isPaid(method: string, params: unknown): boolean {
  if (method === "understanding.next") return true;
  const { requests } = params as { requests?: readonly unknown[] };
  return method === "jev.batch" && requests?.length !== 0;
}

/** `ready` resolves when the engine can be asked, however long that takes. */
export const patient = (
  engine: EngineClient,
  ready: () => Promise<void>,
): EngineClient => ({
  async call<M extends keyof EngineMethods>(
    method: M,
    params: EngineMethods[M]["params"],
  ): Promise<EngineMethods[M]["result"]> {
    const tries = isPaid(method, params) ? 1 : TRIES;
    for (let tried = 1; ; tried++) {
      await ready();
      try {
        return await engine.call(method, params);
      } catch (error) {
        if (!(error instanceof EngineGone) || tried === tries) throw error;
      }
    }
  },
});
