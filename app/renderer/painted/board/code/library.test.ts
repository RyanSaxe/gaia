import { MessageChannel, type MessagePort } from "node:worker_threads";
import { afterEach, describe, expect, it } from "vitest";
import { packCode } from "../../../../world-service/project-code.ts";
import type { Answer } from "../find/answer.ts";
import { type Port, serveCode } from "./desk.ts";
import { Library } from "./library.ts";
import { codeOf } from "./sample.ts";

const open: MessagePort[] = [];
afterEach(() => open.splice(0).forEach((port) => port.close()));

const portOf = <Out, In>(port: MessagePort): Port<Out, In> => ({
  postMessage: (message) => port.postMessage(message),
  addEventListener: (_, listener) =>
    void port.on("message", (data: In) => listener({ data })),
});

/** A library whose worker sits at the other end of a real channel. */
function library(): Library {
  const { port1, port2 } = new MessageChannel();
  open.push(port1, port2);
  serveCode(portOf(port2));
  return new Library(portOf(port1));
}
const packed = (text: string): Uint8Array =>
  packCode(codeOf({ files: { "a.ts": text } }));

describe("the project's code in its worker", () => {
  it("answers what was asked before it came, and only the last of several searches", async () => {
    const code = library();
    const said: string[] = [];
    const page = code.page("a.ts");
    code.search("run", () => said.push("run"));
    const answer = new Promise<Answer>((resolve) =>
      code.search("walk", (a) => {
        said.push("walk");
        if (a.isWhole) resolve(a);
      }),
    );
    code.bring(packed("run();\nwalk();\n"));
    expect((await page)?.lines).toEqual(["run();", "walk();"]);
    expect((await answer).matches).toBe(1);
    expect(said).toEqual(["walk", "walk"]);
  });

  it("gives a page it has read at once, until other code comes", async () => {
    const code = library();
    code.bring(packed("old\n"));
    expect(code.pageAtHand("a.ts")).toBeUndefined();
    await code.page("a.ts");
    expect(code.pageAtHand("a.ts")?.lines).toEqual(["old"]);
    code.bring(packed("new\n"));
    expect(code.pageAtHand("a.ts")).toBeUndefined();
    expect((await code.page("a.ts"))?.lines).toEqual(["new"]);
  });

  it("caches resolved entity places for synchronous lookup and clears them on bring()", async () => {
    const code = library();
    code.bring(packed("old\n"));
    expect(code.placeAtHand("file:a.ts")).toBeUndefined();
    const goal = await code.placeOf("file:a.ts");
    expect(goal).toEqual({ path: "a.ts", line: 1 });
    expect(code.placeAtHand("file:a.ts")).toEqual({ path: "a.ts", line: 1 });
    code.bring(packed("new\n"));
    expect(code.placeAtHand("file:a.ts")).toBeUndefined();
  });

  it("tells everybody who asks why there is no code", async () => {
    const code = library();
    const early = code.page("a.ts");
    code.bringNone("git was not found");
    await expect(early).rejects.toThrow("git was not found");
    await expect(code.placeOf("file:a.ts")).rejects.toThrow(
      "git was not found",
    );
  });
});
