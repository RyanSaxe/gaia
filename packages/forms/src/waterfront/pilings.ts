// Lantern Marker Pilings (maritime channel dolphin): clustered trio/quintet of
// heavy weathered oak pilings sunk 1.2 m into the waterbed, lashed tightly with
// thick hemp rope coils, painted channel stripes, barnacle/moss waterline bands,
// and topped with a warm maritime lantern-post beacon that extinguishes at age 4.

import { TAU, type Vec3, drawsFrom, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, torusOf } from "../bodies.ts";
import type { Age, Form, Lamp, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { mountPart } from "../parts/budget.ts";
import { lanternPost } from "../parts/lantern-post.ts";
import { Surface } from "../surface.ts";
import { tubeOf } from "../tube.ts";
import {
  DECAY_BY_AGE,
  WATER_SINK,
  addWaterlineRipples,
  addWeatheredPiling,
  byWeight,
  finishWaterfront,
  waterfrontMossCap,
  waterfrontWaterlineBand,
} from "./shared.ts";

export interface PilingsAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly seed: number;
  /** Painted harbor channel stripe hue on the king piling. */
  readonly marker?: "red" | "cream";
}

interface ClusterSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly weight: Weight;
  readonly age: Age;
  readonly decay: number;
  readonly outerCount: number;
  readonly kingH: number;
  readonly outerH: number;
  readonly footR: number;
  readonly pilingR: number;
  readonly marker: "red" | "cream";
}

/** One splayed outer piling leaning inward toward the central king piling (splintered at age 4). */
function addOuterPiling(spec: ClusterSpec, idx: number): void {
  const { paint, draw, age, decay, outerCount, outerH, footR, pilingR } = spec;
  const a = (idx / outerCount) * TAU + 0.35;
  const isSplintered = age >= 4 && idx === 0;
  const topH = isSplintered
    ? outerH * lerp(0.58, 0.72, draw())
    : outerH * lerp(0.92, 1.06, draw());
  const topSpread = isSplintered ? footR * 1.48 : pilingR * 1.65;
  const foot: Vec3 = [Math.cos(a) * footR, -WATER_SINK, Math.sin(a) * footR];
  const crown: Vec3 = [
    Math.cos(a) * topSpread + decay * wobble(draw, 0.14),
    topH,
    Math.sin(a) * topSpread + decay * wobble(draw, 0.14),
  ];
  const steps = 8;
  const line: Vec3[] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    line.push([
      lerp(foot[0], crown[0], t),
      lerp(foot[1], crown[1], t),
      lerp(foot[2], crown[2], t),
    ]);
  }
  const mesh = tubeOf(
    line,
    (t) => pilingR * lerp(1.12, isSplintered ? 0.65 : 0.88, t),
    { sides: 10, uneven: 0.06, seed: 300 + idx * 17 },
  );
  const tones = new Float32Array(mesh.count);
  for (let i = 0; i < mesh.count; i++) {
    const [, py] = mesh.place(i);
    tones[i] = py < 0.25 ? -0.24 : lerp(-0.1, 0.08, Math.min(1, py / outerH));
  }
  paint.wood.add(
    new Surface(mesh.positions, mesh.normals, mesh.index, tones),
    R.timber,
    -0.04 + wobble(draw, 0.06),
  );
  // Chamfered wooden cap (or jagged splintered shards on the broken piling at age 4).
  if (isSplintered) {
    for (let s = 0; s < 4; s++) {
      const sa = (s / 4) * TAU + draw() * 0.5;
      paint.wood.bar(
        [
          crown[0] + Math.cos(sa) * pilingR * 0.45,
          crown[1] - 0.12,
          crown[2] + Math.sin(sa) * pilingR * 0.45,
        ],
        [
          crown[0] + Math.cos(sa) * pilingR * 0.85,
          crown[1] + lerp(0.16, 0.42, draw()),
          crown[2] + Math.sin(sa) * pilingR * 0.85,
        ],
        [0.055, 0.045],
        R.timber,
        0.06,
      );
    }
  } else {
    const cap = cylinderOf(pilingR * 0.72, pilingR * 0.9, 0.09, 10).shifted(
      crown[0],
      crown[1] + 0.03,
      crown[2],
    );
    paint.wood.add(cap, R.timber, 0.08);
  }
  // Barnacle & moss waterline band hugging y = 0.
  const frac0 = WATER_SINK / (topH + WATER_SINK);
  const wx = lerp(foot[0], crown[0], frac0);
  const wz = lerp(foot[2], crown[2], frac0);
  paint.part("waterfront/waterline", (idx + 1) % 6, waterfrontWaterlineBand, {
    bag: "leaves",
    p: [wx, 0.05, wz],
    turn: draw() * TAU,
    size: pilingR * 2.25,
    mark: pilingR * 1.65,
    full: lerp(0.6, 1, decay),
    row: R.moss,
    tone: -0.1,
  });
}

