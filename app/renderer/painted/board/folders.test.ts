import { describe, expect, it } from "vitest";
import { namesIn } from "./called.ts";
import { foldersCalled, foldersIn } from "./folders.ts";

/** A world of folders by their paths, each with its village, and a file. */
const PATHS = [
  "",
  "harbor/src",
  "packages/sky/src",
  "packages/skyline",
  "mill",
];
const placed = [
  // The folder above a village holds nothing but it, and bears its name.
  { kind: "home", entity: { id: "dir:harbor", name: "harbor" } },
  ...PATHS.map((path) => ({
    kind: "landmark",
    entity: { id: `dir:${path}`, name: path.split("/").at(-1) as string },
  })),
  { kind: "home", entity: { id: "file:harbor.ts", name: "harbor.ts" } },
];
const regions = PATHS.map((path) => ({ lead: `dir:${path}`, name: "gaia" }));
const folders = foldersIn(placed, namesIn({ placed, regions }));
const found = (word: string): string[] =>
  foldersCalled(word, folders).map(({ path }) => path);

describe("the folders in a search", () => {
  it("are found by the names on their signs, which their paths may not end with", () => {
    expect(found("Harbor")).toContain("harbor/src/");
    expect(found("gaia")).toEqual(["/"]);
  });

  it("begin with the one that is called just so, and with the village on the map", () => {
    expect(found("sky")).toEqual(["packages/sky/src/", "packages/skyline/"]);
    expect(found("harbor")).toEqual(["harbor/src/", "harbor/"]);
  });

  it("are left out where the letters stand inside a word, or only in the path", () => {
    expect(found("ill")).toEqual([]);
    expect(found("src")).toEqual([]);
    expect(found("packages")).toEqual([]);
  });

  it("are found by their path if one types a slash", () => {
    expect(found("harbor/s")).toEqual(["harbor/src/"]);
    expect(found("packages/sk")).toEqual([
      "packages/sky/src/",
      "packages/skyline/",
    ]);
  });

  it("mark in the name what was typed", () => {
    const [sky] = foldersCalled("sk", folders);
    expect(sky?.hits).toEqual([{ line: 0, text: "sky", marks: [[0, 2]] }]);
  });
});
