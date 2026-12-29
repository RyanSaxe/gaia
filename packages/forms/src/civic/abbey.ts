// Ruined Gothic Abbey: distinct architectural ruin silhouette even at age 0 —
// soaring two-centered pointed Gothic stone arch with carved mullion tracery
// and rose oculus, stepped exterior buttresses, broken clerestory side wall,
// paved flagstone nave floor, draped in painterly layered ivy and wild roses
// (never dark inner balls). Shifts from a romantic tended heritage sanctuary
// with a glowing shrine lantern at age 0 to deeply collapsed mossy rubble with
// cold dark stone at age 4.

import { TAU, type Vec3, lerp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, torusOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post } from "../form.ts";
import { R } from "../paint/light.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import type { StonePalette } from "../parts/budget.ts";
import { Matrix4 } from "../three.ts";
import {
  CIVIC_DECAY,
  CIVIC_SINK,
  type CivicBaseAsked,
  byWeight,
  civicIvy,
  civicMoss,
  civicStream,
  civicWallRoses,
  civicWeeds,
  dressedBlock,
  finalizeCivic,
  hangingLantern,
  resolveStone,
} from "./shared.ts";

export interface AbbeyAsked extends CivicBaseAsked {}

interface AbbeySpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly width: number;
  readonly depth: number;
  readonly wallH: number;
  readonly archSpan: number;
  readonly springY: number;
  readonly apexY: number;
  readonly hand: -1 | 1;
  readonly traceryStyle: "rose" | "lancet";
  readonly palette: StonePalette;
  readonly roseRow: number;
  readonly decay: number;
  readonly age: Age;
  readonly solids: (Post | Block)[];
  readonly lamps: Lamp[];
}

/** Point on a two-centered equilateral pointed Gothic arch (side = -1 left rib, +1 right rib, t in [0, 1]). */
function gothicPoint(
  span: number,
  springY: number,
  side: -1 | 1,
  t: number,
): readonly [x: number, y: number, angle: number] {
  const r = span;
  const cx = -side * (span * 0.5);
  const aMax = Math.PI / 3;
  const a = t * aMax;
  const x = cx + side * r * Math.cos(a);
  const y = springY + r * Math.sin(a);
  // Tangent angle along the rib.
  const angle = side > 0 ? Math.PI / 2 + a : Math.PI / 2 - a;
  return [x, y, angle];
}

/** Paved flagstone nave floor and deep masonry foundation skirt sunk to -1.2 m. */
function buildNaveFloor(spec: AbbeySpec): void {
  const { paint, draw, width, depth, palette, decay } = spec;
  const padW = width + 0.9;
  const padD = depth + 0.9;
  paint.wood.add(
    boxOf(padW * 0.96, CIVIC_SINK + 0.14, padD * 0.96).shifted(
      0,
      -CIVIC_SINK * 0.5 + 0.05,
      0,
    ),
    palette.main,
    palette.tone - 0.16,
  );
  // Hand-hewn flagstone pavers across the open nave floor.
  const cols = Math.max(5, Math.round(padW / 0.66));
  const rows = Math.max(5, Math.round(padD / 0.66));
  const cw = padW / cols;
  const cd = padD / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (decay > 0.7 && draw() < 0.2) continue;
      const x = (c + 0.5 - cols * 0.5) * cw + wobble(draw, 0.03);
      const z = (r + 0.5 - rows * 0.5) * cd + wobble(draw, 0.03);
      const pose = new Matrix4()
        .makeTranslation(x, 0.06 + wobble(draw, 0.015), z)
        .multiply(new Matrix4().makeRotationX(decay * wobble(draw, 0.12)));
      dressedBlock(
        paint,
        draw,
        pose,
        [cw * 0.9, 0.12, cd * 0.9],
        draw() < 0.68 ? palette.main : R.stone,
        palette.tone - 0.07 + wobble(draw, 0.08),
        0.03,
        0.08,
      );
    }
  }
}

