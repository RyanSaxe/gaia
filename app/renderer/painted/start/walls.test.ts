import { describe, expect, it } from "vitest";
import {
  type Framed,
  type MapForm,
  MOST,
  type Wall,
  nameUnder,
  wallFor,
} from "./walls.ts";

const WINDOWS = {
  wide: { width: 1280, height: 720 },
  square: { width: 900, height: 900 },
  slim: { width: 560, height: 1000 },
};

/** Every way in which so many worlds may have maps of both forms. */
const formsOf = (count: number): MapForm[][] =>
  Array.from({ length: 2 ** count }, (_, k) =>
    Array.from({ length: count }, (__, i) => ((k >> i) & 1 ? "tall" : "wide")),
  );

interface Box {
  readonly what: string;
  readonly x: readonly [number, number];
  readonly y: readonly [number, number];
}
const boxOf = (what: string, { x, y, width, height, frame }: Framed): Box => ({
  what,
  x: [x - width / 2 - frame, x + width / 2 + frame],
  y: [y, y + height + 2 * frame],
});
/** What a short name takes below its painting. */
function nameOf(what: string, own: Framed): Box {
  const { size, line } = nameUnder(own);
  return {
    what,
    x: [own.x - 3 * size, own.x + 3 * size],
    y: [line - 0.65 * size, own.y - 0.001],
  };
}
/** Everything on a wall that takes a place there. */
const boxesOf = ({ paintings, canvas, slate }: Wall): Box[] => [
  ...paintings.flatMap((own, i) => [
    boxOf(`painting ${i + 1}`, own),
    nameOf(`name ${i + 1}`, own),
  ]),
  boxOf("canvas", canvas),
  boxOf("slate", slate),
];
/** How much wall there is between two frames, in meters. */
const AIR = 0.04;
const framesOf = ({ paintings, canvas, slate }: Wall): Box[] =>
  [...paintings, canvas, slate].map((own, i) => {
    const { x, y, width, height, frame } = own;
    return boxOf(`frame ${i + 1}`, {
      x,
      y: y - AIR / 2,
      frame,
      width: width + AIR,
      height: height + AIR,
    });
  });
const touch = (a: Box, b: Box): boolean =>
  a.x[0] < b.x[1] && b.x[0] < a.x[1] && a.y[0] < b.y[1] && b.y[0] < a.y[1];

/** What lies over one another. */
const touching = (boxes: readonly Box[]): string[] =>
  boxes.flatMap((a, i) =>
    boxes
      .slice(0, i)
      .filter((b) => touch(a, b))
      .map((b) => `${a.what} and ${b.what}`),
  );

describe.each(Object.entries(WINDOWS))(
  "the wall in a %s window",
  (_, window) => {
    const walls = Array.from({ length: MOST }, (__, k) => formsOf(k + 1))
      .flat()
      .map((forms) => ({ forms, wall: wallFor(window, forms) }));

    it("hangs no frame and no name over another, whatever forms the maps have", () => {
      for (const { forms, wall } of walls) {
        expect(touching(boxesOf(wall)), forms.join()).toEqual([]);
      }
    });

    it("leaves some wall between the frames", () => {
      for (const { forms, wall } of walls) {
        expect(touching(framesOf(wall)), forms.join()).toEqual([]);
      }
    });

    it("shows all of it", () => {
      for (const { wall } of walls) {
        const { x, y, width, height } = wall.sight;
        for (const own of [...wall.paintings, wall.canvas, wall.slate]) {
          const box = boxOf("", own);
          expect(box.x[0]).toBeGreaterThan(x - width / 2);
          expect(box.x[1]).toBeLessThan(x + width / 2);
          expect(box.y[1]).toBeLessThan(y + height / 2);
        }
      }
    });

    it("hangs what was opened last largest", () => {
      for (const { wall } of walls) {
        const [newest, ...others] = wall.paintings.map(({ height }) => height);
        expect(Math.max(0, ...others)).toBeLessThan(newest as number);
      }
    });
  },
);
