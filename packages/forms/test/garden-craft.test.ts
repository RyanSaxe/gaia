import {
  type Age,
  type Form,
  MARK,
  PER_MARK,
  Paint,
  Parts,
  R,
  Site,
  type Yard,
  bambooGrove,
  beds,
  brickOven,
  garden,
  haystack,
  hedge,
  hollowLog,
  marketStall,
  mushroomRing,
  noticeboard,
  pergola,
  shrub,
  sunflowerScarecrow,
  wilds,
  workshop,
} from "@gaia/forms";
import { drawsFrom, streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import { SLOW } from "./plants.ts";

const AGES: readonly Age[] = [0, 1, 2, 3, 4];

const HILL: beds.Ground = {
  height: (x, z) => 2 + 0.22 * x - 0.14 * z,
  normal: () => [0, 1, 0],
  tone: () => -0.08,
  onPath: () => 0,
};

function firstPaint(form: Form): Paint {
  const paint = form.paints[0];
  if (paint === undefined) throw new Error("Expected at least one paint");
  return paint;
}

function yardAt(age: Age): Yard {
  const parts = new Parts();
  return {
    parts,
    firm: new Site(new Paint(parts)),
    loose: new Site(new Paint(parts)),
    draw: drawsFrom(19),
    height: (x, z) => HILL.height(x, z),
    age,
    seed: 19,
    detail: 0,
  };
}

function readMarks(numbers: readonly number[]): readonly {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dirY: number;
  readonly flex: number;
  readonly mark: number;
  readonly row: number;
}[] {
  const out = [];
  for (let i = 0; i < numbers.length; i += PER_MARK) {
    out.push({
      x: numbers[i] as number,
      y: numbers[i + 1] as number,
      z: numbers[i + 2] as number,
      dirY: numbers[i + 9] as number,
      flex: numbers[i + 11] as number,
      mark: numbers[i + 12] as number,
      row: numbers[i + 13] as number,
    });
  }
  return out;
}

describe("garden craft, flora flex, wells & hollow props", () => {
  it("builds garden hedges purely from overlapping twigs and leaves with zero solid inner wash body", () => {
    for (const age of AGES) {
      const yard = yardAt(age);
      hedge(yard, {
        points: [
          [0, 0],
          [5, 0],
          [7, 3],
        ],
        front: true,
        seed: 41 + age,
        share: 2400,
      });
      expect(yard.firm.paint.washes).toHaveLength(0);
      expect(yard.firm.paint.wood.positions.length).toBeGreaterThan(0);
      expect(yard.firm.paint.placed.length).toBeGreaterThan(0);
    }
  });

  it("keeps wellHipped water clearly visible above the stone floor without solid cylinder occlusion", () => {
    const hipped = garden(
      { thing: "well", style: "hipped", age: 0, rand: streamOf("well-open") },
      new Parts(),
    );
    const { positions, rows } = firstPaint(hipped).wood;
    let waterVerts = 0;
    let blockingStoneVerts = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = Math.hypot(
        positions[i * 3] as number,
        positions[i * 3 + 2] as number,
      );
      const y = positions[i * 3 + 1] as number;
      if (rows[i] === R.water && r <= 0.5 && y >= 0.54 && y <= 0.59) {
        waterVerts++;
      }
      if (rows[i] === R.stone && r < 0.46 && y > 0.52) {
        blockingStoneVerts++;
      }
    }
    expect(waterVerts).toBeGreaterThan(10);
    expect(blockingStoneVerts).toBe(0);
  });

  it("connects classic well posts to roof planks with rafters, king posts, and ridge beam even at age 3", () => {
    const classic3 = garden(
      { thing: "well", style: "classic", age: 3, rand: streamOf("well-truss") },
      new Parts(),
    );
    const { positions, rows } = firstPaint(classic3).wood;
    let trussVertsInBridge = 0;
    for (let i = 0; i < rows.length; i++) {
      const y = positions[i * 3 + 1] as number;
      const z = positions[i * 3 + 2] as number;
      if (rows[i] === R.timber && y > 1.74 && y < 2.09 && Math.abs(z) < 0.12) {
        trussVertsInBridge++;
      }
    }
    expect(trussVertsInBridge).toBeGreaterThan(20);
  });

  it("renders pitcher pump stream as animated falling bloom marks rather than a solid foam stick", () => {
    const pump = garden(
      { thing: "well", style: "pump", age: 0, rand: streamOf("pump-stream") },
      new Parts(),
    );
    const paint = firstPaint(pump);
    expect(paint.wood.rows.filter((r) => r === R.foam)).toEqual([]);
    expect(paint.built.rows.filter((r) => r === R.foam)).toEqual([]);
    const bloomMarks = readMarks(paint.bags.bloom.numbers);
    const fallingStream = bloomMarks.filter(
      (m) => (m.row === R.foam || m.row === R.water) && m.dirY < -0.5,
    );
    const splashMarks = bloomMarks.filter(
      (m) => (m.row === R.foam || m.row === R.water) && m.dirY > 0.3,
    );
    expect(fallingStream.length).toBeGreaterThanOrEqual(10);
    expect(splashMarks.length).toBeGreaterThanOrEqual(6);
  });

  it(
    "keeps aging topiary, lilac, and juniper connected across ages 0..4 without throws",
    () => {
      for (const species of ["topiary", "lilac", "juniper"] as const) {
        for (const age of AGES) {
          const form = shrub(
            {
              form: species,
              bloom: "cool",
              weight: 3,
              age,
              rand: streamOf(`age-${species}-${age}`),
            },
            new Parts(),
          );
          expect(form.height).toBeGreaterThan(0);
          expect(form.radius).toBeGreaterThan(0);
          for (const v of firstPaint(form).wood.positions) {
            expect(Number.isFinite(v)).toBe(true);
          }
        }
      }
      // Lilac builds stems after aging, so ruined age-4 shrubs have fewer woody stem vertices than thriving age-0 ones.
      const lilacFresh = shrub(
        {
          form: "lilac",
          bloom: "cool",
          weight: 3,
          age: 0,
          rand: streamOf("lilac-stems"),
        },
        new Parts(),
      );
      const lilacRuined = shrub(
        {
          form: "lilac",
          bloom: "cool",
          weight: 3,
          age: 4,
          rand: streamOf("lilac-stems"),
        },
        new Parts(),
      );
      expect(firstPaint(lilacRuined).wood.positions.length).toBeLessThan(
        firstPaint(lilacFresh).wood.positions.length,
      );
    },
    SLOW,
  );

  it("adds wind flex to daylilies, hostas, meadow stems, vegetables, and wild nettles", () => {
    const daylilyPlot = new beds.Plot(new Paint(new Parts()));
    beds.daylily(daylilyPlot, drawsFrom(7), HILL, { x: 1, z: 1, size: 1 });
    const daylilyPaint = daylilyPlot.done();
    expect(daylilyPaint.washes.length).toBeGreaterThanOrEqual(2);
    for (const wash of daylilyPaint.washes) {
      const flex = Array.from(wash.mesh.flex ?? []);
      expect(flex.length).toBeGreaterThan(0);
      expect(Math.max(...flex)).toBeGreaterThanOrEqual(0.02);
      expect(Math.max(...flex)).toBeLessThanOrEqual(0.08);
    }

    const meadowPlot = new beds.Plot(new Paint(new Parts()));
    beds.meadow(meadowPlot, drawsFrom(11), HILL, {
      x: 1,
      z: 1,
      w: 0.5,
      h: 0.6,
      row: R.daisy,
    });
    const meadowStems = readMarks(meadowPlot.done().bags.leaves.numbers).filter(
      (m) => m.mark === MARK.flat,
    );
    expect(meadowStems.length).toBeGreaterThan(0);
    for (const stem of meadowStems) expect(stem.flex).toBeGreaterThan(0);

    const veg = garden(
      { thing: "vegetables", age: 0, rand: streamOf("veg-flex") },
      new Parts(),
    );
    const vegLeaves = readMarks(firstPaint(veg).bags.leaves.numbers);
    expect(vegLeaves.some((m) => m.flex > 0)).toBe(true);

    const yard = yardAt(2);
    wilds(yard, 0, 0, 1, "nettles");
    const nettleStems = readMarks(yard.loose.paint.bags.leaves.numbers).filter(
      (m) => m.mark === MARK.flat,
    );
    expect(nettleStems.length).toBeGreaterThan(0);
    for (const stem of nettleStems) expect(stem.flex).toBeGreaterThan(0);
  });

  it("adds height-graded wind flex to bamboo culms, sunflower stalks, and pinned noticeboard papers", () => {
    const bamboo = bambooGrove(
      { weight: 2, age: 0, rand: streamOf("bamboo-flex") },
      new Parts(),
    );
    const bambooFlex = firstPaint(bamboo).wood.flex ?? [];
    expect(bambooFlex.length).toBeGreaterThan(0);
    expect(Math.min(...bambooFlex)).toBe(0);
    expect(Math.max(...bambooFlex)).toBeGreaterThanOrEqual(0.1);

    let maxSunflowerFlex = 0;
    for (let s = 0; s < 6; s++) {
      const form = sunflowerScarecrow(
        { weight: 2, age: 0, rand: streamOf(`sf-flex-${s}`) },
        new Parts(),
      );
      const flex = firstPaint(form).wood.flex ?? [];
      if (flex.length > 0) {
        maxSunflowerFlex = Math.max(maxSunflowerFlex, ...flex);
      }
    }
    expect(maxSunflowerFlex).toBeGreaterThanOrEqual(0.1);

    const board = noticeboard(
      { weight: 2, age: 0, rand: streamOf("board-flex") },
      new Parts(),
    );
    const paperFlex = firstPaint(board).built.flex ?? [];
    expect(paperFlex.length).toBeGreaterThan(0);
    expect(Math.min(...paperFlex)).toBe(0);
    expect(Math.max(...paperFlex)).toBeGreaterThanOrEqual(0.06);
    expect(Math.max(...paperFlex)).toBeLessThanOrEqual(0.11);
  });

  it(
    "gives brickOven a flue chimney mouth, hollowLog a recessed dark cavity, and workshop R.lamp forge sparks",
    () => {
      const litOven = brickOven(
        { weight: 2, age: 0, rand: streamOf("oven-flue") },
        new Parts(),
      );
      const coldOven = brickOven(
        { weight: 2, age: 4, rand: streamOf("oven-flue") },
        new Parts(),
      );
      expect(litOven.chimneys?.length).toBe(1);
      expect(litOven.chimneys?.[0]?.[1]).toBeGreaterThan(1.5);
      expect(coldOven.chimneys ?? []).toEqual([]);

      const log = hollowLog(
        { weight: 2, age: 1, rand: streamOf("log-recess") },
        new Parts(),
      );
      const logWood = firstPaint(log).wood;
      const darkXs: number[] = [];
      for (let i = 0; i < logWood.rows.length; i++) {
        if (logWood.rows[i] === R.dark) {
          darkXs.push(Math.abs(logWood.positions[i * 3] as number));
        }
      }
      expect(darkXs.length).toBeGreaterThan(20);
      // Deep recessed bore vertices lie well inside the log length (2.35 m -> half 1.175 m).
      expect(Math.min(...darkXs)).toBeLessThan(0.95);

      const smithy = workshop(
        { weight: 2, age: 0, rand: streamOf("workshop-sparks") },
        new Parts(),
      );
      const puffMarks = readMarks(firstPaint(smithy).bags.bloom.numbers).filter(
        (m) => m.mark === MARK.puff,
      );
      expect(puffMarks.length).toBeGreaterThanOrEqual(14);
      for (const spark of puffMarks) expect(spark.row).toBe(R.lamp);
    },
    SLOW,
  );

  it(
    "builds all updated yard, civic, and garden fixtures cleanly across ages 0..4",
    () => {
      for (const age of AGES) {
        const parts = new Parts();
        expect(
          pergola({ weight: 2, age, rand: streamOf(`pg-${age}`) }, parts)
            .height,
        ).toBeGreaterThan(1.5);
        expect(
          haystack({ weight: 2, age, rand: streamOf(`hs-${age}`) }, parts)
            .height,
        ).toBeGreaterThan(1);
        expect(
          mushroomRing({ weight: 2, age, rand: streamOf(`mr-${age}`) }, parts)
            .radius,
        ).toBeGreaterThan(0.5);
        expect(
          marketStall({ weight: 2, age, rand: streamOf(`ms-${age}`) }, parts)
            .height,
        ).toBeGreaterThan(1.5);
        expect(
          garden(
            {
              thing: "hives",
              style: "roofed",
              age,
              rand: streamOf(`hr-${age}`),
            },
            parts,
          ).height,
        ).toBeGreaterThan(1);
        expect(
          garden(
            {
              thing: "woodpile",
              style: "roofed",
              age,
              rand: streamOf(`wr-${age}`),
            },
            parts,
          ).height,
        ).toBeGreaterThan(1);
        expect(
          garden(
            {
              thing: "barrow",
              style: "harvest",
              age,
              rand: streamOf(`bh-${age}`),
            },
            parts,
          ).height,
        ).toBeGreaterThan(0.4);
        expect(
          garden(
            {
              thing: "barrow",
              style: "planter",
              age,
              rand: streamOf(`bp-${age}`),
            },
            parts,
          ).height,
        ).toBeGreaterThan(0.4);
        expect(
          garden(
            {
              thing: "hives",
              style: "classic",
              age,
              rand: streamOf(`hc-${age}`),
            },
            parts,
          ).height,
        ).toBeGreaterThan(0.5);
      }
    },
    SLOW,
  );
});
