import { expect, it } from "vitest";
import { createEngineClient } from "./engine-client.ts";
import { TRIES, patient } from "./patient.ts";

/** An engine that ends at the first `ends` questions, and answers the others with their number. */
function engineThatEnds(ends: number): {
  readonly engine: ReturnType<typeof patient>;
  readonly asked: () => number;
} {
  let asked = 0;
  const client = createEngineClient((line) => {
    asked++;
    const { id } = JSON.parse(line) as { id: number };
    const now = asked;
    queueMicrotask(() => {
      if (now <= ends) client.disconnect("The engine exited with code 1.");
      else client.receive(JSON.stringify({ id, result: { commit: `${now}` } }));
    });
  });
  return {
    engine: patient(client, () => Promise.resolve()),
    asked: () => asked,
  };
}

const ROOT = { root: "/code" };

it("asks again when the engine ends, and gives up on a question that always ends it", async () => {
  const some = engineThatEnds(TRIES - 1);
  const { commit } = await some.engine.call("project.commit", ROOT);
  expect(commit).toBe(`${TRIES}`);
  const all = engineThatEnds(TRIES);
  await expect(all.engine.call("project.commit", ROOT)).rejects.toThrow(
    "The engine exited with code 1.",
  );
  expect(all.asked()).toBe(TRIES);
});

it("asks only once for what is paid", async () => {
  const { engine, asked } = engineThatEnds(1);
  const terms = { usd: 1, since: 0, ms: 1000 };
  const requests = [{} as never];
  const batch = { requests, keys: [{}], project: "p1", terms };
  await expect(engine.call("jev.batch", batch)).rejects.toThrow();
  expect(asked()).toBe(1);
  await engine.call("jev.batch", { ...batch, requests: [], keys: [] });
  expect(asked()).toBe(2);
});

it("does not ask before the engine is there", async () => {
  const starts: (() => void)[] = [];
  const started = new Promise<void>((resolve) => void starts.push(resolve));
  const sent: string[] = [];
  const client = createEngineClient((line) => sent.push(line));
  void patient(client, () => started).call("project.commit", ROOT);
  await Promise.resolve();
  expect(sent).toEqual([]);
  starts[0]?.();
  await expect.poll(() => sent.length).toBe(1);
});
