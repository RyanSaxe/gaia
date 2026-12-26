import { drawsFrom } from "@gaia/numbers";
import { Planes, PlanesReader } from "@gaia/pieces";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

/** Records of a place that moves on a little, a random byte pair and a number that seldom changes. */
function records(count: number): Uint16Array {
  const draw = drawsFrom(4);
  let place = 65_000;
  return Uint16Array.from({ length: count * 4 }, (_, i) => {
    if (i % 4 === 0) place += Math.floor(draw() * 300) - 100;
    return [place, draw() * 65_536, Math.floor(i / 400), 65_535][i % 4] ?? 0;
  });
}

const joined = (parts: readonly Uint8Array[]): Uint8Array =>
  Buffer.concat(parts);

describe("numbers sorted for a zip", () => {
  const numbers = records(5000);
  const floats = Float32Array.from([1.5, -0, NaN, 1e-9, Infinity, 0]);
  const strips = Uint16Array.from([0, 1, 2, 3, 0xffff, 900, 4, 5, 899, 0]);
  const triangles = Uint32Array.from([0, 1, 2, 90_000, 3, 1, 0xffffffff, 2]);

  it("come back whatever their type is", () => {
    const planes = new Planes();
    const tables = [
      Int16Array.from([-3, 7, 32_767, -32_768, 5]),
      Int32Array.from([-1, 2 ** 31 - 1, 0]),
      Float64Array.from([Math.PI, -1e-300, 2 ** 53]),
      Uint8Array.from([1, 255, 0, 9]),
    ];
    const kept = tables.map((own) =>
      planes.add("t", own, Math.max(2, own.BYTES_PER_ELEMENT)),
    );
    const { table, bytes } = planes.streams;
    const reader = new PlanesReader(table, joined(bytes));
    expect(kept.map((own) => reader.read("t", own))).toEqual(tables);
  });

  it("come back as they were", () => {
    const planes = new Planes();
    const kept = [
      planes.add("a", numbers, 8),
      planes.add("a", numbers.subarray(0, 8), 8),
      planes.add("b", floats, 4),
    ];
    const lists = [
      planes.addIndex("i", strips),
      planes.addIndex("i", triangles),
    ];
    const { table, bytes } = planes.streams;
    const reader = new PlanesReader(table, joined(bytes));
    const [first, second, third] = kept.map((own, i) =>
      reader.read(i < 2 ? "a" : "b", own),
    );
    expect(first).toEqual(numbers);
    expect(second).toEqual(numbers.subarray(0, 8));
    expect(new Uint8Array((third as Float32Array).buffer)).toEqual(
      new Uint8Array(floats.buffer),
    );
    expect(lists.map((own) => reader.read("i", own))).toEqual([
      strips,
      triangles,
    ]);
  });

  it("may be taken apart one by one and joined", () => {
    const [all, one, two] = [new Planes(), new Planes(), new Planes()];
    for (const planes of [all, one]) planes.add("a", numbers, 8);
    for (const planes of [all, two]) {
      planes.add("a", numbers.subarray(0, 8), 8);
      planes.addIndex("i", strips);
    }
    const together = new Planes();
    for (const { streams } of [one, two]) together.join(streams);
    expect(together.streams).toEqual(all.streams);
  });

  it("take less room in a zip", () => {
    const planes = new Planes();
    planes.add("a", numbers, 8);
    const sorted = gzipSync(joined(planes.streams.bytes)).length;
    const plain = gzipSync(new Uint8Array(numbers.buffer)).length;
    expect(sorted).toBeLessThan(plain * 0.8);
  });
});
