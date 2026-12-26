import { describe, expect, it } from "vitest";
import { besideName, idAt, namesIn } from "./called.ts";

const nameOf = namesIn({
  regions: ["dir:", "dir:engine/src", "dir:tools/src", "dir:app"].map(
    (lead) => ({ lead, name: "@x/gaia" }),
  ),
  placed: [
    { id: "dir:engine", name: "@x/gaia-engine" },
    { id: "file:engine/src/main.rs", name: "main.rs" },
    { id: "dir:engine/src", name: "src" },
  ].map((entity) => ({ entity })),
});

describe("the name of a place", () => {
  it("is the one on its sign, wherever one reads it", () => {
    const names = {
      "/": "gaia",
      "engine/src/": "engine",
      "engine/": "gaia-engine",
      "app/": "app",
      "app/unseen/": "unseen",
      "engine/src/main.rs": "main.rs",
    };
    for (const [path, name] of Object.entries(names)) {
      expect(nameOf(idAt(path)), path).toBe(name);
    }
    expect(nameOf("def:engine/src/main.rs#run")).toBe("main.rs");
  });

  it("gives the whole path together with what stands beside it", () => {
    expect(besideName("a/b/c.ts", "c.ts")).toBe("a/b");
    expect(besideName("a/b/c.ts", "b/c.ts")).toBe("a");
    expect(besideName("app/", "app")).toBe("");
    // The end of the path is not its name, so all of it is told.
    expect(besideName("engine/src/", "engine")).toBe("engine/src");
  });
});