/** Central tall king piling with painted harbor channel stripe and bolted iron mooring ring. */
function buildKingPiling(spec: ClusterSpec): void {
  const { paint, draw, age, decay, kingH, pilingR, marker } = spec;
  const kingR = pilingR * 1.15;
  addWeatheredPiling(paint, draw, {
    x: 0,
    z: 0,
    topY: kingH,
    radius: kingR,
    decay,
    leanX: decay * wobble(draw, 0.07),
    leanZ: decay * wobble(draw, 0.07),
    variant: 0,
    band: true,
  });
  // Painted maritime channel-marker stripes clearly visible on the king piling above the crown lashings.
  const bandY = kingH * 0.85;
  const primaryRow = age >= 4 ? R.earth : R.poppy;
  const creamRow = age >= 4 ? R.bone : R.white;
  const topRow = marker === "red" ? primaryRow : creamRow;
  const botRow = marker === "red" ? creamRow : primaryRow;
  paint.wood.add(
    cylinderOf(kingR * 1.02, kingR * 1.03, 0.24, 12).shifted(0, bandY, 0),
    topRow,
    -0.02 - decay * 0.14,
  );
  paint.wood.add(
    cylinderOf(kingR * 1.03, kingR * 1.04, 0.16, 12).shifted(0, bandY - 0.2, 0),
    botRow,
    0 - decay * 0.14,
  );
  // Iron collar & mooring ring bolted onto the seaward side.
  const ringY = lerp(0.95, 1.35, spec.weight / 4);
  paint.wood.add(
    cylinderOf(kingR * 1.06, kingR * 1.06, 0.09, 12).shifted(0, ringY, 0),
    R.dark,
    0.08,
  );
  const moorRing = torusOf(0.11, 0.022, 7, 14)
    .turnedX(0.28)
    .shifted(0, ringY - 0.08, kingR + 0.06);
  paint.wood.add(moorRing, R.dark, 0.1);
}

/** Heavy hemp rope lashing coils hugging the tapered piling cluster tightly at crown and mid-waist. */
function buildRopeLashings(spec: ClusterSpec): void {
  const { paint, draw, age, decay, outerH, footR, pilingR } = spec;
  const ropeRow = age >= 3 ? R.earth : R.straw;
  const topSpread = pilingR * 1.65;
  const radiusAtY = (y: number): number => {
    const t = (y + WATER_SINK) / (outerH + WATER_SINK);
    return lerp(footR, topSpread, t) + pilingR * lerp(1.06, 0.88, t);
  };
  const cfg =
    age >= 4
      ? {
          crownTurns: 4,
          crownFrac: 0.64,
          crownPad: 0.08,
          slip: 0.24,
          tilt: 0.16,
          midTurns: 2,
          midPad: 0.06,
        }
      : {
          crownTurns: 6,
          crownFrac: 0.78,
          crownPad: 0.015,
          slip: 0.028,
          tilt: 0,
          midTurns: 4,
          midPad: 0.015,
        };
  const crownY = outerH * cfg.crownFrac;
  const crownR = radiusAtY(crownY) + cfg.crownPad;
  for (let c = 0; c < cfg.crownTurns; c++) {
    const y = crownY + (c - cfg.crownTurns * 0.5) * 0.062 + wobble(draw, 0.01);
    const coil = torusOf(crownR + wobble(draw, 0.015), 0.036, 7, 20)
      .turnedX(Math.PI / 2 + wobble(draw, cfg.slip))
      .turnedZ(wobble(draw, cfg.tilt))
      .shifted(wobble(draw, decay * 0.05), y, wobble(draw, decay * 0.05));
    paint.wood.add(coil, ropeRow, -0.02 + wobble(draw, 0.08));
  }
  const midY = outerH * 0.36;
  const midR = radiusAtY(midY) + cfg.midPad;
  for (let c = 0; c < cfg.midTurns; c++) {
    const coil = torusOf(midR + wobble(draw, 0.015), 0.032, 7, 20)
      .turnedX(Math.PI / 2 + wobble(draw, 0.04 + decay * 0.14))
      .shifted(0, midY + c * 0.055, 0);
    paint.wood.add(coil, ropeRow, -0.08 + wobble(draw, 0.06));
  }
  const tailLine: Vec3[] = [
    [crownR * 0.96, crownY + 0.06, 0.1],
    [crownR * 1.06, crownY - 0.18, 0.14],
    [crownR * 1.02 + decay * 0.12, crownY - 0.52, 0.16],
    [crownR * 0.98 + decay * 0.18, crownY - 0.82, 0.12],
  ];
  paint.wood.add(
    tubeOf(tailLine, () => 0.028, { sides: 6, uneven: 0.12, seed: 44 }),
    ropeRow,
    -0.05,
  );
  paint.built.box([0, crownY, 0], [crownR * 1.28, 0.16, 0.14], R.timber, -0.1);
}

