import { tiledFbm } from "@gaia/numbers";
import { expect, it } from "vitest";

it("a tiled sheet of noise has no seam where it is laid beside itself", () => {
  const size = 128;
  const sheet = tiledFbm(size, 4, 4, 3);
  const step = (from: number, to: number): number =>
    Math.abs((sheet[from] as number) - (sheet[to] as number));
  const inside: number[] = [];
  const across: number[] = [];
  for (let row = 0; row < size; row++) {
    for (let i = 1; i < size; i++) {
      inside.push(step(row * size + i, row * size + i - 1));
      inside.push(step(i * size + row, (i - 1) * size + row));
    }
    across.push(step(row * size, row * size + size - 1));
    across.push(step(row, (size - 1) * size + row));
  }
  expect(Math.max(...across)).toBeLessThanOrEqual(Math.max(...inside));
});
