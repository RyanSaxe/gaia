// Plot-scale Aqueduct Arch: two-arch or three-arch dressed-stone masonry arcade
// segment (sink: 1.2 m) with radial voussoir arch rings, projecting imposts,
// stepped cornice cap, and a mossy overhead water channel (+Y gleaming water
// wash at age 0). At age 4: breached arch crown, fallen stones tumbled at the
// pier foot, dry mossy channel, and creeping vines.

import { TAU, clamp, lerp, noise } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import type { StonePalette } from "../parts/budget.ts";
import { gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import {
  CIVIC_DECAY,
  CIVIC_SINK,
  type CivicBaseAsked,
  byWeight,
  civicIvy,
  civicMoss,
  civicStream,
  civicWaterFoam,
  civicWeeds,
  dressedBlock,
  finalizeCivic,
  resolveStone,
} from "./shared.ts";

export interface AqueductArchAsked extends CivicBaseAsked {}

interface AqueductSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly arches: number;
  readonly baySpan: number;
  readonly pierW: number;
  readonly springY: number;
  readonly crownY: number;
  readonly corniceY: number;
  readonly depth: number;
  readonly breachBay: number;
  readonly palette: StonePalette;
  readonly decay: number;
  readonly age: Age;
  readonly solids: Block[];
}

const totalLength = (s: AqueductSpec): number =>
  s.arches * s.baySpan + (s.arches + 1) * s.pierW;

const pierCenterX = (s: AqueductSpec, idx: number): number =>
  -totalLength(s) * 0.5 + s.pierW * 0.5 + idx * (s.baySpan + s.pierW);

const bayCenterX = (s: AqueductSpec, idx: number): number =>
  pierCenterX(s, idx) + (s.baySpan + s.pierW) * 0.5;

/** Grounded dressed-stone piers sunk to -1.2 m with plinth shoes and projecting impost capitals. */
function buildPiers(spec: AqueductSpec): void {
  const { paint, draw, arches, pierW, springY, depth, palette, decay, solids } =
    spec;
  for (let i = 0; i <= arches; i++) {
    const px = pierCenterX(spec, i);
    // Deep sub-grade foundation shoe reaching -1.2 m.
    paint.wood.add(
      boxOf(pierW + 0.24, CIVIC_SINK + 0.2, depth + 0.24).shifted(
        px,
        -CIVIC_SINK * 0.5 + 0.08,
        0,
      ),
      palette.main,
      palette.tone - 0.14,
    );
    // Beveled stone plinth collar at ground level.
    dressedBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(px, 0.2, 0),
      [pierW + 0.28, 0.36, depth + 0.28],
      palette.trim,
      palette.tone - 0.04,
      0.02,
      0.1,
    );
    // Coursed ashlar pier shaft rising to arch springing.
    const shaftStart = 0.38;
    const shaftH = springY - shaftStart;
    const courses = Math.max(4, Math.round(shaftH / 0.36));
    const ch = shaftH / courses;
    for (let c = 0; c < courses; c++) {
      const y = shaftStart + (c + 0.5) * ch;
      dressedBlock(
        paint,
        draw,
        new Matrix4().makeTranslation(px, y, 0),
        [pierW, ch - 0.015, depth],
        c % 2 === 0 ? palette.main : palette.alt,
        palette.tone - 0.03 + wobble(draw, 0.07),
        0.02 + decay * 0.02,
        0.03,
      );
    }
    // Projecting chamfered impost capital at the springing line.
    dressedBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(px, springY + 0.08, 0),
      [pierW + 0.26, 0.18, depth + 0.26],
      palette.trim,
      palette.tone + 0.04,
      0.02,
      0.1,
    );
    solids.push({
      at: [px, springY * 0.5, 0],
      half: [pierW * 0.54, springY * 0.55, depth * 0.54],
      turn: 0,
    });
  }
}