/** Pointed Gothic voussoir ribs and broken ruined gable spandrels. */
function buildGothicRibs(
  spec: AbbeySpec,
  zBack: number,
  thick: number,
  collapsed: boolean,
): void {
  const { paint, draw, width, archSpan, springY, apexY, palette, decay } = spec;
  const segs = 9;
  const keepSegs = collapsed ? 4 : segs;
  const spandrelLimit = collapsed ? 2 : 5;
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < keepSegs; i++) {
      const [vx, vy, angle] = gothicPoint(
        archSpan,
        springY,
        side,
        (i + 0.5) / segs,
      );
      const pose = new Matrix4()
        .makeTranslation(vx, vy, zBack)
        .multiply(new Matrix4().makeRotationZ(angle));
      dressedBlock(
        paint,
        draw,
        pose,
        [0.34, 0.44, thick + 0.08],
        i % 2 === 0 ? palette.trim : palette.main,
        palette.tone + 0.03 + wobble(draw, 0.07),
        0.025 + decay * 0.02,
        0.06,
      );
      if (i < spandrelLimit) {
        const spandrelH = lerp(1.15, 0.35, i / 5) * (collapsed ? 0.55 : 1);
        const sx = side * lerp(width * 0.46, archSpan * 0.24, i / 5);
        dressedBlock(
          paint,
          draw,
          new Matrix4().makeTranslation(sx, vy + spandrelH * 0.45, zBack),
          [0.52, spandrelH, thick * 0.94],
          palette.main,
          palette.tone - 0.03 + wobble(draw, 0.08),
          0.035,
          0.05,
        );
      }
    }
  }
  if (!collapsed) {
    dressedBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(0, apexY + 0.14, zBack),
      [0.44, 0.52, thick + 0.12],
      palette.trim,
      palette.tone + 0.05,
      0.02,
      0.1,
    );
    buildTracery(spec, zBack);
  }
}

/** Main soaring pointed Gothic gable arch with stepped buttresses and radial stone voussoirs. */
function buildGothicArch(spec: AbbeySpec): void {
  const {
    paint,
    draw,
    width,
    depth,
    archSpan,
    springY,
    apexY,
    palette,
    age,
    solids,
  } = spec;
  const zBack = -depth * 0.34;
  const pierW = (width - archSpan) * 0.5;
  const thick = 0.68;
  const collapsed = age >= 4;
  for (const side of [-1, 1] as const) {
    const px = side * (archSpan * 0.5 + pierW * 0.5);
    const pierH = collapsed ? springY + lerp(0.55, 1.3, draw()) : apexY - 0.35;
    buildPierStack(spec, px, zBack, pierW, pierH, thick);
    const bx = side * (width * 0.5 + 0.26);
    const butH = pierH * 0.72;
    paint.wood.add(
      boxOf(0.54, butH + 0.4, 0.82).shifted(bx, butH * 0.5 - 0.2, zBack),
      palette.main,
      palette.tone - 0.05,
    );
    dressedBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(bx, butH + 0.08, zBack),
      [0.6, 0.16, 0.88],
      palette.trim,
      palette.tone + 0.04,
      0.02,
      0.18,
    );
    paint.wood.add(
      cylinderOf(0.09, 0.1, springY - 0.15, 8).shifted(
        side * (archSpan * 0.5 - 0.06),
        springY * 0.5,
        zBack + thick * 0.22,
      ),
      palette.trim,
      palette.tone + 0.04,
    );
    dressedBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(px, springY, zBack),
      [pierW + 0.24, 0.2, thick + 0.22],
      palette.trim,
      palette.tone + 0.04,
      0.02,
      0.1,
    );
    solids.push({
      at: [px, pierH * 0.5, zBack],
      half: [pierW * 0.55 + 0.25, pierH * 0.5, thick * 0.55],
      turn: 0,
    });
  }
  buildGothicRibs(spec, zBack, thick, collapsed);
}

/** Stacked coursed ashlar pier column. */
function buildPierStack(
  spec: AbbeySpec,
  x: number,
  z: number,
  w: number,
  h: number,
  d: number,
): void {
  const { paint, draw, palette, decay } = spec;
  const courses = Math.max(4, Math.round(h / 0.42));
  const ch = h / courses;
  for (let c = 0; c < courses; c++) {
    const pose = new Matrix4().makeTranslation(x, (c + 0.5) * ch, z);
    dressedBlock(
      paint,
      draw,
      pose,
      [w, ch - 0.015, d],
      c % 2 === 0 ? palette.main : palette.alt,
      palette.tone - 0.03 + wobble(draw, 0.08),
      0.025 + decay * 0.02,
      0.03,
    );
  }
}

