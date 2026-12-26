import { describe, expect, it } from "vitest";
import { type Picture, picturesIn } from "./drawings.ts";

const drawing = (height: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ${height}"></svg>`;
const FILES: Readonly<Record<string, string>> = {
  "docs/images/flow-dark.svg": drawing(520),
  "docs/images/flow-light.svg": drawing(500),
  "docs/a b.svg": drawing(100),
};
const find = (text: string): Picture[] =>
  picturesIn(text.split("\n"), "docs/guide/a.md", (path) => FILES[path]);
const heights = (text: string): (number | undefined)[] =>
  find(text).map((p) => p.drawing?.height);

describe("the pictures of a text", () => {
  it("are the project's drawings, the one made for the dark if there is one", () => {
    const [picture, ...others] = find(
      '# A\n<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="../images/flow-dark.svg">\n  <img alt="flow" src="../images/flow-light.svg">\n</picture>\ntext',
    );
    expect(others).toEqual([]);
    expect(picture).toMatchObject({
      from: 1,
      to: 4,
      drawing: { width: 1200, height: 520 },
    });
  });

  it("are found by any way of naming a file", () => {
    expect(heights('![flow](../images/flow-light.svg "title")')).toEqual([500]);
    expect(
      heights('<img\n  src="/docs/images/flow-dark.svg"\n  alt="x">'),
    ).toEqual([520]);
    expect(heights("![b](../a%20b.svg?raw=true)")).toEqual([100]);
  });

  it("leave their lines out if they aren't in the project", () => {
    const left = [{ from: 0, to: 0 }];
    expect(find("![b](https://x.y/b.svg) [![c](c.svg)](https://x.y)")).toEqual(
      left,
    );
    expect(find('<img src="missing.png">')).toEqual(left);
    expect(find("![out](../../../docs/images/flow-dark.svg)")).toEqual(left);
  });

  it("never take words away", () => {
    for (const text of [
      "see ![b](x.svg) for more",
      '```\n<img src="a">\n```',
      "<picture> is a tag",
      "<picture>\nnever closed",
      "`![x](y)` shows one",
    ]) {
      expect(find(text), text).toEqual([]);
    }
  });
});
