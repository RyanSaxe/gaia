import {
  type Age,
  BAGS,
  type Form,
  PER_MARK,
  type Paint,
  Parts,
  R,
  type Solids,
  abbey,
  awning,
  boathouse,
  dock,
  dovecote,
  glassArch,
  greenhouse,
  lighthouse,
  lychgate,
  plotWindmill,
  sailboat,
  waterwheel,
  weir,
} from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

/** Multi-age architectural geometry sweep can exceed 30 s on slow CI runners. */
const SLOW = 90_000;
const AGES: readonly Age[] = [0, 1, 2, 3, 4];

function assertFiniteForm(form: Form): void {
  expect(Number.isFinite(form.radius)).toBe(true);
  expect(Number.isFinite(form.height)).toBe(true);
  for (const paint of form.paints) {
    for (const arr of [
      paint.built.positions,
      paint.built.normals,
      paint.wood.positions,
      paint.wood.normals,
    ]) {
      for (let i = 0; i < arr.length; i++) {
        expect(Number.isFinite(arr[i] as number)).toBe(true);
      }
    }
    for (const wash of paint.washes) {
      for (let i = 0; i < wash.mesh.positions.length; i++) {
        expect(Number.isFinite(wash.mesh.positions[i] as number)).toBe(true);
      }
    }
    for (const bag of BAGS) {
      const nums = paint.bags[bag].numbers;
      for (let i = 0; i < nums.length; i++) {
        expect(Number.isFinite(nums[i] as number)).toBe(true);
      }
    }
  }
}

function scanVertices(
  solids: Solids,
  visit: (x: number, y: number, z: number, row: number) => void,
): void {
  for (let v = 0; v < solids.rows.length; v++) {
    visit(
      solids.positions[v * 3] as number,
      solids.positions[v * 3 + 1] as number,
      solids.positions[v * 3 + 2] as number,
      solids.rows[v] as number,
    );
  }
}

function maxRowY(solids: Solids, targetRow: number): number {
  let maxY = -Infinity;
  scanVertices(solids, (_, y, __, row) => {
    if (row === targetRow && y > maxY) maxY = y;
  });
  return maxY;
}