/** One semicircular dressed-stone arch with radial voussoirs, keystone, and spandrel masonry. */
function buildArchBay(spec: AqueductSpec, bay: number): void {
  const {
    paint,
    draw,
    baySpan,
    springY,
    corniceY,
    depth,
    palette,
    decay,
    age,
  } = spec;
  const cx = bayCenterX(spec, bay);
  const archR = baySpan * 0.5;
  const breached = age >= 4 && bay === spec.breachBay;
  const voussoirs = 11;
  const mid = (voussoirs - 1) / 2;
  const ringThick = clamp(baySpan * 0.16, 0.24, 0.36);
  const segArc = (Math.PI * (archR + ringThick * 0.5)) / voussoirs;
  for (let i = 0; i < voussoirs; i++) {
    // At age 4, the breached bay loses its upper 5 crown voussoirs cleanly to the sky.
    if (breached && Math.abs(i - mid) <= 2) continue;
    const a = ((i + 0.5) / voussoirs) * Math.PI;
    const isKey = i === mid;
    const rMid = archR + ringThick * (isKey ? 0.58 : 0.48);
    const vx = cx + Math.cos(a) * rMid;
    const vy = springY + Math.sin(a) * rMid;
    const pose = new Matrix4()
      .makeTranslation(vx, vy, 0)
      .multiply(new Matrix4().makeRotationZ(a));
    dressedBlock(
      paint,
      draw,
      pose,
      [
        ringThick * (isKey ? 1.24 : 1.02),
        segArc * 0.94,
        depth + (isKey ? 0.14 : 0.06),
      ],
      isKey ? palette.trim : palette.main,
      palette.tone + (isKey ? 0.06 : 0.01) + wobble(draw, 0.06),
      0.02 + decay * 0.02,
      0.05,
    );
  }
  // Spandrel masonry courses filling the haunches above each arch up to the cornice line.
  buildSpandrel(spec, cx, archR, ringThick, corniceY, breached);
}

/** Courses of dressed spandrel masonry between the arch extrados and the cornice line. */
function buildSpandrel(
  spec: AqueductSpec,
  cx: number,
  archR: number,
  ringThick: number,
  corniceY: number,
  breached: boolean,
): void {
  const { paint, draw, baySpan, pierW, springY, depth, palette, decay } = spec;
  const halfBay = (baySpan + pierW) * 0.5;
  const rows = Math.max(3, Math.round((corniceY - springY) / 0.32));
  const rh = (corniceY - springY) / rows;
  const outerR = archR + ringThick * 0.78;
  for (let r = 0; r < rows; r++) {
    const y = springY + (r + 0.5) * rh;
    const dy = y - springY;
    for (const side of [-1, 1]) {
      if (breached && dy > archR * 0.65) continue;
      const archX =
        dy < outerR ? Math.sqrt(Math.max(0, outerR * outerR - dy * dy)) : 0;
      const xInner = breached ? Math.max(archX, baySpan * 0.34) : archX;
      const xOuter = halfBay;
      const w = xOuter - xInner;
      if (w < 0.12) continue;
      const bx = cx + side * ((xInner + xOuter) * 0.5);
      dressedBlock(
        paint,
        draw,
        new Matrix4().makeTranslation(bx, y, 0),
        [w - 0.01, rh - 0.012, depth * 0.98],
        r % 2 === 0 ? palette.main : palette.alt,
        palette.tone - 0.04 + wobble(draw, 0.07),
        0.022 + decay * 0.02,
        0.03,
      );
    }
  }
}

/** Gentle pastoral water trickle spilling from a mossy cornice lip at age 0..1. */
function buildCorniceTrickle(spec: AqueductSpec, waterY: number): void {
  const { paint, draw, depth, age } = spec;
  if (age > 1) return;
  const tx = bayCenterX(spec, 0);
  const tz = depth * 0.5 + 0.22;
  // Small carved stone gargoyle spout lip projecting from the cornice.
  paint.wood.add(
    boxOf(0.24, 0.12, 0.38).shifted(tx, waterY - 0.06, tz - 0.06),
    spec.palette.trim,
    spec.palette.tone + 0.04,
  );
  const drops = age === 0 ? 28 : 16;
  for (let i = 0; i < drops; i++) {
    const k = draw();
    const y = lerp(waterY - 0.06, 0.06, k * k);
    const z = tz + 0.1 + k * 0.42 + wobble(draw, 0.04);
    paint.bags.bloom.add({
      p: [tx + wobble(draw, 0.06), y, z],
      n: [0, 0.3, 1],
      dir: [wobble(draw, 0.12), -1, 0.25],
      w: lerp(0.08, 0.18, k),
      h: lerp(0.016, 0.032, draw()),
      mark: MARK.streak,
      row: i % 3 === 0 ? R.water : R.foam,
      tone: 0.12 + 0.08 * draw(),
      face: 0.6,
      seed: draw(),
    });
  }
  // Small sparkling puddle & foam rings where the trickle meets the ground.
  paint.part("civic/water-foam", 2, civicWaterFoam, {
    bag: "bloom",
    p: [tx, 0.06, tz + 0.52],
    turn: 0,
    size: 0.55,
    full: age === 0 ? 1 : 0.6,
    row: R.foam,
    tone: 0.14,
  });
}

