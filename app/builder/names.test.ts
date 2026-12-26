import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";
import { codeVersion } from "./names.ts";

let folder = "";
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "gaia-names-"));
  await mkdir(join(folder, "chunks"));
});
afterEach(() => rm(folder, { recursive: true }));

const write = (name: string, code: string): Promise<void> =>
  writeFile(join(folder, name), code);
const version = (): Promise<string> =>
  codeVersion(pathToFileURL(join(folder, "builder.js")));

it("the version of the builder follows from all code that it runs, and from no other", async () => {
  await write("builder.js", 'new URL("./thread.js", import.meta.url)');
  await write("thread.js", 'import { rock } from "./chunks/rock.js";');
  await write("chunks/rock.js", 'import { noise } from "./noise.js"; // rock');
  await write("chunks/noise.js", 'import "./rock.js"; 1');
  await write("chunks/page.js", "1");
  const first = await version();
  await write("chunks/page.js", "2");
  expect(await version()).toBe(first);
  await write("chunks/noise.js", 'import "./rock.js"; 2');
  expect(await version()).not.toBe(first);
});
