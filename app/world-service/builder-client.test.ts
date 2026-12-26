import { expect, it } from "vitest";
import type { ToBuilder } from "../builder/protocol.ts";
import { createBuilderClient } from "./builder-client.ts";

const FINDING = { worlds: "/worlds", sky: 1, graph: {} as never };
const WORLD = { name: "w1", sky: "sky", land: [] };

it("a builder that was started again gets what waited for it, and first hears which world is shown", async () => {
  const client = createBuilderClient();
  const first: ToBuilder[] = [];
  client.connect((message) => first.push(message));
  const found = client.find(FINDING);
  client.receive({ type: "found", id: 1, world: WORLD });
  await found;

  const lost = client.find(FINDING);
  client.disconnect("The builder exited with code 1.");
  await expect(lost).rejects.toThrow("The builder exited with code 1.");
  void client.find(FINDING);
  const second: ToBuilder[] = [];
  client.connect((message) => second.push(message));
  expect(second).toMatchObject([
    { type: "shown", worlds: "/worlds", name: "w1" },
    { type: "find" },
  ]);
});