/** Distance from `(0, oculusY)` along angle `a` to the enclosing two-centered Gothic arch rib. */
function gothicRayToArch(
  archSpan: number,
  springY: number,
  oculusY: number,
  a: number,
): number {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const side = dx >= 0 ? 1 : -1;
  const ox = side * archSpan * 0.5;
  const oy = oculusY - springY;
  const b = ox * dx + oy * dy;
  const c = ox * ox + oy * oy - archSpan * archSpan;
  return -b + Math.sqrt(Math.max(0, b * b - c));
}

/** Height of the enclosing two-centered Gothic arch rib at horizontal coordinate `x`. */
function gothicArchYAtX(archSpan: number, springY: number, x: number): number {
  const dx = Math.abs(x) + archSpan * 0.5;
  return springY + Math.sqrt(Math.max(0, archSpan * archSpan - dx * dx));
}

/** Carved Gothic rose oculus connected structurally to mullions and enclosing arch ribs. */
function buildRoseCrown(
  spec: AbbeySpec,
  zBack: number,
  mullionXs: readonly number[],
  oculusR: number,
  oculusY: number,
): void {
  const { paint, archSpan, springY, palette } = spec;
  const ring = torusOf(oculusR, 0.068, 7, 16).shifted(0, oculusY, zBack);
  paint.wood.add(ring, palette.trim, palette.tone + 0.06);
  for (let s = 0; s < 6; s++) {
    const a = (s / 6) * TAU;
    paint.wood.bar(
      [0, oculusY, zBack],
      [Math.cos(a) * oculusR, oculusY + Math.sin(a) * oculusR, zBack],
      [0.04, 0.05],
      palette.trim,
      palette.tone + 0.04,
    );
  }
  // Radial cusp/spandrel ribs anchoring the oculus ring solidly into the enclosing pointed arch.
  for (const a of [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI]) {
    const sOuter = gothicRayToArch(archSpan, springY, oculusY, a) + 0.05;
    const sInner = oculusR - 0.02;
    paint.wood.bar(
      [Math.cos(a) * sInner, oculusY + Math.sin(a) * sInner, zBack],
      [Math.cos(a) * sOuter, oculusY + Math.sin(a) * sOuter, zBack],
      [0.065, 0.09],
      palette.trim,
      palette.tone + 0.04,
    );
  }
  // Pointed lancet sub-arch shoulders bracing each mullion into the outer piers and oculus base.
  for (const mx of mullionXs) {
    const side = Math.sign(mx);
    const seatY = oculusY - Math.sqrt(Math.max(0, oculusR * oculusR - mx * mx));
    paint.wood.bar(
      [side * archSpan * 0.48, springY, zBack],
      [mx, seatY, zBack],
      [0.065, 0.085],
      palette.trim,
      palette.tone + 0.04,
    );
    paint.wood.bar(
      [mx, seatY - 0.04, zBack],
      [0, oculusY - oculusR + 0.02, zBack],
      [0.06, 0.08],
      palette.trim,
      palette.tone + 0.04,
    );
  }
}

/** Top height of one vertical mullion, seated cleanly into the rose ring or enclosing arch. */
function mullionTopY(
  spec: AbbeySpec,
  mx: number,
  oculusR: number,
  oculusY: number,
  hasRose: boolean,
): number {
  if (spec.age >= 3) return spec.springY * 0.82;
  if (hasRose) {
    return oculusY - Math.sqrt(Math.max(0, oculusR * oculusR - mx * mx)) + 0.04;
  }
  return gothicArchYAtX(spec.archSpan, spec.springY, mx) + 0.04;
}