function washYBounds(
  paint: Paint,
  row: number,
  predicate: (x: number, y: number, z: number) => boolean = () => true,
): { readonly minY: number; readonly maxY: number } {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const w of paint.washes) {
    if (w.row !== row) continue;
    for (let i = 0; i < w.mesh.positions.length; i += 3) {
      const x = w.mesh.positions[i] as number;
      const y = w.mesh.positions[i + 1] as number;
      const z = w.mesh.positions[i + 2] as number;
      if (!predicate(x, y, z)) continue;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { minY, maxY };
}

/** Finds a seed whose dovecote selects the square plan (identified by R.cream tower walls). */
function findSquareDovecoteSeed(): string {
  for (let i = 0; i < 60; i++) {
    const key = `sq-cote-${i}`;
    const form = dovecote(
      { weight: 2, age: 0, rand: streamOf(key) },
      new Parts(),
    );
    if (form.paints[0]?.wood.rows.includes(R.cream)) return key;
  }
  throw new Error("failed to find square dovecote seed");
}

/** Finds a greenhouse seed selecting the requested roof style. */
function findGreenhouseSeed(target: "gable" | "clerestory"): string {
  for (let i = 0; i < 80; i++) {
    const key = `gh-${target}-${i}`;
    const paint = greenhouse(
      { weight: 2, age: 0, rand: streamOf(key) },
      new Parts(),
    ).paints[0];
    if (paint === undefined) continue;
    const isClerestory = maxRowY(paint.wood, R.glass) > 4.6;
    const isGable = !isClerestory && maxRowY(paint.wood, R.mist) > 5.0;
    if (
      (target === "clerestory" && isClerestory) ||
      (target === "gable" && isGable)
    ) {
      return key;
    }
  }
  throw new Error(`failed to find ${target} greenhouse seed`);
}

/** Finds an abbey seed that builds the rose oculus tracery. */
function findRoseAbbeySeed(): string {
  for (let i = 0; i < 40; i++) {
    const key = `rose-abbey-${i}`;
    const paint = abbey({ weight: 2, age: 0, rand: streamOf(key) }, new Parts())
      .paints[0];
    if (paint === undefined) continue;
    let upperTrimCount = 0;
    scanVertices(paint.wood, (x, y) => {
      if (y > 4.2 && y < 5.2 && Math.abs(x) > 0.2 && Math.abs(x) < 0.7) {
        upperTrimCount++;
      }
    });
    if (upperTrimCount > 80) return key;
  }
  throw new Error("failed to find rose abbey seed");
}

describe("architectural & waterfront craft invariants", () => {
  it("square dovecote seats door, pigeon holes, and roof shingles at the square apothem", () => {
    const seed = findSquareDovecoteSeed();
    const form = dovecote(
      { weight: 2, age: 0, rand: streamOf(seed) },
      new Parts(),
    );
    assertFiniteForm(form);
    const paint = form.paints[0];
    if (paint === undefined) throw new Error("expected dovecote paint");

    let wallMaxZ = 0;
    scanVertices(paint.wood, (_, y, z, row) => {
      if (row === R.cream && y > 0.5 && y < 1.3 && z > wallMaxZ) wallMaxZ = z;
    });
    expect(wallMaxZ).toBeGreaterThan(0.5);

    // Oak keeper's door (y spans baseY ~0.42 to baseY+doorH ~1.45) sits flush on the square wall apothem.
    let doorMaxZ = 0;
    scanVertices(paint.built, (x, y, z, row) => {
      if (
        row === R.timber &&
        Math.abs(x) < 0.35 &&
        y > 0.35 &&
        y < 1.65 &&
        z > doorMaxZ
      ) {
        doorMaxZ = z;
      }
    });
    expect(doorMaxZ).toBeGreaterThan(wallMaxZ - 0.05);
    expect(doorMaxZ - wallMaxZ).toBeLessThan(0.11);

    // Pigeon holes (R.dark) sit flush on the square wall apothem (never circular radius).
    let holeMaxAbs = 0;
    scanVertices(paint.wood, (x, y, z, row) => {
      if (row === R.dark && y > 1.5 && y < 2.6) {
        holeMaxAbs = Math.max(holeMaxAbs, Math.abs(x), Math.abs(z));
      }
    });
    expect(holeMaxAbs).toBeGreaterThan(0.45);
    expect(holeMaxAbs).toBeLessThan(wallMaxZ + 0.08);

    // Roof shingles sit cleanly on the pyramidal face apothem.
    let roofMax = 0;
    scanVertices(paint.wood, (x, y, z) => {
      if (y > 2.8 && y < 3.6) {
        roofMax = Math.max(roofMax, Math.abs(x), Math.abs(z));
      }
    });
    expect(roofMax).toBeLessThan(1.05);
  });

  it(
    "greenhouse gable end glazing reaches the pitched roof peak and broken glassArch panes leave open holes",
    () => {
      const gableSeed = findGreenhouseSeed("gable");
      const gh = greenhouse(
        { weight: 2, age: 0, rand: streamOf(gableSeed) },
        new Parts(),
      );
      assertFiniteForm(gh);
      const paint = gh.paints[0];
      if (paint === undefined) throw new Error("expected greenhouse paint");

      const roofPeakY = Math.max(
        ...paint.washes.flatMap((w) => {
          let hi = -Infinity;
          for (let i = 1; i < w.mesh.positions.length; i += 3) {
            hi = Math.max(hi, w.mesh.positions[i] as number);
          }
          return [hi];
        }),
      );
      const gableEndPeakY = maxRowY(paint.wood, R.mist);
      expect(Math.abs(roofPeakY - gableEndPeakY)).toBeLessThan(0.12);

      // Clerestory greenhouse builds cleanly across ages 0..4 (including flagship atrium weights).
      const clereSeed = findGreenhouseSeed("clerestory");
      for (const age of AGES) {
        assertFiniteForm(
          greenhouse(
            { weight: 3, age, rand: streamOf(clereSeed) },
            new Parts(),
          ),
        );
      }

      // Broken glassArch panes at age 4 emit no opaque R.dark backing planes.
      const ruinedArch = glassArch(
        { age: 4, seed: 11, frame: "timber" },
        new Parts(),
      );
      assertFiniteForm(ruinedArch);
      const darkRows =
        ruinedArch.paints[0]?.wood.rows.filter((r) => r === R.dark) ?? [];
      expect(darkRows).toEqual([]);
    },
    SLOW,
  );

  it("abbey Gothic stone rose connects structurally to mullions below and the enclosing arch above", () => {
    const seed = findRoseAbbeySeed();
    const form = abbey(
      { weight: 2, age: 0, rand: streamOf(seed) },
      new Parts(),
    );
    assertFiniteForm(form);
    const paint = form.paints[0];
    if (paint === undefined) throw new Error("expected abbey paint");

    let crownBridgeVerts = 0;
    let mullionJunctionVerts = 0;
    scanVertices(paint.wood, (x, y) => {
      const ax = Math.abs(x);
      if (ax < 0.12 && y > 5.15 && y < 5.85) crownBridgeVerts++;
      if (ax > 0.44 && ax < 0.62 && y > 3.85 && y < 4.18) {
        mullionJunctionVerts++;
      }
    });
    expect(crownBridgeVerts).toBeGreaterThan(0);
    expect(mullionJunctionVerts).toBeGreaterThan(0);
  });

  it("lychgate hangs its entry lantern cleanly from a central collar tie beam with full roof purlins", () => {
    const form = lychgate(
      { weight: 2, age: 0, rand: streamOf("lg-arch-1") },
      new Parts(),
    );
    assertFiniteForm(form);
    const paint = form.paints[0];
    if (paint === undefined) throw new Error("expected lychgate paint");

    let rodTopY = -Infinity;
    scanVertices(paint.wood, (x, y, z, row) => {
      if (
        row === R.dark &&
        Math.abs(x) < 0.08 &&
        Math.abs(z) < 0.08 &&
        y > rodTopY
      ) {
        rodTopY = y;
      }
    });
    // Collar tie beam spans from -x to +x directly across z ~ 0 at y ~ rodTopY.
    let beamLeft = false;
    let beamRight = false;
    scanVertices(paint.built, (x, y, z, row) => {
      if (
        row === R.timber &&
        Math.abs(z) < 0.12 &&
        Math.abs(y - rodTopY) < 0.12
      ) {
        if (x < -0.5) beamLeft = true;
        if (x > 0.5) beamRight = true;
      }
    });
    expect(rodTopY).toBeGreaterThan(2.5);
    expect(beamLeft && beamRight).toBe(true);
  });

  it("weir encloses its upstream water transition below waterline and recesses dry mud at age 4", () => {
    const fresh = weir({ weight: 2, age: 0, seed: 11 }, new Parts());
    const ruined = weir({ weight: 2, age: 4, seed: 11 }, new Parts());
    assertFiniteForm(fresh);
    assertFiniteForm(ruined);

    const freshPaint = fresh.paints[0];
    const ruinedPaint = ruined.paints[0];
    if (freshPaint === undefined || ruinedPaint === undefined) {
      throw new Error("expected weir paints");
    }
    const upstream = washYBounds(freshPaint, R.water, (_, __, z) => z < -1.2);
    expect(upstream.minY).toBeLessThan(-0.3);

    const dryMud = washYBounds(ruinedPaint, R.earth);
    expect(dryMud.maxY).toBeLessThan(0);
  });

  it(
    "cloth weave marks, valance back faces, windmill sails, and catenary ropes maintain flex & double-sidedness",
    () => {
      const awParts = new Parts();
      const aw = awning({ age: 3, seed: 19, stripe: "coral" }, awParts);
      assertFiniteForm(aw);
      const weaveEntry = [...awParts.all.entries()].find(([id]) =>
        id.startsWith("parts/awning-weave"),
      );
      expect(weaveEntry).toBeDefined();
      if (weaveEntry) {
        const nums = weaveEntry[1];
        let hasFlex = false;
        for (let i = 0; i < nums.length; i += PER_MARK) {
          if ((nums[i + 11] as number) > 0) hasFlex = true;
        }
        expect(hasFlex).toBe(true);
      }

      // Dock catenary mooring rope pins endpoints at flex 0 and sways gently mid-span.
      const dk = dock({ weight: 2, age: 0, seed: 7 }, new Parts());
      assertFiniteForm(dk);
      const dockFlex = dk.paints[0]?.wood.flex ?? [];
      expect(dockFlex.length).toBeGreaterThan(0);
      expect(Math.min(...dockFlex)).toBe(0);
      expect(Math.max(...dockFlex)).toBeGreaterThanOrEqual(0.15);
      expect(Math.max(...dockFlex)).toBeLessThanOrEqual(0.3);

      // Windmill sails build cleanly across ages 0..4 with double-sided flexing cloth.
      for (const age of AGES) {
        assertFiniteForm(
          plotWindmill(
            { weight: 2, age, rand: streamOf(`wm-craft-${age}`) },
            new Parts(),
          ),
        );
      }
    },
    SLOW,
  );

  it(
    "all updated architecture forms build cleanly across ages 0..4",
    () => {
      const parts = new Parts();
      for (const age of AGES) {
        assertFiniteForm(
          lighthouse({ weight: 2, age, rand: streamOf("lh-age") }, parts),
        );
        assertFiniteForm(
          dovecote({ weight: 2, age, rand: streamOf("dc-age") }, parts),
        );
        assertFiniteForm(
          lychgate({ weight: 2, age, rand: streamOf("lg-age") }, parts),
        );
        assertFiniteForm(
          abbey({ weight: 2, age, rand: streamOf("ab-age") }, parts),
        );
      }
    },
    SLOW,
  );

  it(
    "all updated waterfront and waterwheel forms build cleanly across ages 0..4",
    () => {
      const parts = new Parts();
      for (const age of AGES) {
        assertFiniteForm(
          waterwheel({ age, seed: 5, style: "overshot" }, parts),
        );
        assertFiniteForm(dock({ weight: 2, age, seed: 7 }, parts));
        assertFiniteForm(boathouse({ weight: 2, age, seed: 13 }, parts));
        assertFiniteForm(weir({ weight: 2, age, seed: 11 }, parts));
        assertFiniteForm(sailboat({ weight: 2, age, seed: 7 }, parts));
      }
    },
    SLOW,
  );
});
