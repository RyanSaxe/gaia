import {
  type Frame,
  type Group,
  type LightValues,
  Marks,
  PER_STAND,
  STILL,
  type Seen,
  type Slice,
  type ThingMarks,
  cameraOf,
  frameOf,
  sliceOf,
} from "@gaia/draw";
import { type Marks as Bag, Paint, Parts } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import {
  type ClumpSet,
  type Library,
  type Look,
  type PackedPart,
  type Root,
  clumpsOf,
  packLibrary,
  packSet,
  packUses,
  packed,
  rootsOf,
} from "@gaia/pieces";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BlankCanvas, PaperChip } from "./chip.ts";

/** A walk of 150 pictures, with all marks held anew seven times, takes long on a busy computer. */
const SLOW = 60_000;

const LIGHT = {} as LightValues;
const STILL_VIEW = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

beforeAll(() => {
  vi.stubGlobal("OffscreenCanvas", BlankCanvas);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

/** Adds leaves strewn through a ball two meters wide. */
function strew(bag: Bag, count: number): void {
  for (let i = 0; i < count; i++) {
    const out = Math.sqrt((i + 0.5) / count);
    const p: Vec3 = [
      Math.cos(i * 2.4) * out,
      1 + Math.sin(i * 1.7),
      Math.sin(i * 2.4) * out,
    ];
    bag.add({ p, n: [0, 1, 0], w: 0.05 + (i % 5) / 50, mark: 2, row: 3 });
  }
}

/** What grows somewhere: leaves of its own, sprays of sixty that many places share, and soft washes. */
interface Growing {
  readonly leaves?: number;
  readonly sprays?: number;
  readonly washes?: number;
}

interface Grown {
  readonly library: Library;
  readonly look: Look;
}

function grown({ leaves = 0, sprays = 0, washes = 0 }: Growing): Grown {
  const parts = new Parts();
  const paint = new Paint(parts);
  strew(paint.bags.leaves, leaves);
  strew(paint.bags.stains, washes);
  for (let i = 0; i < sprays; i++) {
    const p: Vec3 = [i % 7, 1 + (i % 5), (i * 3) % 7];
    const spray = (marks: Bag): void => strew(marks, 60);
    paint.part("spray", 0, spray, { bag: "leaves", p, turn: i, size: 0.5 });
  }
  const library = packLibrary(parts.all);
  const look = packed([paint], {
    body: "thing",
    seed: 1,
    factsFor: ({ id }) => {
      const { shrink, ...part } = library.parts.get(id) as PackedPart;
      const [radius, blade] = [part.radius * shrink, part.blade * shrink];
      return { ...part, radius, blade, shrink };
    },
  });
  return { library, look: { ...look, shapes: [], pools: [] } };
}

const rock = (look: Look): ThingMarks => ({
  kind: "rock",
  radius: 7,
  height: 5,
  look,
});

async function marksOn({ gl }: PaperChip): Promise<Marks> {
  const marks = new Marks(gl, () => false);
  await marks.paintBrushes();
  return marks;
}

/** Marks on a chip that hold what has grown as the build `it`. */
async function holding(
  chip: PaperChip,
  { library, look }: Grown,
): Promise<Marks> {
  const marks = await marksOn(chip);
  marks.holdParts(library.marks, library.heads);
  marks.holdThing("it", rock(look));
  return marks;
}

const NOTHING = {
  near: [],
  far: [],
  limbs: [],
  pieces: [],
  cells: [],
  buffer: {} as WebGLBuffer,
};

/** What an eye at a place sees, looking toward -z. */
function frameFrom(
  at: Vec3,
  seen: Partial<Seen>,
  shaded = 100,
  [yaw, pitch]: readonly [number, number] = [0, 0],
): Frame {
  const lens = { upright: 0.9, near: 0.08, far: 20_000 };
  const film = { width: 2560, height: 1440, fine: 2 };
  const camera = cameraOf({ at, yaw, pitch }, { ...lens, ...film }, true);
  const all = { ...NOTHING, stands: STILL, ...seen };
  return frameOf(camera, { time: 0, shaded, seen: all }, LIGHT);
}

/** What the sun sees from straight above. */
function sliceFrom(seen: Partial<Seen>): Slice {
  const all = { ...NOTHING, stands: STILL, ...seen };
  const view = { from: [0, 500, 0], pixels: 9, seen: all, time: 0 } as const;
  return sliceOf(new Float32Array(STILL_VIEW), view, LIGHT);
}

/** The build `it` at places along a line into the distance. */
function rowOf(count: number, apart: number): Pick<Seen, "near" | "stands"> {
  const stands = new Float32Array(count * PER_STAND);
  const things = Array.from({ length: count }, (_, i) => i);
  for (const i of things) {
    stands.set(STILL, i * PER_STAND);
    stands[i * PER_STAND + 2] = -i * apart;
  }
  const group: Group = {
    build: "it",
    kind: "rock",
    first: 0,
    count,
    things,
    shared: things.map(() => 0),
    nearest: 1,
    farthest: count * apart,
    largest: 1,
  };
  return { stands, near: [group] };
}

const marksDrawn = ({ drawn }: PaperChip): number =>
  drawn.reduce((sum, { corners, things }) => sum + corners * things, 0);

/** How many corners are drawn of one thing at a distance. */
async function drawnAt(away: number, growing: Growing): Promise<number> {
  const chip = new PaperChip();
  const marks = await holding(chip, grown(growing));
  const near = rowOf(1, 0).near.map((own) => ({
    ...own,
    nearest: away,
    farthest: away,
  }));
  marks.draw(frameFrom([0, 1, away], { near }));
  return marksDrawn(chip);
}

/** How many corners the shadows of three things take. */
async function thrown(growing: Growing): Promise<number> {
  const chip = new PaperChip();
  const marks = await holding(chip, grown(growing));
  marks.cast(sliceFrom(rowOf(3, 10)));
  return marksDrawn(chip);
}

/** The washes of a look so many meters further. */
function moved({ bags }: Look, meters: number): Look["bags"] {
  const { stains } = bags;
  if (!stains?.near) return {};
  const [x, y, z] = stains.near.low;
  const near = { ...stains.near, low: [x + meters, y, z] as const };
  return { stains: { ...stains, near } };
}

describe("marks", () => {
  it("draw a build at all its stands, and leave out one they don't hold", async () => {
    const chip = new PaperChip();
    const marks = await holding(chip, grown({ leaves: 40 }));
    const { stands, near } = rowOf(3, 10);
    const nobody = near.map((group) => ({ ...group, build: "nobody" }));
    marks.draw(frameFrom([0, 1, 8], { stands, near: [...near, ...nobody] }));
    expect(chip.drawn.map(({ things }) => things)).toEqual([3]);
  });

  it.each([
    ["of its own", { leaves: 4000 }, [10, 28, 120]],
    ["of shared parts", { sprays: 200 }, [10, 60, 400]],
  ] as const)(
    "show fewer leaves %s the farther away a thing is",
    async (_, growing, from) => {
      const [near = 0, middle = 0, far = 0] = await Promise.all(
        from.map((away) => drawnAt(away, growing)),
      );
      expect(middle).toBeLessThan(near);
      expect(far).toBeLessThan(middle);
      expect(far).toBeGreaterThan(0);
    },
    SLOW,
  );

  it(
    "are the same after a walk as if they had been chosen where it ends",
    async () => {
      const own = grown({ leaves: 300, sprays: 200, washes: 100 });
      const row = rowOf(12, 15);
      const walked = new PaperChip();
      const marks = await holding(walked, own);
      for (let step = 0; step <= 150; step++) {
        const at: Vec3 = [step * 0.05, 1.7, 2 + step * 0.8];
        const near = row.near.map((group) => ({
          ...group,
          nearest: Math.hypot(...at),
          farthest: Math.hypot(at[0], at[1], at[2] + 11 * 15),
          // A larger one comes into view on the way.
          largest: step < 60 ? 1 : 1.4,
        }));
        // The sun has just moved where the marks are looked at.
        const isAsked = step % 25 === 0;
        const frame = frameFrom(at, { ...row, near }, isAsked ? 1 : 100);
        walked.written.length = 0;
        walked.drawn.length = 0;
        marks.draw(frame);
        marks.blend(frame);
        if (!isAsked) continue;
        const fresh = new PaperChip();
        const anew = await holding(fresh, own);
        anew.draw(frame);
        anew.blend(frame);
        expect(walked.written).toEqual(fresh.written);
        expect(walked.drawn).toEqual(fresh.drawn);
      }
    },
    SLOW,
  );

  it("are left out past every edge of the picture", async () => {
    const chip = new PaperChip();
    const marks = await holding(chip, grown({ sprays: 600 }));
    const drawnTo = (yaw: number, pitch: number): number => {
      chip.drawn.length = 0;
      marks.draw(frameFrom([3, 3, 14], rowOf(1, 0), 100, [yaw, pitch]));
      return marksDrawn(chip);
    };
    const whole = drawnTo(0, 0);
    const edges = [
      [0.9, 0],
      [-0.9, 0],
      [0, 0.7],
      [0, -0.7],
    ] as const;
    for (const [yaw, pitch] of edges) {
      expect(drawnTo(yaw, pitch)).toBeGreaterThan(0);
      expect(drawnTo(yaw, pitch)).toBeLessThan(whole);
    }
  });

  it(
    "throw shadows of all that is solid, and none of washes",
    async () => {
      expect(await thrown({ leaves: 40 })).toBeGreaterThan(0);
      expect(await thrown({ sprays: 20 })).toBeGreaterThan(0);
      expect(await thrown({ washes: 40 })).toBe(0);
    },
    SLOW,
  );

  it("throw the same shadow whether or not the finest marks have come", async () => {
    const chip = new PaperChip();
    const own = grown({ leaves: 300, sprays: 20 });
    const marks = await holding(chip, own);
    const shadow = (): readonly Float32Array[] => {
      chip.written.length = 0;
      marks.cast(sliceFrom(rowOf(3, 10)));
      return [...chip.written];
    };
    const before = shadow();
    marks.holdNear("it", grown({ leaves: 4000 }).look.bags);
    expect(before.length).toBeGreaterThan(0);
    expect(shadow()).toEqual(before);
  });

  it("lay washes over all else, and only then", async () => {
    const chip = new PaperChip();
    const marks = await holding(chip, grown({ washes: 50 }));
    const frame = frameFrom([0, 1, 8], rowOf(1, 0));
    marks.draw(frame);
    expect(chip.drawn).toHaveLength(0);
    marks.blend(frame);
    expect(chip.drawn).toHaveLength(1);
  });

  it("leave out things and what grows on pieces in a bare picture", async () => {
    const chip = new PaperChip();
    const marks = await holding(chip, grown({ leaves: 40, sprays: 20 }));
    const drawnOf = (seen: Partial<Seen>, isBare: boolean): number => {
      chip.drawn.length = 0;
      marks.draw({ ...frameFrom([0, 1, 8], seen), isBare });
      return marksDrawn(chip);
    };
    const pieceOf = (growing: Growing): Seen["pieces"] => {
      const name = "cover 0,0";
      marks.holdPiece(name, { look: grown(growing).look });
      const lies = { middle: 5, edge: 1, isShared: false };
      return [{ name, kind: "cover", ...lies }];
    };
    const things = rowOf(1, 0);
    expect(drawnOf(things, false)).toBeGreaterThan(0);
    expect(drawnOf(things, true)).toBe(0);
    const own = { pieces: pieceOf({ leaves: 40 }) };
    expect(drawnOf(own, true)).toBe(drawnOf(own, false));
    const growing = { pieces: pieceOf({ sprays: 20 }) };
    expect(drawnOf(growing, false)).toBeGreaterThan(0);
    expect(drawnOf(growing, true)).toBe(0);
  });

  it("lay the washes of pieces on each other in the same order from everywhere", async () => {
    const chip = new PaperChip();
    const { library, look } = grown({ washes: 50 });
    const marks = await holding(chip, { library, look });
    const pieces = [1, 2, 3].map((i) => {
      const name = `cover ${i},0`;
      const bags = moved(look, i);
      marks.holdPiece(name, { look: { ...look, bags } });
      return {
        name,
        kind: "cover",
        middle: 5,
        edge: 1,
        isShared: false,
      } as const;
    });
    const orderOf = (seen: Seen["pieces"]): readonly Float32Array[] => {
      chip.written.length = 0;
      const frame = frameFrom([0, 1, 8], { pieces: seen });
      marks.draw(frame);
      marks.blend(frame);
      return [...chip.written];
    };
    expect(orderOf(pieces.toReversed())).toEqual(orderOf(pieces));
  });

  it("take no more room on the chip however often something comes and goes", async () => {
    const chip = new PaperChip();
    const own = grown({ leaves: 4000, sprays: 200 });
    const marks = await holding(chip, own);
    const { size } = chip.held;
    for (let i = 0; i < 1500; i++) {
      marks.release("it");
      marks.holdThing("it", rock(own.look));
    }
    expect(chip.held.size).toBe(size);
  });

  it("animates water, foam, and lamp marks in lit and soft passes while keeping shadow casts calm", async () => {
    const chip = new PaperChip();
    const marks = await holding(
      chip,
      grown({ leaves: 40, sprays: 20, washes: 40 }),
    );
    const frame = frameFrom([0, 1, 8], rowOf(1, 0));
    marks.draw(frame);
    marks.blend(frame);
    const litPrograms = chip.drawn.map(({ program }) => program);
    expect(litPrograms.length).toBeGreaterThanOrEqual(3);
    for (const program of litPrograms) {
      expect(program).toContain("liveTone");
      expect(program).toContain("uTime");
    }
    const softProgram = litPrograms.at(-1) ?? "";
    expect(softProgram).toContain("dusk");
    expect(softProgram).toContain("beam().g");
    chip.drawn.length = 0;
    marks.cast(sliceFrom(rowOf(1, 0)));
    expect(chip.drawn.length).toBeGreaterThan(0);
    for (const { program } of chip.drawn) {
      expect(program).not.toContain("liveTone");
    }
  });
});

/** Four hundred marks of a tree cut into clumps, and what a cell has to know of them. */
function crown(): { readonly set: ClumpSet; readonly roots: readonly Root[] } {
  const paint = new Paint(new Parts());
  strew(paint.bags.canopy, 400);
  const marks = Float32Array.from(paint.bags.canopy.numbers);
  const clumps = clumpsOf([{ bag: "canopy", marks }], 0.1, "crown");
  return { set: packSet(clumps), roots: rootsOf(clumps) };
}

const NOWHERE = {
  bags: {},
  patch: {
    first: 0,
    second: 0,
    shares: [0, 0, 0, 0],
    low: [0, 0],
    high: [64, 64],
  },
  low: [0, 0, 0],
  high: [64, 9, 64],
} as const;

describe("clumps", () => {
  const { set, roots } = crown();
  const uses = packUses([{ roots }]);
  const clumps = uses && { ...uses, builds: ["tree"] };

  it("lie on the chip once for all cells that use them", async () => {
    const marks = await marksOn(new PaperChip());
    const whole = marks.holdClumps("tree", "coarse", set);
    for (const i of [0, 1]) {
      const cell = { ...NOWHERE, ...(clumps && { clumps }) };
      const heads = set.heads.byteLength;
      const row = 256 * 24;
      expect(marks.holdCell({ i, j: 0 }, cell)).toBe(heads + row);
    }
    expect(whole).toBe(set.marks.byteLength);
  });

  it("have to be there before a cell that uses them, which stays as it was if they aren't", async () => {
    const chip = new PaperChip();
    const marks = await marksOn(chip);
    marks.holdClumps("tree", "coarse", set);
    const cell = { ...NOWHERE, ...(clumps && { clumps }) };
    marks.holdCell({ i: 0, j: 0 }, cell);
    const lost = clumps && { ...clumps, builds: ["nobody"] };
    const other = { ...NOWHERE, ...(lost && { clumps: lost }) };
    expect(() => marks.holdCell({ i: 0, j: 0 }, other)).toThrow(
      /coarse nobody/,
    );
    const seen = { i: 0, j: 0, edge: 150, isEarly: false };
    marks.draw(frameFrom([1, 1, 150], { cells: [seen] }));
    expect(marksDrawn(chip)).toBeGreaterThan(0);
  });

  it(
    "are the same after their cell is whole as if they had been chosen then",
    async () => {
      const stands = [4, 34, 60].map((x) => ({
        at: [x, 0, x] as const,
        yaw: 0,
        scale: 1,
        lean: [0, 0] as const,
      }));
      const following = packUses([{ roots, stands, follows: true }]);
      const holdingCell = async (chip: PaperChip): Promise<Marks> => {
        const marks = await marksOn(chip);
        marks.holdClumps("tree", "coarse", set);
        const own = following && { ...following, builds: ["tree"] };
        marks.holdCell(
          { i: 0, j: 0 },
          { ...NOWHERE, ...(own && { clumps: own }) },
        );
        return marks;
      };
      const walked = new PaperChip();
      const marks = await holdingCell(walked);
      for (let edge = 105; edge < 115; edge += 0.5) {
        const cell = { i: 0, j: 0, edge, isEarly: edge < 110 };
        const frame = frameFrom([0, 1, 64 + edge], { cells: [cell] });
        walked.written.length = 0;
        marks.draw(frame);
        const fresh = new PaperChip();
        (await holdingCell(fresh)).draw(frame);
        expect(walked.written).toEqual(fresh.written);
      }
    },
    SLOW,
  );

  it("leave a picture without what is near as it was once somebody has been there", async () => {
    const chip = new PaperChip();
    const { library, look } = grown({ leaves: 300, sprays: 20 });
    const marks = await holding(chip, { library, look });
    marks.holdClumps("tree", "coarse", set);
    marks.holdCell({ i: 0, j: 0 }, { ...NOWHERE, ...(clumps && { clumps }) });
    const cell = { i: 0, j: 0, edge: 150, isEarly: false };
    const pictureOf = (hasNear: boolean): readonly Float32Array[] => {
      const frame = frameFrom([1, 1, 150], { ...rowOf(1, 0), cells: [cell] });
      chip.written.length = 0;
      marks.draw({ ...frame, hasNear });
      marks.blend({ ...frame, hasNear });
      return [...chip.written];
    };
    const before = pictureOf(false);
    expect(pictureOf(true)).toEqual(before);
    marks.holdNear("it", grown({ leaves: 4000, washes: 100 }).look.bags);
    marks.holdClumps("tree", "fine", set);
    if (clumps) marks.holdFine({ i: 0, j: 0 }, clumps, NOWHERE);
    if (uses) marks.holdClumps("it", "own", { ...set, uses });
    expect(pictureOf(true)).not.toEqual(before);
    expect(pictureOf(false)).toEqual(before);
  });

  it("stay as long as a cell uses them", async () => {
    const marks = await marksOn(new PaperChip());
    marks.holdClumps("tree", "coarse", set);
    marks.holdCell({ i: 0, j: 0 }, { ...NOWHERE, ...(clumps && { clumps }) });
    expect(() => marks.release("coarse tree")).toThrow(/coarse tree/);
    marks.release("cell 0,0");
    expect(() => marks.release("coarse tree")).not.toThrow();
  });

  it(
    "fit a wider picture on a larger chip and never ask for one past the chip's limit",
    async () => {
      const large = new PaperChip(16_384);
      const big = await marksOn(large);
      expect(big.clumpRoom).toBe(134_217_728);
      big.makeRoom(200_000_000);
      expect(
        large.allocated.every(([w, h]) => w <= 16_384 && h <= 16_384),
      ).toBe(true);
      const small = new PaperChip(4_096);
      const tight = await marksOn(small);
      expect(tight.clumpRoom).toBe(4_096 * 4_096);
      tight.makeRoom(50_000_000);
      expect(small.allocated.every(([w, h]) => w <= 4_096 && h <= 4_096)).toBe(
        true,
      );
      const before = tight.clumpRoom;
      tight.holdClumps("tree", "coarse", set);
      expect(tight.clumpRoom).toBeLessThan(before);
      tight.release("coarse tree");
      expect(tight.clumpRoom).toBe(before);
    },
    SLOW,
  );
});