/** Delicate Gothic stone mullion tracery and carved rose oculus inside the pointed arch. */
function buildTracery(spec: AbbeySpec, zBack: number): void {
  const { paint, draw, archSpan, springY, apexY, palette, age } = spec;
  const mullionXs = [-archSpan * 0.17, archSpan * 0.17];
  const oculusR = archSpan * 0.19;
  const oculusY = lerp(springY + 0.25, apexY - oculusR * 1.15, 0.55);
  const hasRose = age <= 2 && spec.traceryStyle === "rose";
  const sillY = 0.72;
  dressedBlock(
    paint,
    draw,
    new Matrix4().makeTranslation(0, sillY * 0.5, zBack),
    [archSpan * 0.98, sillY, 0.44],
    palette.main,
    palette.tone - 0.05,
    0.03,
    0.08,
  );
  for (const mx of mullionXs) {
    if (age >= 3 && draw() < 0.4) continue;
    const topY = mullionTopY(spec, mx, oculusR, oculusY, hasRose);
    paint.wood.add(
      cylinderOf(0.055, 0.065, topY - sillY, 8).shifted(
        mx,
        (sillY + topY) * 0.5,
        zBack,
      ),
      palette.trim,
      palette.tone + 0.04,
    );
  }
  if (age > 2) return;
  paint.wood.bar(
    [-archSpan * 0.48, lerp(sillY, springY, 0.55), zBack],
    [archSpan * 0.48, lerp(sillY, springY, 0.55), zBack],
    [0.09, 0.12],
    palette.trim,
    palette.tone + 0.03,
  );
  if (hasRose) {
    buildRoseCrown(spec, zBack, mullionXs, oculusR, oculusY);
    return;
  }
  paint.wood.add(
    cylinderOf(0.06, 0.07, apexY - sillY + 0.04, 8).shifted(
      0,
      (sillY + apexY + 0.04) * 0.5,
      zBack,
    ),
    palette.trim,
    palette.tone + 0.04,
  );
}

/** Broken clerestory nave side wall with pointed lancet arches & toothed ruin crest + low stub opposite wall. */
function buildClerestoryWalls(spec: AbbeySpec): void {
  const {
    paint,
    draw,
    width,
    depth,
    wallH,
    hand,
    palette,
    decay,
    age,
    solids,
  } = spec;
  const xTall = -hand * width * 0.47;
  const zBack = -depth * 0.34;
  const zFront = depth * 0.46;
  const wallLen = zFront - zBack;
  const bays = wallLen > 3.6 ? 3 : 2;
  const bayL = wallLen / bays;
  const collapsedFactor = age >= 4 ? 0.62 : 1;
  // Stepped broken clerestory piers & pointed lancet arches along the tall nave flank.
  for (let i = 0; i <= bays; i++) {
    const pz = zBack + i * bayL;
    const h = wallH * lerp(0.92, 0.46, i / bays) * collapsedFactor;
    buildPierStack(spec, xTall, pz, 0.52, h, 0.52);
    if (i < bays) {
      const midZ = pz + bayL * 0.5;
      // Low dwarf nave parapet under the lancet opening.
      dressedBlock(
        paint,
        draw,
        new Matrix4().makeTranslation(xTall, 0.36, midZ),
        [0.46, 0.72, bayL * 0.75],
        palette.main,
        palette.tone - 0.05,
        0.03,
        0.06,
      );
      // Pointed arcade lintel/arch intact on the taller back bays at age 0..2.
      if (i < bays - 1 && age <= 2) {
        const lintelY = wallH * lerp(0.76, 0.58, i / bays);
        for (const end of [-1, 1]) {
          paint.wood.bar(
            [xTall, lintelY - 0.36, midZ + end * bayL * 0.38],
            [xTall, lintelY + 0.12, midZ],
            [0.44, 0.24],
            palette.trim,
            palette.tone + 0.02,
          );
        }
        dressedBlock(
          paint,
          draw,
          new Matrix4().makeTranslation(xTall, lintelY + 0.38, midZ),
          [0.48, 0.46, bayL * 0.88],
          palette.main,
          palette.tone - 0.03,
          0.035,
          0.06,
        );
      }
    }
  }
  solids.push({
    at: [xTall, wallH * 0.35, (zBack + zFront) * 0.5],
    half: [0.32, wallH * 0.4, wallLen * 0.5],
    turn: 0,
  });
  // Opposite side: low romantic ruined stub wall framing the open courtyard.
  const xLow = hand * width * 0.47;
  for (let i = 0; i < 4; i++) {
    const sz = zBack + (i + 0.5) * (wallLen * 0.24);
    const sh = lerp(1.55, 0.42, i / 3) * (age >= 4 ? 0.65 : 1);
    dressedBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(xLow, sh * 0.5, sz),
      [0.5, sh, wallLen * 0.23],
      palette.main,
      palette.tone - 0.04 + wobble(draw, 0.07),
      0.035 + decay * 0.02,
      0.06,
    );
  }
  solids.push({
    at: [xLow, 0.65, zBack + wallLen * 0.42],
    half: [0.3, 0.7, wallLen * 0.42],
    turn: 0,
  });
}

