import { expect, it } from "vitest";
import { Lie, readingsOf } from "./lying.ts";

const LIE = new Lie(
  {
    files: ["land.0.bin", "land.1.bin", "close.0.bin"],
    names: ["oak", "ash", "elm", "near oak"],
    places: Uint32Array.from(
      [
        [0, 0, 5, 50, 1, 2],
        [0, 5, 7, 70, 3, 4],
        [1, 0, 9, 90, 5, 6],
        [2, 30, 4, 40, 7, 8],
      ].flat(),
    ),
  },
  ["w/a/land.0.bin", "w/a/land.1.bin", "w/a/close.0.bin"],
);

it("a record is found by its name, with where it lies", () => {
  expect(LIE.find("near oak")).toEqual({
    name: "near oak",
    address: "w/a/close.0.bin",
    stretch: { from: 30, length: 4 },
    bytes: 40,
    print: "7,8",
  });
  expect(LIE.find("near ash")).toBeUndefined();
});

it("what is read before the world opens comes file by file", () => {
  expect(readingsOf(LIE.land)).toEqual([
    {
      address: "w/a/land.0.bin",
      stretches: [
        { from: 0, length: 5 },
        { from: 5, length: 7 },
      ],
    },
    { address: "w/a/land.1.bin", stretches: [{ from: 0, length: 9 }] },
  ]);
});
