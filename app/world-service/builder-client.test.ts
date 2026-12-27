import { expect, it } from "vitest";
import type { ToBuilder } from "../builder/protocol.ts";
import { type BuildOrder, createBuilderClient } from "./builder-client.ts";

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

it("a page that goes away stops the sky that is painted ahead, unless a build has done so", () => {
  const client = createBuilderClient();
  const sent: ToBuilder[] = [];
  client.connect((message) => sent.push(message));
  client.paintAhead(7);
  client.cancel();
  expect(sent).toEqual([
    { type: "sky", id: 1, sky: 7 },
    { type: "cancel", id: 1 },
  ]);
  client.paintAhead(7);
  void client
    .build({ ...FINDING, world: {} } as unknown as BuildOrder)
    .catch(() => {});
  sent.length = 0;
  client.cancel();
  expect(sent).toEqual([{ type: "cancel", id: 3 }]);
});
