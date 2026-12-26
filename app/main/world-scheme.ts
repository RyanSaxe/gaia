// Serves the files of built worlds to the page under `gaia-world://`. The
// packaged page is loaded from a file, and `fetch` refuses other files there.

import { net, protocol } from "electron";
import { pathToFileURL } from "node:url";
import { WORLD_SCHEME, worldFileAt } from "../world-service/world-files.ts";

/** Makes the scheme known to the browser. It must run before the app is ready. */
export function registerWorldScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: WORLD_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}

export function serveWorlds(dataDir: string): void {
  protocol.handle(WORLD_SCHEME, async (request) => {
    const path = worldFileAt(dataDir, request.url);
    if (path === null) return new Response(null, { status: 404 });
    try {
      // The page asks for single records of a large file.
      const range = request.headers.get("range");
      const file = await net.fetch(
        pathToFileURL(path).href,
        range === null ? {} : { headers: { range } },
      );
      // The page's own origin is opaque when it is loaded from a file, so the answer has to allow any.
      return new Response(file.body, {
        status: range === null ? 200 : 206,
        headers: { "access-control-allow-origin": "*" },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}