/** Tended heritage stone sanctuary altar with warm shrine lantern (extinguishes at age 4). */
function buildShrine(spec: AbbeySpec): void {
  const { paint, draw, depth, palette, age, lamps, solids } = spec;
  const sz = -depth * 0.04;
  // Low carved sanctuary step + stone altar pedestal.
  dressedBlock(
    paint,
    draw,
    new Matrix4().makeTranslation(0, 0.16, sz),
    [1.35, 0.2, 0.92],
    palette.trim,
    palette.tone + 0.01,
    0.02,
    0.08,
  );
  const tilt = age >= 4 ? wobble(draw, 0.18) : 0;
  const altarPose = new Matrix4()
    .makeTranslation(0, 0.64, sz)
    .multiply(new Matrix4().makeRotationZ(tilt));
  dressedBlock(
    paint,
    draw,
    altarPose,
    [0.84, 0.76, 0.58],
    palette.main,
    palette.tone - 0.02,
    0.03,
    0.05,
  );
  dressedBlock(
    paint,
    draw,
    altarPose.clone().multiply(new Matrix4().makeTranslation(0, 0.42, 0)),
    [0.98, 0.12, 0.68],
    palette.trim,
    palette.tone + 0.05,
    0.02,
    0.1,
  );
  solids.push({ at: [0, 0.5, sz], half: [0.55, 0.55, 0.4], turn: 0 });
  // Iron sanctuary bracket & glowing shrine lantern built in the same altarPose tilt frame.
  paint.wood.bar(
    [0.28, 0.44, -0.1],
    [0.28, 1.24, -0.1],
    [0.04, 0.04],
    R.dark,
    0.08,
    altarPose,
  );
  paint.wood.bar(
    [0.28, 1.22, -0.1],
    [0, 1.22, 0],
    [0.035, 0.035],
    R.dark,
    0.08,
    altarPose,
  );
  hangingLantern(paint, draw, [0, 1.2, 0], 0.34, age, 7.2, lamps, altarPose);
}

const ROSE_CLUSTERS = [18, 12, 6, 0, 0] as const;

/** Lush layered ivy draping the Gothic piers and broken clerestory crest (clamped strictly to standing walls). */
function buildAbbeyIvy(spec: AbbeySpec, zBack: number): void {
  const { paint, draw, width, depth, wallH, apexY, decay, age } = spec;
  const ivyCount = Math.round(lerp(24, 34, decay));
  const archTop = age >= 4 ? wallH * 0.58 : apexY * 0.82;
  const collapsedFactor = age >= 4 ? 0.62 : 1;
  const zFront = depth * 0.46;
  for (let i = 0; i < ivyCount; i++) {
    const onArch = i % 2 === 0;
    const side = i % 4 < 2 ? -1 : 1;
    const zPos = lerp(zBack + 0.15, zFront - 0.15, draw());
    const frac = (zPos - zBack) / Math.max(0.5, zFront - zBack);
    const localSideH = Math.max(
      0.7,
      wallH * lerp(0.88, 0.44, frac) * collapsedFactor - 0.25,
    );
    const zOff = draw() < 0.72 ? 0.38 : -0.38;
    const xOff = draw() < 0.6 ? 0.27 : -0.27;
    const p: Vec3 = onArch
      ? [
          side * lerp(width * 0.3, width * 0.52, draw()),
          lerp(0.55, archTop, draw()),
          zBack + zOff,
        ]
      : [-spec.hand * width * 0.47 + xOff, lerp(0.4, localSideH, draw()), zPos];
    paint.part("civic/ivy", i % 6, civicIvy, {
      bag: "leaves",
      p,
      turn: onArch ? wobble(draw, 0.35) : Math.PI * 0.5 + wobble(draw, 0.35),
      size: lerp(0.46, 0.72, decay) * lerp(0.85, 1.2, draw()),
      full: lerp(0.78, 1, decay),
      row: draw() < 0.72 ? R.ivy : R.moss,
      tone: -0.05 + wobble(draw, 0.08),
    });
  }
}

