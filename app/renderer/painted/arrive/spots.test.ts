import { describe, expect, it } from "vitest";
import type { DyedGlimpse } from "../painter.ts";
import { KINDS, MATERIALS, type Seen, type SpotKind } from "./seen.ts";
import {
  type Glimpsed,
  type Surroundings,
  seenIn,
  seenSlowly,
} from "./spots.ts";

const [WIDTH, HEIGHT] = [80, 60];
const UPRIGHT = 0.6;
const FORM = WIDTH / HEIGHT;
const EYE = { at: [0, 1.7, 0], yaw: 0, pitch: 0 } as const;
const GREEN = [0.3, 0.5, 0.2] as const;
const TIMBER = MATERIALS.indexOf("wood");
const EARTH = [0.6, 0.5, 0.4] as const;

/** A wall across the view, from the ground up to a height. */
interface Wall {
  readonly far: number;
  readonly high: number;
}

/** Looks north over level ground, green to the left and trodden to the right, at a wall. */
function glimpseOf({ far, high }: Wall): DyedGlimpse {
  const colors = new Float32Array(WIDTH * HEIGHT * 3);
  const distances = new Float32Array(WIDTH * HEIGHT);
  for (let spot = 0; spot < distances.length; spot++) {
    const [i, j] = [spot % WIDTH, Math.floor(spot / WIDTH)];
    const rise = (1 - (2 * (j + 0.5)) / HEIGHT) * Math.tan(UPRIGHT / 2);
    const down = rise < 0 ? 1.7 / -rise : Infinity;
    const isWall = down > far && 1.7 + rise * far < high;
    distances[spot] = isWall ? far : down;
    colors.set(i < WIDTH / 2 ? GREEN : EARTH, spot * 3);
  }
  const dyes = new Uint8Array(distances.length).fill(TIMBER);
  return { width: WIDTH, height: HEIGHT, colors, distances, dyes };
}

const FROM: Glimpsed = {
  eye: EYE,
  upright: UPRIGHT,
  form: FORM,
  part: { left: 0, right: 1, top: 0, bottom: 1 },
};
const roundOf = ({ far }: Wall, isHouse: boolean): Surroundings => ({
  ground: () => 0,
  standing: [
    { x: 0, z: -far, radius: 6, isHouse },
    { x: 60, z: -far, radius: 6, isHouse: !isHouse },
  ],
});
const seenOf = (wall: Wall, isHouse: boolean): Seen =>
  seenIn(glimpseOf(wall), FROM, roundOf(wall, isHouse));

/** The kinds from the bottom of the picture to its top, a quarter in from a side. */
function kindsUp(
  wall: Wall,
  { side = "left", isHouse = true } = {},
): SpotKind[] {
  const { kinds } = seenOf(wall, isHouse);
  const column = side === "left" ? WIDTH / 4 : (WIDTH * 3) / 4;
  const all = Array.from(
    { length: HEIGHT },
    (_, k) => KINDS[kinds[(HEIGHT - 1 - k) * WIDTH + column] as number],
  );
  return all.filter((kind, k) => kind !== all[k - 1]) as SpotKind[];
}

describe("what the painter is told of a place", () => {
  it("is the ground, what stands on it, and the air over it", () => {
    const wall = { far: 20, high: 5 };
    expect(kindsUp(wall)).toEqual(["ground", "house", "air"]);
    expect(kindsUp(wall, { isHouse: false }).at(-2)).toBe("tree");
  });

  it("is a way where the ground is trodden", () => {
    expect(kindsUp({ far: 20, high: 5 }, { side: "right" })[0]).toBe("way");
  });

  it("is a bed where only something low stands before the trees", () => {
    const low = kindsUp({ far: 9, high: 1.1 }, { isHouse: false });
    expect(low).toContain("beds");
    expect(low).not.toContain("tree");
  });

  it("is made of what its dye says, but for the air", () => {
    const { kinds, materials } = seenOf({ far: 20, high: 5 }, true);
    const isAir = [...kinds].map((kind) => KINDS[kind] === "air");
    expect([...(materials ?? [])].map((own) => own === TIMBER)).toEqual(
      isAir.map((is) => !is),
    );
  });

  it("is the same a few rows at a time, with a pause between them", async () => {
    const wall = { far: 20, high: 5 };
    let pauses = 0;
    const slowly = await seenSlowly(glimpseOf(wall), FROM, {
      surroundings: roundOf(wall, true),
      pause: async () => void pauses++,
    });
    expect(slowly).toEqual(seenOf(wall, true));
    expect(pauses).toBeGreaterThan(5);
  });

  it("is only a shape where something is far off", () => {
    expect(kindsUp({ far: 200, high: 40 })).toEqual(["ground", "afar", "air"]);
  });
});
