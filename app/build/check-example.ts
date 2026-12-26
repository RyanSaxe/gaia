// Runs before each installer is packaged. It stops one that would come without the
// example, or with one that belongs to another version of the app.

import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

export default (): void => {
  execFileSync(
    process.execPath,
    ["--import", "tsx", "tools/example.ts", "--check"],
    { cwd: resolve(import.meta.dirname, "../.."), stdio: "inherit" },
  );
};
