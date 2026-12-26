// Compiles land's end in one of its ways, twice, the second time as at a later start of the app. A trial only.
// Usage: tsx tools/form-trial/run.ts WAY [--warp] [--strips 0,5,10] [--beside] [--keep FILE] [--once]
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    warp: { type: "boolean", default: false },
    strips: { type: "string", default: "0,5,10" },
    beside: { type: "boolean", default: false },
    once: { type: "boolean", default: false },
    keep: { type: "string" },
  },
});
const way = positionals[0] ?? "picture-own-text";
const scratch = mkdtempSync(join(tmpdir(), "form-trial-"));
await build({
  entryPoints: [join(import.meta.dirname, "page.ts")],
  bundle: true,
  format: "iife",
  outfile: join(scratch, "page.js"),
});
writeFileSync(
  join(scratch, "page.html"),
  '<!doctype html><meta charset="utf-8" /><body><script src="page.js"></script></body>',
);
const electron = createRequire(
  resolve(import.meta.dirname, "../../app/package.json"),
)("electron") as string;
const before =
  process.env.TRIAL_PRELOAD === undefined
    ? []
    : ["-r", process.env.TRIAL_PRELOAD];
const LIMIT = 900;

function opened(which: string): Promise<number | null> {
  const said = join(scratch, `${which}.txt`);
  const query = {
    way,
    strips: values.strips,
    ...(values.beside && { beside: "1" }),
    ...(values.keep && { keep: "1" }),
  };
  const FORM_TRIAL = JSON.stringify({
    page: join(scratch, "page.html"),
    said,
    profile: join(scratch, "profile"),
    query,
    warp: values.warp,
    limit: LIMIT,
    keep: values.keep,
  });
  return new Promise((done) => {
    const app = spawn(
      electron,
      [...before, join(import.meta.dirname, "main.mjs")],
      { env: { ...process.env, FORM_TRIAL }, stdio: "ignore" },
    );
    let told = 0;
    const tell = (): void => {
      const lines = existsSync(said)
        ? readFileSync(said, "utf8").split("\n").slice(0, -1)
        : [];
      for (const line of lines.slice(told)) {
        console.log(`${way}, ${which} start, ${line}`);
      }
      told = lines.length;
    };
    const telling = setInterval(tell, 1000);
    app.once("close", (code) => {
      clearInterval(telling);
      tell();
      done(code);
    });
  });
}
const code = await opened("first");
if (code === 0 && !values.once) await opened("second");
process.exitCode = code ?? 1;
