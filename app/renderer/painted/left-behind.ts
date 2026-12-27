// What an earlier page left in the browser's storage, where nothing else would ever
// take it away.

/** Shapes it had baked for afar and pictures it had painted for its journal, hundreds of megabytes of what it made itself. */
const DATABASES = ["gaia-far-forms", "gaia-journal"] as const;

/** Removes them. Nobody waits for it, and where there are none it does nothing. */
export function clearLeftBehind(): void {
  for (const name of DATABASES) indexedDB.deleteDatabase(name);
}