/** Lush green moss caps crowning the damp piling tops and creeping up the shafts at age 3..4. */
function buildDecayMoss(spec: ClusterSpec): void {
  const { paint, draw, age, decay, outerCount, outerH, kingH, pilingR } = spec;
  if (age < 2) return;
  const capCount = age >= 4 ? outerCount + 2 : Math.max(2, outerCount - 1);
  for (let i = 0; i < capCount; i++) {
    const a = (i / Math.max(1, outerCount)) * TAU + 0.35;
    const isKing = i >= outerCount;
    const p: Vec3 = isKing
      ? [
          wobble(draw, 0.16),
          kingH * lerp(0.55, 0.92, draw()),
          wobble(draw, 0.16),
        ]
      : [
          Math.cos(a) * pilingR * 1.65,
          outerH * (age >= 4 && i === 0 ? 0.64 : 0.98),
          Math.sin(a) * pilingR * 1.65,
        ];
    paint.part("waterfront/moss-cap", i % 6, waterfrontMossCap, {
      bag: "leaves",
      p,
      turn: draw() * TAU,
      size: lerp(0.24, 0.44, decay),
      full: lerp(0.5, 1, decay),
      row: i % 2 === 0 ? R.moss : R.ivy,
      tone: -0.08 + wobble(draw, 0.08),
    });
  }
  // Extra lush damp moss crown right over the loosened rope coils in ruin.
  if (age >= 4) {
    paint.part("waterfront/moss-cap", 5, waterfrontMossCap, {
      bag: "leaves",
      p: [0, outerH * 0.72, 0],
      turn: draw() * TAU,
      size: 0.56,
      full: 1,
      row: R.moss,
      tone: -0.06,
    });
  }
}

/** Builds a maritime channel-marker piling cluster crowned by a warm lantern beacon. */
export function pilings(asked: PilingsAsked, parts: Parts): Form {
  const { weight, age, seed, marker = "red" } = asked;
  const draw = drawsFrom(seed * 227 + 61);
  const paint = new Paint(parts);
  const decay = DECAY_BY_AGE[age];
  const outerCount = byWeight([2, 3, 4, 4, 5], weight);
  const kingH = byWeight([2.15, 2.45, 2.8, 3.15, 3.5], weight);
  const outerH = kingH * 0.74;
  const footR = byWeight([0.52, 0.62, 0.72, 0.82, 0.94], weight);
  const pilingR = byWeight([0.14, 0.155, 0.17, 0.185, 0.2], weight);

  const spec: ClusterSpec = {
    paint,
    draw,
    weight,
    age,
    decay,
    outerCount,
    kingH,
    outerH,
    footR,
    pilingR,
    marker,
  };
  buildKingPiling(spec);
  for (let i = 0; i < outerCount; i++) addOuterPiling(spec, i);
  buildRopeLashings(spec);
  buildDecayMoss(spec);
  addWaterlineRipples(
    paint,
    draw,
    [0, 0],
    footR + pilingR * 1.4,
    footR + pilingR * 1.4,
    18 + weight * 4,
    decay,
  );

  // Bolted forged-iron cap collar & strap bands atop the king piling, sheathing the lantern post base cleanly.
  const kingR = pilingR * 1.15;
  paint.wood.add(
    cylinderOf(kingR * 0.72, kingR * 1.12, 0.18, 12).shifted(
      0,
      kingH + 0.05,
      0,
    ),
    R.dark,
    0.08,
  );
  paint.wood.add(
    boxOf(kingR * 2.15, 0.08, kingR * 2.15).shifted(0, kingH - 0.04, 0),
    R.dark,
    0.06,
  );
  const solids: Post[] = [
    { at: [0, 0, 0], radius: footR + pilingR, height: kingH + 1.5 },
  ];
  const lamps: Lamp[] = [];
  const beaconRise = byWeight([1.3, 1.5, 1.7, 1.9, 2.1], weight);
  const beacon = lanternPost(
    {
      age,
      seed: seed + 17,
      height: kingH + beaconRise + 0.34,
      material: "iron",
      arm: weight >= 2 ? "scroll" : "crown",
      reach: byWeight([5.8, 6.6, 7.5, 8.4, 9.5], weight),
    },
    parts,
  );
  // Sink the lantern post's ground plinth safely below y = 0 inside the king piling so only the iron beacon rises above the crown.
  mountPart({ paint, parts, solids, lamps }, beacon, [0, -0.34, 0], 0.25);
  return finishWaterfront(paint, weight, solids, lamps);
}
