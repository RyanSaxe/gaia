// Runs before each installer is packaged. It stops one that would come without the
// example, or with one that belongs to another version of the app.

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { checkMade } from "../example/made.ts";

const app = resolve(import.meta.dirname, "..");

export default (): Promise<void> =>
  checkMade(resolve(app, "dist-example"), {
    source: resolve(app, "example"),
    builder: pathToFileURL(resolve(app, "out/main/builder.js")),
  });
