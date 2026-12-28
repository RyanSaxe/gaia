// Octagonal village gazebo: open timber pavilion on a stepped stone plinth,
// turned corner posts with curved brackets and waist-height lattice railings,
// scalloped shingle conical roof with wooden finial, and warm center lantern.
// At age 4: missing roof shingles exposing rafters, broken rail slats, climbing
// ivy/moss on stone steps, and an extinguished dark lantern.

import { TAU, type Vec3, fbm, lerp, noise, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { cylinderOf, sphereOf, turnedOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { mountPart } from "../parts/budget.ts";
import { stonePlinth } from "../parts/stone-plinth.ts";
import { Surface, gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import {
  CIVIC_DECAY,
  CIVIC_SINK,
  type CivicBaseAsked,
  byWeight,
  civicIvy,
  civicMoss,
  civicStream,
  civicWeeds,
  finalizeCivic,
  hangingLantern,
  resolveStone,
} from "./shared.ts";

export interface GazeboAsked extends CivicBaseAsked {
  readonly roof?: "tile" | "slate" | "thatch";
}

type GazeboRoofProfile = "conical" | "bell" | "tiered";

interface GazeboSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly plinthR: number;
  readonly deckR: number;
  readonly deckY: number;
  readonly eaveY: number;
  readonly roofRise: number;
  readonly roofRow: number;
  readonly roofProfile: GazeboRoofProfile;
  readonly trimRow: number;
  readonly decay: number;
  readonly age: Age;
  readonly roofSeed: number;
  readonly solids: (Post | Block)[];
  readonly lamps: Lamp[];
}

const SIDES = 8;

const cornerAngle = (i: number): number => ((i + 0.5) / SIDES) * TAU;

const cornerPos = (r: number, i: number): readonly [number, number] => {
  const a = cornerAngle(i);
  return [Math.sin(a) * r, Math.cos(a) * r];
};

/** Octagonal wooden floor planks inset cleanly on top of the stone plinth. */
function buildDeck(spec: GazeboSpec): void {
  const { paint, draw, deckR, deckY, decay, age } = spec;
  const rows = Math.max(8, Math.round((deckR * 2) / 0.24));
  const step = (deckR * 1.84) / rows;
  for (let i = 0; i < rows; i++) {
    if (age >= 4 && draw() < 0.16) continue;
    const z = (i + 0.5 - rows * 0.5) * step;
    const halfSpan = Math.sqrt(Math.max(0.08, deckR * deckR * 0.88 - z * z));
    const tilt = decay * wobble(draw, 0.08);
    const pose = new Matrix4()
      .makeTranslation(0, deckY + 0.025 + wobble(draw, 0.008), z)
      .multiply(new Matrix4().makeRotationZ(tilt));
    paint.built.box(
      [0, 0, 0],
      [halfSpan * 1.96, 0.045, step - 0.014],
      R.timber,
      0.02 - decay * 0.08 + wobble(draw, 0.06),
      { pose },
    );
  }
}

/** Turned octagonal corner posts, eaves ring beam, and curved knee brackets. */
function buildPostsAndBeam(spec: GazeboSpec): void {
  const { paint, draw, deckR, deckY, eaveY, decay, solids } = spec;
  const postR = deckR * 0.92;
  const tall = eaveY - deckY;
  for (let i = 0; i < SIDES; i++) {
    const [x, z] = cornerPos(postR, i);
    const leanX = decay * wobble(draw, 0.05);
    const leanZ = decay * wobble(draw, 0.05);
    const pose = new Matrix4()
      .makeTranslation(x, deckY, z)
      .multiply(new Matrix4().makeRotationX(leanX))
      .multiply(new Matrix4().makeRotationZ(leanZ));
    // Lathe-turned timber post with square base plinth & decorative collar rings.
    const outline: readonly (readonly [number, number])[] = [
      [0.115, -0.02],
      [0.115, 0.14],
      [0.088, 0.22],
      [0.072, tall * 0.42],
      [0.092, tall * 0.45],
      [0.07, tall * 0.49],
      [0.068, tall - 0.18],
      [0.095, tall - 0.08],
      [0.11, tall + 0.02],
    ];
    paint.wood.add(
      turnedOf(outline, 8),
      R.timber,
      -0.03 + wobble(draw, 0.06),
      pose,
    );
    solids.push({ at: [x, deckY, z], radius: 0.14, height: tall });
    // Ring beam segment linking post i to post i+1.
    const [nx, nz] = cornerPos(postR, (i + 1) % SIDES);
    paint.built.bar(
      [x, eaveY, z],
      [nx, eaveY, nz],
      [0.12, 0.15],
      R.timber,
      -0.05,
    );
    // Decorative timber frieze rail slightly below eaves.
    paint.built.bar(
      [x, eaveY - 0.26, z],
      [nx, eaveY - 0.26, nz],
      [0.055, 0.07],
      spec.trimRow,
      -0.06 - decay * 0.08,
    );
    // Curved knee brackets flanking each post under the ring beam.
    const dx = nx - x;
    const dz = nz - z;
    if (decay < 0.85 || draw() > 0.28) {
      paint.built.bar(
        [x, eaveY - 0.52, z],
        [x + dx * 0.26, eaveY - 0.04, z + dz * 0.26],
        [0.065, 0.065],
        R.timber,
        -0.04,
      );
      paint.built.bar(
        [nx, eaveY - 0.52, nz],
        [nx - dx * 0.26, eaveY - 0.04, nz - dz * 0.26],
        [0.065, 0.065],
        R.timber,
        -0.04,
      );
    }
  }
}

/** Built-in perimeter wooden bench for a rear gazebo bay. */
function buildBenchBay(spec: GazeboSpec, postR: number, bay: number): void {
  const { paint, draw, deckY, decay, age } = spec;
  if (age >= 4 && draw() < 0.35) return;
  const [x0, z0] = cornerPos(postR, bay);
  const [x1, z1] = cornerPos(postR, (bay + 1) % SIDES);
  const innerR = postR - 0.36;
  const [bx0, bz0] = cornerPos(innerR, bay);
  const [bx1, bz1] = cornerPos(innerR, (bay + 1) % SIDES);
  const pose = new Matrix4()
    .makeTranslation(
      (x0 + x1 + bx0 + bx1) * 0.25,
      deckY + 0.44,
      (z0 + z1 + bz0 + bz1) * 0.25,
    )
    .multiply(new Matrix4().makeRotationY(Math.atan2(x1 - x0, z1 - z0)));
  const len = Math.hypot(x1 - x0, z1 - z0) * 0.86;
  paint.built.box(
    [0, 0, 0],
    [0.34, 0.055, len],
    R.timber,
    0.03 - decay * 0.08,
    { pose },
  );
  for (const end of [-0.34, 0.34]) {
    paint.built.box(
      [0, -0.22, end * len],
      [0.28, 0.42, 0.06],
      R.timber,
      -0.07,
      { pose },
    );
  }
}

/** Waist-height lattice railings on 7 sides (leaving the +Z front entrance open) + back benches. */
function buildRailings(spec: GazeboSpec): void {
  const { paint, draw, deckR, deckY, decay, age, solids } = spec;
  const postR = deckR * 0.92;
  const railH = 0.88;
  for (let i = 0; i < SIDES - 1; i++) {
    const [x0, z0] = cornerPos(postR, i);
    const [x1, z1] = cornerPos(postR, (i + 1) % SIDES);
    const pAt = (u: number, y: number): Vec3 => [
      lerp(x0, x1, u),
      deckY + y,
      lerp(z0, z1, u),
    ];
    if (age < 4 || draw() > 0.22) {
      paint.built.bar(
        pAt(0.03, railH),
        pAt(0.97, railH),
        [0.085, 0.055],
        R.timber,
        0.02,
      );
    }
    paint.built.bar(
      pAt(0.03, 0.14),
      pAt(0.97, 0.14),
      [0.065, 0.055],
      R.timber,
      -0.05,
    );
    for (let k = 0; k < 4; k++) {
      const u0 = lerp(0.06, 0.94, k / 4);
      const u1 = lerp(0.06, 0.94, (k + 1) / 4);
      if (draw() > decay * 0.45) {
        paint.built.bar(
          pAt(u0, 0.16),
          pAt(u1, railH - 0.04),
          [0.036, 0.028],
          R.cream,
          -0.06 - decay * 0.1,
        );
      }
      if (draw() > decay * 0.5) {
        paint.built.bar(
          pAt(u1, 0.16),
          pAt(u0, railH - 0.04),
          [0.036, 0.028],
          R.cream,
          -0.08 - decay * 0.1,
        );
      }
    }
    // Thin rotated railing collision solid for each enclosed bay (bay 7 at +Z remains open).
    const bayLen = Math.hypot(x1 - x0, z1 - z0);
    solids.push({
      at: [(x0 + x1) * 0.5, deckY + railH * 0.5, (z0 + z1) * 0.5],
      half: [0.08, railH * 0.5, bayLen * 0.5],
      turn: Math.atan2(x1 - x0, z1 - z0),
    });
    if (i >= 2 && i <= 4) buildBenchBay(spec, postR, i);
  }
}

/** Turned wooden finial spire with brass collar ball at the peak (tilted/broken at age 4). */
function buildFinial(spec: GazeboSpec, peakY: number): void {
  const { paint, draw, age } = spec;
  const finialPose = new Matrix4()
    .makeTranslation(0, peakY - 0.02, 0)
    .multiply(new Matrix4().makeRotationZ(age >= 4 ? wobble(draw, 0.45) : 0));
  const spireH = age >= 4 ? 0.38 : 0.78;
  const finial = turnedOf(
    [
      [0.14, 0],
      [0.11, 0.12],
      [0.055, 0.24],
      [0.075, spireH * 0.55],
      [0.028, spireH * 0.85],
      [0.008, spireH],
    ],
    8,
  );
  paint.wood.add(finial, R.timber, -0.02, finialPose);
  if (age < 4) {
    paint.wood.add(
      sphereOf(0.095, 10, 8).shifted(0, 0.34, 0),
      R.gold,
      0.06,
      finialPose,
    );
  }
}

function buildRoofCrown(spec: GazeboSpec, peakY: number): void {
  if (spec.roofProfile === "tiered") {
    buildTieredCupola(spec, peakY);
    buildFinial(spec, peakY + 0.56);
    return;
  }
  buildFinial(spec, peakY);
}

/** Raised hip ridge rolls, eave drip moldings, and turned wooden finial spire. */
function buildRoofTrimAndFinial(
  spec: GazeboSpec,
  overR: number,
  peakY: number,
): void {
  const { paint, draw, eaveY, roofRise, roofRow, decay, age } = spec;
  const curveExp = spec.roofProfile === "bell" ? 1.48 : 1.16;
  const ridgeRow = roofRow === R.clay ? R.rosy : R.lead;
  for (let i = 0; i < SIDES; i++) {
    const [ex, ez] = cornerPos(overR, i);
    const a = cornerAngle(i);
    for (let s = 0; s < 5; s++) {
      if (age >= 4 && s < 2 && draw() < 0.45) continue;
      const r0 = overR * (1 - s / 5) ** curveExp;
      const r1 = overR * (1 - (s + 1) / 5) ** curveExp;
      paint.wood.bar(
        [Math.sin(a) * r0, eaveY + roofRise * (s / 5) + 0.05, Math.cos(a) * r0],
        [
          Math.sin(a) * r1,
          eaveY + roofRise * ((s + 1) / 5) + 0.05,
          Math.cos(a) * r1,
        ],
        [0.085, 0.085],
        ridgeRow,
        0.04 - decay * 0.06,
      );
    }
    if (age < 4 || draw() > 0.35) {
      const [nx, nz] = cornerPos(overR, (i + 1) % SIDES);
      paint.built.bar(
        [ex, eaveY - 0.03, ez],
        [nx, eaveY - 0.03, nz],
        [0.065, 0.11],
        spec.trimRow,
        -0.04 - decay * 0.1,
      );
    }
  }
  buildRoofCrown(spec, peakY);
}

/** Raised miniature octagonal lantern tier crowning a double-eave pagoda gazebo. */
function buildTieredCupola(spec: GazeboSpec, basePeakY: number): void {
  const { paint, roofRow, trimRow, decay } = spec;
  const r = spec.deckR * 0.34;
  const y0 = basePeakY - 0.22;
  const h = 0.42;
  for (let i = 0; i < SIDES; i++) {
    const [x, z] = cornerPos(r, i);
    paint.built.bar(
      [x, y0 - 0.1, z],
      [x, y0 + h, z],
      [0.055, 0.055],
      trimRow,
      -0.02,
    );
    const [nx, nz] = cornerPos(r * 1.24, (i + 1) % SIDES);
    const [ex, ez] = cornerPos(r * 1.24, i);
    paint.built.bar(
      [ex, y0 + h, ez],
      [nx, y0 + h, nz],
      [0.06, 0.06],
      R.timber,
      -0.04,
    );
  }
  const cap = gridOf(
    (u, v) => {
      const a = u * TAU;
      const cr = Math.max(0.02, r * 1.32 * (1 - v) ** 1.2);
      return [Math.sin(a) * cr, y0 + h + v * 0.44, Math.cos(a) * cr];
    },
    8,
    4,
  );
  paint.washes.push({
    mesh: cap,
    row: roofRow,
    shift: -decay * 0.05,
    patch: 0.7,
    rough: 0.07,
  });
}

/** Flared octagonal scalloped shingle conical roof, exposed rafters in ruin, and turned finial. */
function buildRoof(spec: GazeboSpec): void {
  const { paint, deckR, eaveY, roofRise, roofRow, roofSeed } = spec;
  const overR = deckR * 1.18;
  const peakY = eaveY + roofRise;
  paint.wood.add(
    cylinderOf(0.08, 0.11, roofRise * 0.72, 8).shifted(
      0,
      peakY - roofRise * 0.36,
      0,
    ),
    R.timber,
    -0.08,
  );
  for (let i = 0; i < SIDES; i++) {
    const [ex, ez] = cornerPos(overR * 0.96, i);
    const [nx, nz] = cornerPos(overR * 0.96, (i + 1) % SIDES);
    paint.built.bar(
      [ex, eaveY - 0.04, ez],
      [0, peakY - 0.06, 0],
      [0.085, 0.11],
      R.timber,
      -0.06,
    );
    paint.built.bar(
      [ex * 0.54, eaveY + roofRise * 0.44, ez * 0.54],
      [nx * 0.54, eaveY + roofRise * 0.44, nz * 0.54],
      [0.06, 0.075],
      R.timber,
      -0.08,
    );
    buildRoofFacet(spec, i, overR, roofRow, roofSeed);
  }
  buildRoofTrimAndFinial(spec, overR, peakY);
}

/** Paints fine-dab scalloped shingle or thatch strokes across intact regions of one roof facet. */
function paintFacetShingles(
  spec: GazeboSpec,
  facet: number,
  roofRow: number,
  ptAt: (u: number, v: number) => Vec3,
  holeAt: (u: number, v: number) => number,
  holeCut: number,
): void {
  const { paint, draw, decay, age } = spec;
  const midA = cornerAngle(facet) + Math.PI / SIDES;
  const isThatch = roofRow === R.thatch;
  for (let c = 0; c < 11; c++) {
    const v = (c + 0.45) / 11;
    const tiles = Math.max(3, Math.round((1 - v) * 14));
    for (let t = 0; t < tiles; t++) {
      const u = (t + 0.5) / tiles;
      if (decay >= 0.3 && holeAt(u, v) >= holeCut - 0.03) continue;
      const p = ptAt(u, v);
      paint.bags.solids.add({
        p: [
          p[0] + Math.sin(midA) * 0.02,
          p[1] + 0.02,
          p[2] + Math.cos(midA) * 0.02,
        ],
        n: [Math.sin(midA) * 0.62, 0.78, Math.cos(midA) * 0.62],
        dir: isThatch
          ? [Math.sin(midA) * 0.5, -0.85, Math.cos(midA) * 0.5]
          : [Math.cos(midA), 0, -Math.sin(midA)],
        w: isThatch ? lerp(0.14, 0.22, draw()) : lerp(0.068, 0.098, draw()),
        h: isThatch ? lerp(0.028, 0.045, draw()) : lerp(0.056, 0.082, draw()),
        mark: isThatch ? MARK.streak : oneOf([MARK.dab, MARK.flat], draw),
        row: roofRow,
        tone: lerp(-0.05, 0.06, v) + wobble(draw, 0.06) - (age >= 4 ? 0.05 : 0),
        face: 0,
        lift: 0.014,
        seed: draw(),
      });
    }
  }
}

/** One flared octagonal roof facet with scalloped shingle texture and decay holes. */
function buildRoofFacet(
  spec: GazeboSpec,
  facet: number,
  overR: number,
  roofRow: number,
  roofSeed: number,
): void {
  const { paint, eaveY, roofRise, roofProfile, decay } = spec;
  const [x0, z0] = cornerPos(overR, facet);
  const [x1, z1] = cornerPos(overR, (facet + 1) % SIDES);
  const curveExp = roofProfile === "bell" ? 1.48 : 1.16;
  const ptAt = (u: number, v: number): Vec3 => {
    const scale = Math.max(0.015, (1 - v) ** curveExp);
    const kick = (roofProfile === "bell" ? 0.14 : 0.04) * Math.sin(v * Math.PI);
    return [
      lerp(x0, x1, u) * scale,
      eaveY + roofRise * v - kick,
      lerp(z0, z1, u) * scale,
    ];
  };
  // Traverse u 0 -> 1 and v 0 -> 1 so gridOf face normals point UP and OUTWARD.
  const mesh = gridOf((u, v) => ptAt(u, v), 4, 7);
  const holeCut = lerp(0.92, 0.54, decay);
  const holeAt = (u: number, v: number): number => {
    const p = ptAt(u, v);
    return fbm(p[0] * 1.1 + roofSeed, p[2] * 1.1 + v * 2.4, 2);
  };
  const keepVertex = (vi: number): boolean => {
    if (decay < 0.3) return true;
    const u = (vi % 5) / 4;
    const v = Math.floor(vi / 5) / 7;
    return v > 0.78 || holeAt(u, v) < holeCut;
  };
  const keepIdx: number[] = [];
  for (let k = 0; k < mesh.index.length; k += 3) {
    const a = mesh.index[k] as number;
    const b = mesh.index[k + 1] as number;
    const c = mesh.index[k + 2] as number;
    if (keepVertex(a) && keepVertex(b) && keepVertex(c)) keepIdx.push(a, b, c);
  }
  if (keepIdx.length === 0) return;
  const tones = Float32Array.from({ length: mesh.count }, (_, idx) => {
    const v = Math.floor(idx / 5) / 7;
    return (
      lerp(-0.04, 0.07, v) -
      decay * 0.06 +
      (noise(idx * 0.7, facet) - 0.5) * 0.05
    );
  });
  paint.washes.push({
    mesh: new Surface(mesh.positions, mesh.normals, keepIdx, tones),
    row: roofRow,
    second: {
      row: R.moss,
      mix: Array.from({ length: mesh.count }, (_, idx) =>
        Math.min(0.45, decay * 0.34 + (idx % 5 === 0 ? 0.08 : 0)),
      ),
    },
    patch: 0.85,
    rough: 0.07,
  });
  paintFacetShingles(spec, facet, roofRow, ptAt, holeAt, holeCut);
}

/** Climbing ivy on posts & moss/weeds on the stone steps as age increases. */
function buildWeathering(spec: GazeboSpec): void {
  const { paint, draw, plinthR, deckR, deckY, eaveY, decay, age } = spec;
  if (age === 0) return;
  const ivyCount = Math.round(lerp(3, 16, decay));
  for (let i = 0; i < ivyCount; i++) {
    const corner = i % SIDES;
    const [px, pz] = cornerPos(deckR * 0.94, corner);
    const y = lerp(deckY * 0.4, lerp(deckY + 0.9, eaveY + 0.1, decay), draw());
    paint.part("civic/ivy", i % 6, civicIvy, {
      bag: "leaves",
      p: [px * 1.03, y, pz * 1.03],
      turn: cornerAngle(corner) + wobble(draw, 0.3),
      size: lerp(0.28, 0.56, decay) * lerp(0.85, 1.2, draw()),
      full: lerp(0.45, 1, decay),
      row: draw() < 0.7 ? R.ivy : R.moss,
      tone: -0.08 + wobble(draw, 0.08),
    });
  }
  // Moss cushions & meadow weeds sprouting on the stone steps.
  const stepTufts = Math.round(lerp(4, 14, decay));
  for (let i = 0; i < stepTufts; i++) {
    const a = draw() * TAU;
    const d = plinthR * lerp(0.82, 1.08, draw());
    const useWeeds = age >= 4 && i % 2 === 0;
    paint.part(
      useWeeds ? "civic/weeds" : "civic/moss",
      i % 6,
      useWeeds ? civicWeeds : civicMoss,
      {
        bag: "leaves",
        p: [Math.sin(a) * d, deckY * lerp(0.15, 0.95, draw()), Math.cos(a) * d],
        turn: draw() * TAU,
        size: lerp(0.22, 0.44, decay),
        full: lerp(0.45, 1, decay),
        row: draw() < 0.6 ? R.moss : R.lawn,
        tone: -0.09 + wobble(draw, 0.08),
      },
    );
  }
}

/** Builds an octagonal village Gazebo with stone plinth, lattice railings, shingled roof and center lantern. */
export function gazebo(asked: GazeboAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const { seed, draw } = civicStream(rand, "gazebo");
  const { hue } = resolveStone(asked.stone, draw);
  const roofChoice =
    asked.roof ?? oneOf(["tile", "slate", "thatch"] as const, draw);
  const roofProfile = oneOf(["conical", "bell", "tiered"] as const, draw);
  const trimRow = oneOf([R.cream, R.canna, R.timber] as const, draw);
  const plinthR = byWeight([1.85, 2.1, 2.38, 2.68, 2.98], weight);
  const deckY = byWeight([0.52, 0.58, 0.66, 0.74, 0.82], weight);
  const deckR = plinthR * 0.78;
  const eaveY = deckY + byWeight([2.15, 2.28, 2.42, 2.58, 2.74], weight);
  const roofRise =
    byWeight([1.45, 1.65, 1.88, 2.1, 2.35], weight) *
    (roofProfile === "bell" ? 1.18 : 1);
  const roofRows = { tile: R.clay, slate: R.lead, thatch: R.thatch } as const;
  const roofRow = roofRows[roofChoice];
  const paint = new Paint(parts);
  const solids: (Post | Block)[] = [];
  const lamps: Lamp[] = [];
  const plinth = stonePlinth(
    {
      age,
      seed: seed + 11,
      radius: plinthR,
      height: deckY,
      steps: weight >= 2 ? 3 : 2,
      shape: "octagonal",
      stone: hue,
      sink: CIVIC_SINK,
      hasApron: true,
    },
    parts,
  );
  // Keep plinth walkable on top: don't push the full-height blocking cylinder; corner posts block entry.
  mountPart({ paint, parts }, plinth, [0, 0, 0]);
  const spec: GazeboSpec = {
    paint,
    draw,
    plinthR,
    deckR,
    deckY,
    eaveY,
    roofRise,
    roofRow,
    roofProfile,
    trimRow,
    decay: CIVIC_DECAY[age],
    age,
    roofSeed: draw() * 40 + seed * 0.3,
    solids,
    lamps,
  };
  buildDeck(spec);
  buildPostsAndBeam(spec);
  buildRailings(spec);
  buildRoof(spec);
  // Warm hanging center lantern suspended cleanly in the open pavilion sightline.
  hangingLantern(
    paint,
    draw,
    [0, eaveY + roofRise * 0.55, 0],
    roofRise * 0.55 + 0.76,
    age,
    6.8 + weight * 0.55,
    lamps,
  );
  buildWeathering(spec);
  return finalizeCivic(paint, solids, lamps, weight, plinthR + 1.6);
}
