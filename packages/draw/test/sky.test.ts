import { Sky } from "@gaia/draw";
import { describe, expect, it } from "vitest";
import { PaperChip } from "./chip.ts";

/** A sky of a few dots, without a cloud. */
const PAINTED = {
  seed: 1,
  size: [2, 2],
  bodies: [],
  pictures: {
    cover: new Uint8Array(4),
    open: new Uint8Array(4),
    first: new Uint8Array(4),
    lasts: new Uint8Array(4),
    rest0: new Uint8Array(1),
    rest1: new Uint8Array(1),
    rest2: new Uint8Array(1),
    rest3: new Uint8Array(1),
    rest4: new Uint8Array(1),
  },
  tables: new Int16Array(),
  peak: 1,
} as const;

/** One dot of a picture as a shader reads it. */
interface Row {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

/** What the shader of land's end finds in a list, by the name it has for it. */
function listsOn({ programs, uploaded }: PaperChip): {
  readonly text: string;
  readonly list: (name: string) => Row[];
} {
  const text = programs.find((own) => own.text.includes("uLists"))?.text ?? "";
  const [picture] = uploaded;
  if (picture === undefined) throw new Error("There are no lists.");
  const { wide, numbers } = picture;
  const list = (name: string): Row[] => {
    const reads = new RegExp(`vec4 ${name}\\(int i\\).*ivec2\\(i, (\\d+)\\)`);
    const row = Number(reads.exec(text)?.[1]);
    return Array.from({ length: wide }, (_, i) => {
      const at = (row * wide + i) * 4;
      const [x = NaN, y = NaN, z = NaN, w = NaN] = numbers.slice(at, at + 4);
      return { x, y, z, w };
    });
  };
  return { text, list };
}

/** How often the first loop of a function runs. */
function turnsOf(text: string, name: string): number {
  const body = text.slice(text.indexOf(`${name}(vec2`));
  return Number(/for \(int i = 0; i < (\d+)/.exec(body)?.[1]);
}

/** The rows of a list up to its last one that holds anything. The picture is as wide as the longest list, so the others end in zeros. */
const filled = (rows: readonly Row[]): readonly Row[] =>
  rows.slice(
    0,
    rows.findLastIndex(({ x, y, z, w }) => [x, y, z, w].some((v) => v !== 0)) +
      1,
  );

describe.each([1, 2, 3])("land's end of seed %i", (seed) => {
  const painted = async (): Promise<{ chip: PaperChip; sky: Sky }> => {
    const chip = new PaperChip();
    const sky = await Sky.of(chip.gl, PAINTED, { seed, open: seed });
    return { chip, sky };
  };

  it("finds every billow of every wreath of cloud", async () => {
    const { text, list } = listsOn((await painted()).chip);
    const count = turnsOf(text, "lowCloud");
    expect(count).toBeGreaterThan(0);
    const wreaths = filled(list("lowAt"));
    expect(wreaths).toHaveLength(count);
    expect(wreaths.every(({ w: tall }) => tall > 0)).toBe(true);
    // Every wreath has three heads.
    expect(filled(list("lowHead"))).toHaveLength(count * 3);
    const spans = filled(list("lowOf"));
    expect(spans).toHaveLength(count);
    let end = 0;
    for (const { x: from, y: to } of spans) {
      expect(from).toBe(end);
      expect(to).toBeGreaterThan(from);
      end = to;
    }
    const billows = filled(list("lowBillow"));
    expect(billows).toHaveLength(end);
    expect(billows.every(({ z: radius }) => radius > 0)).toBe(true);
  });

  it("finds every mountain with all its crests", async () => {
    const { text, list } = listsOn((await painted()).chip);
    const count = turnsOf(text, "float alps");
    expect(count).toBeGreaterThan(0);
    const mountains = filled(list("mount"));
    expect(mountains).toHaveLength(count);
    expect(mountains.every(({ z: reach }) => reach > 0)).toBe(true);
    const crests = filled(list("crestA"));
    expect(crests.length).toBeGreaterThan(count);
    expect(crests.length % count).toBe(0);
    expect(crests.every(({ z, w }) => Math.hypot(z, w) > 0)).toBe(true);
    const heights = filled(list("crestH"));
    expect(heights).toHaveLength(crests.length);
    expect(heights.every(({ x: from, y: to }) => from > 0 && to > 0)).toBe(
      true,
    );
  });

  it("leaves nothing on the chip", async () => {
    const { chip, sky } = await painted();
    sky.drop();
    expect(chip.held.size).toBe(0);
  });
});
