import { serialize } from "node:v8";
import { expect, it } from "vitest";
import { digestOf } from "./digest.ts";

it("plain data has one name, however the engine holds it", () => {
  const whole = [18];
  // Cut from a list with a fraction in it, the same number is still held as one.
  const cut = [18, 0.5].slice(0, 1);
  expect(serialize(cut)).not.toEqual(serialize(whole));
  expect(digestOf(cut)).toBe(digestOf(whole));
  const numbers = Float32Array.of(0, 1, 2);
  const shared = new Float32Array(new SharedArrayBuffer(12));
  shared.set(numbers);
  expect(digestOf(shared)).toBe(digestOf(numbers));
  expect(digestOf(numbers.subarray(1))).toBe(digestOf(Float32Array.of(1, 2)));
});

it("other data has another name", () => {
  const all = [
    undefined,
    null,
    false,
    0,
    -0,
    "",
    [],
    {},
    [0],
    ["0"],
    { a: 0 },
    { a: undefined },
    { b: 0 },
    [[], []],
    [[[]]],
    ["ab", "c"],
    ["a", "bc"],
    new Uint8Array(4),
    new Float32Array(1),
    new Uint8Array(100_000),
    new Uint8Array(100_001),
  ];
  expect(new Set(all.map(digestOf)).size).toBe(all.length);
});

it("knows a thing that is there twice from two that look the same", () => {
  const thing = { height: 1 };
  expect(digestOf([thing, thing])).toBe(digestOf([thing, thing]));
  expect(digestOf([thing, { height: 2 }])).not.toBe(digestOf([thing, thing]));
});