/** Fallen collapsed masonry blocks and mossy nave weeds. */
function buildAbbeyRubble(spec: AbbeySpec, zBack: number): void {
  const { paint, draw, width, depth, palette, decay, age } = spec;
  const rubbleCount = Math.round(lerp(4, 18, decay));
  for (let i = 0; i < rubbleCount; i++) {
    const rx = wobble(draw, width * 0.92);
    const rz = lerp(zBack - 0.5, depth * 0.45, draw());
    const pose = new Matrix4()
      .makeTranslation(rx, 0.18 + draw() * 0.14, rz)
      .multiply(new Matrix4().makeRotationY(draw() * TAU))
      .multiply(new Matrix4().makeRotationZ(wobble(draw, 0.55)));
    dressedBlock(
      paint,
      draw,
      pose,
      [
        lerp(0.28, 0.58, draw()),
        lerp(0.18, 0.34, draw()),
        lerp(0.24, 0.46, draw()),
      ],
      draw() < 0.65 ? palette.main : palette.trim,
      palette.tone - 0.08 + wobble(draw, 0.08),
      0.06,
      0.06,
    );
  }
  const weedCount = Math.round(lerp(5, 18, decay));
  const useWeeds = age >= 3;
  const weedKey = useWeeds ? "civic/weeds" : "civic/moss";
  const weedPart = useWeeds ? civicWeeds : civicMoss;
  for (let i = 0; i < weedCount; i++) {
    paint.part(weedKey, i % 6, weedPart, {
      bag: "leaves",
      p: [wobble(draw, width * 0.96), 0.1, wobble(draw, depth * 0.9)],
      turn: draw() * TAU,
      size: lerp(0.26, 0.54, decay),
      full: lerp(0.5, 1, decay),
      row: draw() < 0.55 ? R.moss : R.lawn,
      tone: -0.09 + wobble(draw, 0.08),
    });
  }
}

/** Painterly layered ivy, wild roses (age 0..2), and collapsed mossy rubble (age 3..4). */
function buildFoliageAndRubble(spec: AbbeySpec): void {
  const { paint, draw, width, archSpan, depth, wallH, roseRow, age } = spec;
  const zBack = -depth * 0.34;
  buildAbbeyIvy(spec, zBack);
  const roseClusters = ROSE_CLUSTERS[age];
  for (let i = 0; i < roseClusters; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    paint.part("civic/wall-roses", i % 6, civicWallRoses, {
      bag: "bloom",
      p: [
        side * lerp(archSpan * 0.5 + 0.16, width * 0.46, draw()),
        lerp(0.55, wallH * 0.7, draw()),
        zBack + 0.36,
      ],
      turn: wobble(draw, 0.22),
      size: lerp(0.42, 0.62, draw()),
      row: draw() < 0.75 ? roseRow : R.daisy,
      tone: 0.06,
    });
  }
  buildAbbeyRubble(spec, zBack);
}

/** Builds an evocative Gothic Ruined Abbey transitioning from tended shrine ruin to collapsed rubble. */
export function abbey(asked: AbbeyAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const { draw } = civicStream(rand, "abbey");
  const { palette } = resolveStone(asked.stone, draw);
  const width = byWeight([4.4, 4.95, 5.5, 6.15, 6.8], weight);
  const depth = byWeight([3.7, 4.1, 4.55, 5.0, 5.5], weight);
  const archSpan = width * 0.56;
  const springY = byWeight([2.65, 2.95, 3.3, 3.68, 4.05], weight);
  const apexY = springY + archSpan * 0.866;
  const wallH = springY + byWeight([1.3, 1.55, 1.8, 2.05, 2.3], weight);
  const hand: -1 | 1 = draw() < 0.5 ? 1 : -1;
  const traceryStyle = draw() < 0.58 ? "rose" : "lancet";
  const paint = new Paint(parts);
  const solids: (Post | Block)[] = [];
  const lamps: Lamp[] = [];
  const spec: AbbeySpec = {
    paint,
    draw,
    width,
    depth,
    wallH,
    archSpan,
    springY,
    apexY,
    hand,
    traceryStyle,
    palette,
    roseRow: oneOf([R.rose, R.coral, R.blossom], draw),
    decay: CIVIC_DECAY[age],
    age,
    solids,
    lamps,
  };
  buildNaveFloor(spec);
  buildGothicArch(spec);
  buildClerestoryWalls(spec);
  buildShrine(spec);
  buildFoliageAndRubble(spec);
  return finalizeCivic(paint, solids, lamps, weight, depth * 0.5 + 1.8);
}