/** Overhead gleaming water wash (intact at age 0..2, dry moss bed at age 3..4). */
function buildChannelWater(spec: AqueductSpec): void {
  const { paint, corniceY, depth, decay, age } = spec;
  const waterW = depth * 0.72;
  const waterY = corniceY + 0.36;
  const dry = age >= 3;
  for (let b = 0; b < spec.arches; b++) {
    if (age >= 4 && b === spec.breachBay) continue;
    const x0 = pierCenterX(spec, b) - spec.pierW * 0.42;
    const x1 = pierCenterX(spec, b + 1) + spec.pierW * 0.42;
    const strip = gridOf(
      (u, v) => [
        lerp(x0, x1, u),
        waterY + (dry ? -0.06 : 0.016 * Math.sin(u * 14 + b * 3)),
        lerp(waterW * 0.5, -waterW * 0.5, v),
      ],
      8,
      3,
    );
    paint.washes.push({
      mesh: strip,
      row: dry ? R.moss : R.water,
      second: {
        row: dry ? R.earth : R.sky,
        mix: Array.from({ length: strip.count }, (_, idx) =>
          clamp(0.25 + 0.35 * noise(idx * 0.4, b + 2), 0, 0.7),
        ),
      },
      shift: dry ? -0.14 : 0.16 - decay * 0.08,
      patch: 0.9,
      rough: 0.08,
    });
    if (!dry) {
      paint.part("civic/water-foam", b % 4, civicWaterFoam, {
        bag: "bloom",
        p: [(x0 + x1) * 0.5, waterY + 0.025, 0],
        turn: 0,
        size: 0.45,
        full: lerp(0.95, 0.45, decay),
        row: R.foam,
        tone: 0.14,
      });
    }
  }
  buildCorniceTrickle(spec, waterY);
}

/** Projecting cornice cap, twin channel parapet curbs, and gleaming +Y water wash. */
function buildChannel(spec: AqueductSpec): void {
  const { paint, draw, corniceY, depth, palette, decay, age } = spec;
  const len = totalLength(spec);
  const segs = Math.max(10, Math.round(len / 0.62));
  const segW = len / segs;
  const breachX = bayCenterX(spec, spec.breachBay);
  const breachHalf = spec.baySpan * 0.42;
  for (let i = 0; i < segs; i++) {
    const x = lerp(
      -len * 0.5 + segW * 0.5,
      len * 0.5 - segW * 0.5,
      i / (segs - 1),
    );
    if (age >= 4 && Math.abs(x - breachX) < breachHalf) continue;
    dressedBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(x, corniceY + 0.09, 0),
      [segW * 1.01, 0.18, depth + 0.36],
      palette.trim,
      palette.tone + 0.04 + wobble(draw, 0.04),
      0.018 + decay * 0.02,
      0.08,
    );
    paint.wood.add(
      boxOf(segW, 0.14, depth * 0.76).shifted(x, corniceY + 0.22, 0),
      palette.main,
      palette.tone - 0.14,
    );
    for (const side of [-1, 1]) {
      if (age >= 4 && draw() < 0.28) continue;
      dressedBlock(
        paint,
        draw,
        new Matrix4().makeTranslation(x, corniceY + 0.3, side * (depth * 0.46)),
        [segW * 1.01, 0.22, 0.2],
        palette.trim,
        palette.tone + 0.02 + wobble(draw, 0.05),
        0.02 + decay * 0.02,
        0.06,
      );
    }
  }
  buildChannelWater(spec);
}

/** Fallen stones tumbled below the breached arch and masonry joint streaks at age 3..4. */
function buildFallenStones(spec: AqueductSpec): void {
  const { paint, draw, depth, palette, age } = spec;
  const fallenCount = age >= 4 ? 14 : 5;
  const bx = bayCenterX(spec, spec.breachBay);
  for (let i = 0; i < fallenCount; i++) {
    const pose = new Matrix4()
      .makeTranslation(
        bx + wobble(draw, spec.baySpan * 1.15),
        0.14 + draw() * 0.12,
        wobble(draw, depth * 1.6),
      )
      .multiply(new Matrix4().makeRotationY(draw() * TAU))
      .multiply(new Matrix4().makeRotationZ(wobble(draw, 0.5)));
    dressedBlock(
      paint,
      draw,
      pose,
      [
        lerp(0.28, 0.56, draw()),
        lerp(0.18, 0.34, draw()),
        lerp(0.24, 0.46, draw()),
      ],
      draw() < 0.65 ? palette.main : palette.trim,
      palette.tone - 0.06 + wobble(draw, 0.08),
      0.06,
      0.06,
    );
  }
  for (let i = 0; i < 12; i++) {
    const pier = i % (spec.arches + 1);
    const px = pierCenterX(spec, pier) + wobble(draw, spec.pierW * 0.7);
    paint.bags.solids.add({
      p: [px, lerp(0.4, spec.springY, draw()), depth * 0.52],
      n: [0, 0, 1],
      dir: UP,
      w: 0.18,
      h: 0.014,
      mark: MARK.streak,
      row: palette.main,
      tone: palette.tone - 0.14,
      face: 0,
      lift: 0.012,
      seed: draw(),
    });
  }
}

