// Stands in for the engine while the example is open. The engine reads code from folders,
// and the example has none. So its world opens without the network, a key or a store.

import type { EngineClient, EngineMethods } from "@gaia/schema";
import type { Example } from "./read.ts";

type Answers = {
  readonly [M in keyof EngineMethods]?: () => EngineMethods[M]["result"];
};

export function exampleEngine({ graph, texts, says }: Example): EngineClient {
  const answers: Answers = {
    "project.graph": () => graph,
    "project.commit": () => ({ commit: null }),
    "project.texts": () => ({ texts }),
    "store.get": () => null,
    "store.read": () => ({ records: says }),
    "jev.status": () => ({ key: false, live: false }),
    "jev.batch": () => ({ responses: [] }),
  };
  return {
    async call<M extends keyof EngineMethods>(
      method: M,
    ): Promise<EngineMethods[M]["result"]> {
      const answer = answers[method];
      if (answer === undefined) {
        throw new Error(`The example can't answer ${method}.`);
      }
      return answer();
    },
  };
}