/** Pier base weeds and creeping ivy vines along the masonry piers. */
function buildAqueductVines(spec: AqueductSpec): void {
  const { paint, draw, corniceY, depth, decay, age } = spec;
  const vineCount = Math.round(lerp(4, 18, decay));
  for (let i = 0; i < vineCount; i++) {
    const pier = i % (spec.arches + 1);
    const px = pierCenterX(spec, pier) + wobble(draw, spec.pierW * 0.6);
    const side = i % 2 === 0 ? -1 : 1;
    paint.part("civic/ivy", i % 6, civicIvy, {
      bag: "leaves",
      p: [px, lerp(0.5, corniceY - 0.1, draw()), side * (depth * 0.5 + 0.06)],
      turn: side > 0 ? 0 : Math.PI,
      size: lerp(0.32, 0.58, decay),
      full: lerp(0.45, 1, decay),
      row: draw() < 0.7 ? R.ivy : R.moss,
      tone: -0.08 + wobble(draw, 0.08),
    });
  }
  const useWeeds = age >= 3;
  const footKey = useWeeds ? "civic/weeds" : "civic/moss";
  const footPart = useWeeds ? civicWeeds : civicMoss;
  for (let i = 0; i <= spec.arches; i++) {
    const px = pierCenterX(spec, i);
    for (const side of [-1, 1]) {
      paint.part(footKey, i % 6, footPart, {
        bag: "leaves",
        p: [px + wobble(draw, 0.4), 0.04, side * (depth * 0.5 + 0.28)],
        turn: draw() * TAU,
        size: lerp(0.24, 0.48, decay),
        full: lerp(0.4, 1, decay),
        row: draw() < 0.6 ? R.moss : R.lawn,
        tone: -0.1,
      });
    }
  }
}

/** Fallen masonry at the breached arch foot, creeping vines, and damp cornice moss. */
function buildWeathering(spec: AqueductSpec): void {
  const { paint, draw, corniceY, depth, decay, age } = spec;
  const len = totalLength(spec);
  const mossCount = Math.round(lerp(8, 22, decay));
  const breachX = bayCenterX(spec, spec.breachBay);
  for (let i = 0; i < mossCount; i++) {
    const x = wobble(draw, len * 0.9);
    const side = i % 2 === 0 ? -1 : 1;
    if (age >= 4 && Math.abs(x - breachX) < spec.baySpan * 0.36) continue;
    paint.part("civic/moss", i % 6, civicMoss, {
      bag: "leaves",
      p: [x, corniceY + 0.22 + wobble(draw, 0.12), side * (depth * 0.5 + 0.14)],
      turn: draw() * TAU,
      size: lerp(0.24, 0.48, decay),
      full: lerp(0.5, 1, decay),
      row: draw() < 0.72 ? R.moss : R.ivy,
      tone: -0.08 + wobble(draw, 0.08),
    });
  }
  buildAqueductVines(spec);
  if (age >= 3) buildFallenStones(spec);
}

/** Builds a plot-scale two- or three-arch dressed-stone Aqueduct Arch with overhead water channel. */
export function aqueductArch(asked: AqueductArchAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const { draw } = civicStream(rand, "aqueduct-arch");
  const { palette } = resolveStone(asked.stone ?? "honey", draw);
  const arches = weight >= 2 ? 3 : 2;
  const baySpan = byWeight([2.05, 2.35, 2.15, 2.45, 2.75], weight);
  const pierW = byWeight([0.74, 0.82, 0.82, 0.9, 0.98], weight);
  const springY = byWeight([2.05, 2.28, 2.52, 2.82, 3.12], weight);
  const crownY = springY + baySpan * 0.5;
  const corniceY = crownY + byWeight([0.52, 0.58, 0.64, 0.72, 0.8], weight);
  const depth = byWeight([1.15, 1.24, 1.32, 1.44, 1.56], weight);
  const paint = new Paint(parts);
  const solids: Block[] = [];
  const spec: AqueductSpec = {
    paint,
    draw,
    arches,
    baySpan,
    pierW,
    springY,
    crownY,
    corniceY,
    depth,
    breachBay: arches === 3 ? 1 : 0,
    palette,
    decay: CIVIC_DECAY[age],
    age,
    solids,
  };
  buildPiers(spec);
  for (let b = 0; b < arches; b++) buildArchBay(spec, b);
  buildChannel(spec);
  buildWeathering(spec);
  const lamps: Lamp[] = [];
  return finalizeCivic(paint, solids, lamps, weight, depth * 0.5 + 2.4);
}
