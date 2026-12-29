// Working Greenhouse: dressed-stone dwarf wall (sink: 1.2), repeating curved
// `glass-arch` bays forming a vaulted Victorian glasshouse with iron
// ridge cresting & finial, timber entry vestibule, potted botanical beds &
// layered climbing greenery visible inside, and warm golden night glow. At age 4
// panes shatter, wild weeds & layered vines burst through broken roof ribs, and
// interior lamps extinguish.

import { TAU, type Vec3, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, coneOf, cylinderOf, planeOf, sphereOf } from "../bodies.ts";
import type { Age, Form } from "../form.ts";
import { frameAt, within } from "../home/space.ts";
import { SIDES } from "../home/volumes.ts";
import { footBeds } from "../landmark/beds.ts";
import { block, ring } from "../landmark/courses.ts";
import { rubble, steps } from "../landmark/ground.ts";
import { flatOf } from "../landmark/sheet.ts";
import { type Site, at5, range } from "../landmark/site.ts";
import { raise } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Parts } from "../paint/paint.ts";
import { glassArch, lanternPost, mountPart } from "../parts/index.ts";
import { Surface, gridOf } from "../surface.ts";
import type { Matrix4 } from "../three.ts";
import {
  type BuildingAsked,
  finishBuilding,
  leafySpray,
  openBuilding,
  placeBotanicalCluster,
  scatterBaseWeeds,
} from "./common.ts";
import { addStoneChimneyStack, pickBuildingDefaults } from "./kit.ts";

export interface GreenhouseAsked extends BuildingAsked {
  /** Rib material for the conservatory arches. */
  readonly frame?: "iron" | "timber";
}

type GreenhouseRoof = "vault" | "gable" | "clerestory";
const GREENHOUSE_ROOFS: readonly GreenhouseRoof[] = [
  "vault",
  "gable",
  "clerestory",
];

class GreenhouseBuilder {
  readonly #site: Site;
  readonly #seed: number;
  readonly #w: number;
  readonly #l: number;
  readonly #bays: number;
  readonly #wallH: number;
  readonly #sillH: number;
  readonly #vaultR: number;
  readonly #frameKind: "iron" | "timber";
  readonly #ribRow: number;
  readonly #roofStyle: GreenhouseRoof;
  readonly #chimneySide: -1 | 1;
  readonly #hasColdFrameWing: boolean;

  constructor(
    site: Site,
    draw: Draw,
    seed: number,
    frameKind: "iron" | "timber" | undefined,
  ) {
    const { rank, isSlender } = site;
    this.#site = site;
    this.#seed = seed;
    this.#bays = at5([2, 3, 4, 5, 6], rank);
    this.#w =
      at5([3.4, 4.0, 4.6, 5.2, 5.8], rank) *
      (isSlender ? 0.9 : 1.07) *
      range(draw, 0.94, 1.06);
    this.#l = this.#bays * at5([1.85, 1.9, 1.95, 2.0, 2.05], rank);
    this.#sillH = 0.72 + rank * 0.04;
    this.#wallH =
      at5([2.45, 2.7, 2.95, 3.25, 3.55], rank) * (isSlender ? 1.06 : 0.95);
    this.#vaultR = this.#w * 0.5;
    this.#frameKind = frameKind ?? (draw() < 0.52 ? "iron" : "timber");
    this.#ribRow = this.#frameKind === "iron" ? R.dark : R.timber;
    this.#roofStyle = oneOf(GREENHOUSE_ROOFS, draw);
    this.#chimneySide = draw() < 0.5 ? -1 : 1;
    this.#hasColdFrameWing = draw() < 0.72;
  }

  get #crownY(): number {
    if (this.#roofStyle === "gable") return this.#wallH + this.#vaultR * 1.02;
    return this.#wallH + this.#vaultR * 0.84;
  }

  get #lanternPeakY(): number {
    const lw = this.#w * 0.34;
    return this.#crownY - 0.04 + 0.62 + lw * 0.36;
  }

  #gableY(x: number): number {
    return this.#wallH + (1 - Math.abs(x) / this.#vaultR) * this.#vaultR * 1.02;
  }

  /** Z-spans for the clerestory monitor (split cleanly around any central atrium). */
  #clerestorySpans(): readonly (readonly [number, number])[] {
    const halfLantern = this.#l * 0.36;
    if (this.#site.rank < 3) return [[-halfLantern, halfLantern]];
    const atriumR = this.#w * 0.36;
    const edge = atriumR * 0.94;
    if (halfLantern <= edge + 0.45) return [];
    return [
      [-halfLantern, -edge],
      [edge, halfLantern],
    ];
  }

  get #age(): Age {
    return (4 - this.#site.care) as Age;
  }

  build(): number {
    const site = this.#site;
    this.#dwarfWall();
    this.#sideGlassArches();
    this.#endGables();
    this.#vaultedRoof();
    if (this.#roofStyle === "clerestory") this.#clerestoryLantern();
    if (site.rank >= 3) this.#centralAtrium();
    this.#boilerChimney();
    if (this.#hasColdFrameWing) this.#coldFrameWing();
    this.#entryVestibule();
    this.#interiorBotanicals();
    this.#exteriorGarden();
    site.solids.push({
      at: [0, this.#crownY * 0.45, 0],
      half: [this.#w * 0.54, this.#crownY * 0.45, this.#l * 0.54],
      turn: 0,
    });
    return this.#l * 0.5 + 3.4;
  }

  /** Raised glass clerestory ridge monitor seated squarely on the barrel vault with closed gable ends. */
  #clerestoryLantern(): void {
    for (const [z0, z1] of this.#clerestorySpans()) {
      this.#clerestorySpan(z0, z1);
    }
  }

  #clerestorySpan(zStart: number, zEnd: number): void {
    const site = this.#site;
    const lw = this.#w * 0.34;
    const lh = 0.62;
    const halfW = lw * 0.5;
    const yBase =
      this.#wallH +
      this.#vaultR *
        0.84 *
        Math.sqrt(Math.max(0.1, 1 - (halfW / this.#vaultR) ** 2)) -
      0.06;
    const y0 = this.#crownY - 0.04;
    const yTop = y0 + lh;
    const peakY = yTop + lw * 0.36;
    const len = zEnd - zStart;
    const zMid = (zStart + zEnd) * 0.5;
    const j = site.joiner();
    const posts = Math.max(3, Math.round(len / 1.4) + 1);
    for (const sx of SIDES) {
      for (let i = 0; i < posts; i++) {
        const z = lerp(zStart, zEnd, i / (posts - 1));
        j.bar(
          [sx * halfW, yBase, z],
          [sx * halfW, yTop, z],
          0.06,
          this.#ribRow,
          0.04,
        );
      }
      j.bar(
        [sx * halfW, yTop, zStart],
        [sx * halfW, yTop, zEnd],
        0.065,
        this.#ribRow,
        0.04,
      );
      j.bar(
        [sx * halfW, y0, zStart],
        [sx * halfW, y0, zEnd],
        0.055,
        this.#ribRow,
        0.04,
      );
      if (!site.isRuined) {
        const pane = planeOf(len * 0.96, lh, 2, 2)
          .turnedY((sx * Math.PI) / 2)
          .shifted(sx * halfW * 0.96, y0 + lh * 0.5, zMid);
        site.paint.wood.add(pane, R.glass, 0.02);
      }
      const cap = gridOf(
        (u, v) => [
          sx * lerp(0, lw * 0.6, u),
          lerp(peakY, yTop - 0.04, u),
          lerp(zStart - 0.06, zEnd + 0.06, sx > 0 ? 1 - v : v),
        ],
        2,
        2,
      );
      site.paint.washes.push({
        mesh: cap,
        row: site.isRuined ? R.slate : R.mist,
        shift: site.isRuined ? -0.14 : 0.02,
        patch: 1.0,
        rough: 0.05,
        cast: false,
      });
    }
    j.bar(
      [0, peakY, zStart - 0.06],
      [0, peakY, zEnd + 0.06],
      0.065,
      this.#ribRow,
      0.04,
    );
    this.#clerestoryGableEnd(zStart, -1, halfW, y0, yTop, peakY);
    this.#clerestoryGableEnd(zEnd, 1, halfW, y0, yTop, peakY);
  }

  /** Closes one gable end of a clerestory lantern span with framing and glazing. */
  #clerestoryGableEnd(
    z: number,
    zSign: -1 | 1,
    halfW: number,
    y0: number,
    yTop: number,
    peakY: number,
  ): void {
    const site = this.#site;
    const j = site.joiner();
    j.bar([-halfW, y0, z], [halfW, y0, z], 0.055, this.#ribRow, 0.04);
    j.bar([-halfW, yTop, z], [halfW, yTop, z], 0.055, this.#ribRow, 0.04);
    j.bar([0, y0, z], [0, peakY, z], 0.045, this.#ribRow, 0.05);
    for (const sx of SIDES) {
      j.bar([sx * halfW, yTop, z], [0, peakY, z], 0.06, this.#ribRow, 0.04);
    }
    if (site.isRuined) return;
    const rect = planeOf(halfW * 1.92, yTop - y0, 2, 2)
      .turnedY(zSign > 0 ? 0 : Math.PI)
      .shifted(0, (y0 + yTop) * 0.5, z - zSign * 0.015);
    site.paint.wood.add(rect, R.glass, 0.02);
    const tri = Surface.of(
      [
        [-halfW * 0.96, yTop, z - zSign * 0.015],
        [halfW * 0.96, yTop, z - zSign * 0.015],
        [0, peakY - 0.02, z - zSign * 0.015],
      ],
      zSign > 0 ? [0, 1, 2] : [0, 2, 1],
    );
    site.paint.wood.add(tri, R.mist, 0.02);
  }

  /** Stepped stone conservatory stove chimney rising cleanly beside one rear corner. */
  #boilerChimney(): void {
    const sx = this.#chimneySide;
    const cx = sx * (this.#w * 0.5 + 0.42);
    const cz = -this.#l * 0.32;
    const roofTop =
      this.#roofStyle === "clerestory" ? this.#lanternPeakY : this.#crownY;
    addStoneChimneyStack(this.#site, frameAt(cx, 0, cz, 0), {
      width: 0.72,
      topY: roofTop + 1.05,
      pots: 1,
      seed: this.#seed + 820,
      hasBreast: true,
    });
    this.#site.solids.push({
      at: [cx, 1.2, cz],
      half: [0.58, 1.4, 0.58],
      turn: 0,
    });
  }

  /** Glazed stone-walled cold-frame propagating wing tucked along the sunny flank. */
  #coldFrameWing(): void {
    const site = this.#site;
    const sx = -this.#chimneySide;
    const cw = 1.25;
    const cl = Math.min(3.6, this.#l * 0.58);
    const cx = sx * (this.#w * 0.5 + cw * 0.5 + 0.06);
    const j = site.joiner();
    j.box(
      [cx, -0.32, 0.15],
      [cw + 0.14, 1.42, cl + 0.14],
      site.hue.main,
      -0.06,
    );
    const lid = gridOf(
      (u, v) => [
        cx + sx * lerp(-cw * 0.52, cw * 0.52, u),
        lerp(0.92, 0.44, u),
        0.15 + lerp(-cl * 0.5, cl * 0.5, sx > 0 ? 1 - v : v),
      ],
      2,
      3,
    );
    site.paint.washes.push({
      mesh: lid,
      row: site.isRuined ? R.slate : R.mist,
      shift: site.isRuined ? -0.16 : 0.04,
      patch: 0.8,
      rough: 0.05,
      cast: false,
    });
    for (let i = 0; i <= 3; i++) {
      const z = 0.15 + lerp(-cl * 0.48, cl * 0.48, i / 3);
      j.bar(
        [cx - sx * cw * 0.5, 0.94, z],
        [cx + sx * cw * 0.52, 0.46, z],
        0.045,
        this.#ribRow,
        0.04,
      );
    }
    site.solids.push({
      at: [cx, 0.48, 0.15],
      half: [cw * 0.52, 0.52, cl * 0.52],
      turn: 0,
    });
  }

  /** Dressed-stone dwarf wall grounded to y = -1.4 (sink: 1.2) with pale coping sill. */
  #dwarfWall(): void {
    const site = this.#site;
    const [w, l, sh] = [this.#w, this.#l, this.#sillH];
    // Solid sub-grade stone foundation skirt + warm interior flagstone floor.
    site
      .joiner()
      .box([0, -0.7, 0], [w + 0.34, 1.44, l + 0.34], site.hue.main, -0.14);
    site.joiner().box([0, 0.05, 0], [w - 0.16, 0.12, l - 0.16], R.earth, -0.06);

    const faces: readonly (readonly [Matrix4, number, number])[] = [
      [frameAt(0, 0, l * 0.5, 0), w, 0],
      [frameAt(0, 0, -l * 0.5, Math.PI), w, 1],
      [frameAt(w * 0.5, 0, 0, Math.PI / 2), l, 2],
      [frameAt(-w * 0.5, 0, 0, -Math.PI / 2), l, 3],
    ];
    for (const [frame, wide, k] of faces) {
      const sheet = flatOf(frame, wide, -1.35, sh, this.#seed + k * 7);
      const openings =
        k === 0
          ? [
              {
                t: 0.5,
                v: 0,
                w: 1.4,
                h: sh + 0.2,
                isArched: false,
                kind: "bare" as const,
              },
            ]
          : [];
      raise(site, sheet, this.#seed + 20 + k * 5, {
        openings,
        thick: 0.32,
        hasInside: true,
        isClean: true,
        skin: "stone",
        ivy: k === 0 && !site.isRuined ? 0.08 : 0.24 + 0.38 * site.wild,
        course: 0.24,
        long: 0.52,
        cell: 0.28,
        foot: 0.8,
      });
      ring(site, sheet, sh + 0.04, {
        h: 0.13,
        out: 0.1,
        deep: 0.42,
        seed: this.#seed + 40 + k,
        row: R.bone,
        tone: 0.04,
        gone: site.decay * 0.16,
        from: k === 0 ? 0.02 : 0,
        till: k === 0 ? 0.34 : 1,
      });
      if (k === 0) {
        ring(site, sheet, sh + 0.04, {
          h: 0.13,
          out: 0.1,
          deep: 0.42,
          seed: this.#seed + 55,
          row: R.bone,
          tone: 0.04,
          gone: site.decay * 0.16,
          from: 0.66,
          till: 0.98,
        });
      }
    }
  }

  /** Mounts repeating curved `glass-arch` bays along both long flanks. */
  #sideGlassArches(): void {
    const site = this.#site;
    const bayLen = this.#l / this.#bays;
    const archH = this.#wallH - this.#sillH + 0.48;
    for (const side of SIDES) {
      for (let i = 0; i < this.#bays; i++) {
        const z = lerp(-this.#l * 0.5, this.#l * 0.5, (i + 0.5) / this.#bays);
        const archForm = glassArch(
          {
            age: this.#age,
            seed: this.#seed + 100 + i * 13 + (side > 0 ? 50 : 0),
            width: bayLen * 0.94,
            height: archH,
            depth: 0.16,
            bays: 2,
            frame: this.#frameKind,
            // Interior lamps are placed cleanly in #interiorBotanicals so lamps stay balanced.
            lit: false,
          },
          site.parts,
        );
        mountPart(
          { paint: site.paint, parts: site.parts },
          archForm,
          [side * (this.#w * 0.5 - 0.02), this.#sillH - 0.32, z],
          (side * Math.PI) / 2,
        );
      }
    }
  }

  /** Glazed arched or pitched front & back gable ends matching the active roof profile. */
  #endGables(): void {
    const site = this.#site;
    const [w, l, sh, wh, vr] = [
      this.#w,
      this.#l,
      this.#sillH,
      this.#wallH,
      this.#vaultR,
    ];
    for (const sz of SIDES) {
      const z = sz * (l * 0.5);
      if (sz < 0) {
        if (this.#roofStyle === "gable") {
          this.#backGableWall(z);
          continue;
        }
        const backArch = glassArch(
          {
            age: this.#age,
            seed: this.#seed + 181,
            width: w * 0.94,
            height: wh - sh + vr * 0.84,
            depth: 0.18,
            bays: Math.max(3, Math.round(w / 1.15)),
            frame: this.#frameKind,
            lit: false,
          },
          site.parts,
        );
        mountPart(
          { paint: site.paint, parts: site.parts },
          backArch,
          [0, sh - 0.32, z],
          Math.PI,
        );
      } else {
        this.#frontGlazedEnd(z);
      }
    }
  }

  /** Full-width pitched gable rear glazing wall closing the triangular peak at `wh + 1.02 * vr`. */
  #backGableWall(z: number): void {
    const site = this.#site;
    const draw = drawsFrom(this.#seed + 187);
    const [w, sh, wh] = [this.#w, this.#sillH, this.#wallH];
    const halfW = w * 0.5;
    const j = site.joiner(frameAt(0, 0, z, 0));
    const vBays = Math.max(4, Math.round(w / 0.85));
    const hBays = Math.max(2, Math.round((wh - sh) / 0.62));
    for (let i = 0; i <= vBays; i++) {
      const mx = lerp(-halfW, halfW, i / vBays);
      const thick = i === 0 || i === vBays ? 0.09 : 0.045;
      j.bar([mx, sh, 0], [mx, wh, 0], thick, this.#ribRow, 0.05);
    }
    for (let k = 0; k <= hBays; k++) {
      const my = lerp(sh, wh, k / hBays);
      const thick = k === 0 || k === hBays ? 0.075 : 0.038;
      j.bar([-halfW, my, 0], [halfW, my, 0], thick, this.#ribRow, 0.05);
    }
    if (!site.isRuined) {
      const pane = planeOf(w * 0.96, wh - sh - 0.06, 4, 3)
        .turnedY(Math.PI)
        .shifted(0, (sh + wh) * 0.5, z + 0.02);
      this.#glazePane(pane, draw, 0.01);
    }
    this.#gableEndTriangle(z, -1, draw);
  }

  /** Pitched triangular gable end framing, mullions, and glazing reaching `wh + 1.02 * vr`. */
  #gableEndTriangle(z: number, zSign: -1 | 1, draw: Draw): void {
    const site = this.#site;
    const [wh, vr] = [this.#wallH, this.#vaultR];
    const peakY = wh + vr * 1.02;
    const j = site.joiner(frameAt(0, 0, z, 0));
    j.bar([-vr, wh, 0], [vr, wh, 0], 0.08, this.#ribRow, 0.04);
    for (const sx of SIDES) {
      j.bar([sx * vr, wh, 0], [0, peakY, 0], 0.09, this.#ribRow, 0.04);
    }
    for (let i = 1; i < 6; i++) {
      const mx = lerp(-vr, vr, i / 6);
      j.bar(
        [mx, wh, 0.015 * zSign],
        [mx, this.#gableY(mx), 0.015 * zSign],
        0.045,
        this.#ribRow,
        0.06,
      );
    }
    const zGlass = z - 0.02 * zSign;
    if (site.isRuined) {
      for (const sx of SIDES) {
        const midX = sx * vr * lerp(0.45, 0.68, draw());
        const shard = Surface.of(
          [
            [sx * vr * 0.96, wh + 0.02, zGlass],
            [midX, this.#gableY(midX) - 0.02, zGlass],
            [sx * vr * lerp(0.52, 0.76, draw()), wh + 0.02, zGlass],
          ],
          [0, 1, 2, 0, 2, 1],
        );
        site.paint.wood.add(shard, R.slate, -0.14 + wobble(draw, 0.06));
      }
      return;
    }
    const tri = Surface.of(
      [
        [-vr * 0.97, wh, zGlass],
        [vr * 0.97, wh, zGlass],
        [0, peakY - 0.01, zGlass],
      ],
      zSign > 0 ? [0, 1, 2] : [0, 2, 1],
    );
    site.paint.wood.add(tri, R.mist, 0.04);
  }

  #frontGlazedEnd(z: number): void {
    const draw = drawsFrom(this.#seed + 193);
    if (this.#roofStyle === "gable") {
      this.#gableEndTriangle(z, 1, draw);
      this.#frontSidelights(z, draw);
      return;
    }
    const [wh, vr] = [this.#wallH, this.#vaultR];
    const j = this.#site.joiner(frameAt(0, 0, z, 0));
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI;
      const a1 = ((i + 1) / 16) * Math.PI;
      j.bar(
        [Math.cos(a0) * vr, wh + Math.sin(a0) * vr * 0.84, 0],
        [Math.cos(a1) * vr, wh + Math.sin(a1) * vr * 0.84, 0],
        0.09,
        this.#ribRow,
        0.04,
      );
    }
    this.#frontFanlight(z, draw);
    this.#frontSidelights(z, draw);
  }

  #frontFanlight(z: number, draw: Draw): void {
    const site = this.#site;
    const [wh, vr] = [this.#wallH, this.#vaultR];
    const j = site.joiner(frameAt(0, 0, z, 0));
    const pts: Vec3[] = [[0, wh, 0]];
    const idx: number[] = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI;
      pts.push([Math.cos(a) * vr * 0.96, wh + Math.sin(a) * vr * 0.8, 0]);
      if (i > 0) idx.push(0, i, i + 1);
      if (i > 0 && i < 14 && i % 2 === 0) {
        j.bar(
          [0, wh, 0.02],
          [Math.cos(a) * vr * 0.98, wh + Math.sin(a) * vr * 0.82, 0.02],
          0.045,
          this.#ribRow,
          0.06,
        );
      }
    }
    if (site.isRuined) {
      this.#fanlightShards(z, draw);
      return;
    }
    // Moonlit reflective glass ramp keeps the upper arch cool at night while lower bays glow.
    site.paint.wood.add(
      Surface.of(pts, idx).shifted(0, 0, z - 0.02),
      R.mist,
      0.04,
    );
  }

  #fanlightShards(z: number, draw: Draw): void {
    const [wh, vr] = [this.#wallH, this.#vaultR];
    for (let i = 0; i < 4; i++) {
      const a0 = lerp(0.08, Math.PI - 0.34, i / 3);
      const a1 = a0 + lerp(0.16, 0.28, draw());
      const inner = lerp(0.54, 0.72, draw());
      const shard = Surface.of(
        [
          [Math.cos(a0) * vr * 0.95, wh + Math.sin(a0) * vr * 0.79, z - 0.02],
          [Math.cos(a1) * vr * 0.95, wh + Math.sin(a1) * vr * 0.79, z - 0.02],
          [
            Math.cos((a0 + a1) * 0.5) * vr * inner,
            wh + Math.sin((a0 + a1) * 0.5) * vr * inner * 0.82,
            z - 0.02,
          ],
        ],
        [0, 1, 2],
      );
      this.#site.paint.wood.add(shard, R.slate, -0.14 + wobble(draw, 0.06));
    }
  }

  /** Adds a translucent conservatory glass wash matching the upper fanlight and vault. */
  #glazePane(mesh: Surface, draw: Draw, shift = 0): void {
    this.#site.paint.washes.push({
      mesh,
      row: R.mist,
      second: {
        row: R.blue,
        mix: Array.from({ length: mesh.count }, (_, idx) =>
          lerp(0.24, 0.58, (idx % 4) / 3),
        ),
      },
      shift: shift + wobble(draw, 0.04),
      patch: 1.0,
      rough: 0.06,
      cast: false,
    });
  }

  #frontSidelights(z: number, draw: Draw): void {
    const site = this.#site;
    const [w, sh, wh] = [this.#w, this.#sillH, this.#wallH];
    const j = site.joiner(frameAt(0, 0, z, 0));
    const sideW = Math.max(0.55, (w - 1.55) * 0.5);
    const vBays = Math.max(2, Math.round(sideW / 0.55));
    const hBays = Math.max(2, Math.round((wh - sh) / 0.62));
    for (const sx of SIDES) {
      const xOuter = sx * (w * 0.5);
      const xInner = sx * (w * 0.5 - sideW);
      const cx = (xOuter + xInner) * 0.5;
      // Outer corner post, inner jamb, top header & sill bar framing the sidelight.
      j.bar([xOuter, sh, 0], [xOuter, wh, 0], 0.09, this.#ribRow, 0.04);
      j.bar([xInner, sh, 0], [xInner, wh, 0], 0.075, this.#ribRow, 0.04);
      j.bar([xInner, wh, 0], [xOuter, wh, 0], 0.075, this.#ribRow, 0.04);
      j.bar(
        [xInner, sh + 0.03, 0],
        [xOuter, sh + 0.03, 0],
        0.055,
        this.#ribRow,
        0.05,
      );
      // Clean vertical & horizontal glazing mullions.
      for (let i = 1; i < vBays; i++) {
        const mx = lerp(xInner, xOuter, i / vBays);
        j.bar([mx, sh, 0.01], [mx, wh, 0.01], 0.04, this.#ribRow, 0.06);
      }
      for (let k = 1; k < hBays; k++) {
        const my = lerp(sh, wh, k / hBays);
        j.bar(
          [xInner, my, 0.01],
          [xOuter, my, 0.01],
          0.036,
          this.#ribRow,
          0.05,
        );
      }
      if (site.isRuined) {
        // Jagged corner glass shards instead of a flat intact vertical slab.
        const shard = Surface.of(
          [
            [sx * (w * 0.5 - 0.04), sh + 0.04, z - 0.02],
            [
              sx * (w * 0.5 - 0.04),
              sh + (wh - sh) * lerp(0.32, 0.55, draw()),
              z - 0.02,
            ],
            [
              sx * (w * 0.5 - sideW * lerp(0.42, 0.72, draw())),
              sh + 0.04,
              z - 0.02,
            ],
          ],
          sx > 0 ? [0, 2, 1] : [0, 1, 2],
        );
        site.paint.wood.add(shard, R.slate, -0.14);
        continue;
      }
      const pane = planeOf(sideW * 0.94, wh - sh - 0.06, 2, 3).shifted(
        cx,
        (sh + wh) * 0.5,
        z - 0.02,
      );
      this.#glazePane(pane, draw, 0.01);
    }
  }

  /** Curved barrel-vault roof ribs, purlins, glazed roof panels & iron ridge cresting. */
  #vaultedRoof(): void {
    const site = this.#site;
    const draw = drawsFrom(this.#seed + 221);
    const [l, wh, vr] = [this.#l, this.#wallH, this.#vaultR];
    const j = site.joiner();
    const archPoint = (a: number, z: number): Vec3 => {
      if (this.#roofStyle === "gable") {
        const u = a / Math.PI;
        const x = lerp(vr, -vr, u);
        const y = wh + (1 - Math.abs(u * 2 - 1)) * vr * 1.02;
        return [x, y, z];
      }
      return [Math.cos(a) * vr, wh + Math.sin(a) * vr * 0.84, z];
    };
    // Curved structural ribs between every bay.
    for (let b = 0; b <= this.#bays; b++) {
      const z = lerp(-l * 0.5, l * 0.5, b / this.#bays);
      for (let i = 0; i < 12; i++) {
        const a0 = (i / 12) * Math.PI;
        const a1 = ((i + 1) / 12) * Math.PI;
        j.bar(archPoint(a0, z), archPoint(a1, z), 0.075, this.#ribRow, 0.05);
      }
    }
    // Longitudinal iron purlins & eaves cornice.
    for (const frac of [0, 0.22, 0.44, 0.5, 0.56, 0.78, 1]) {
      const p0 = archPoint(frac * Math.PI, -l * 0.5 - 0.06);
      const p1 = archPoint(frac * Math.PI, l * 0.5 + 0.06);
      const thick = frac === 0 || frac === 0.5 || frac === 1 ? 0.095 : 0.055;
      j.bar(p0, p1, thick, this.#ribRow, 0.05);
    }
    // Vaulted glass panels (with missing/shattered bays at age 4).
    this.#vaultGlazing(draw, archPoint);
    this.#ridgeCresting();
  }

  #vaultGlazing(draw: Draw, archPoint: (a: number, z: number) => Vec3): void {
    const site = this.#site;
    const l = this.#l;
    const breakRate = site.isRuined ? 0.54 : site.decay * 0.28;
    for (let b = 0; b < this.#bays; b++) {
      const z0 = lerp(-l * 0.5, l * 0.5, b / this.#bays) + 0.04;
      const z1 = lerp(-l * 0.5, l * 0.5, (b + 1) / this.#bays) - 0.04;
      for (let seg = 0; seg < 6; seg++) {
        this.#vaultPane(b, seg, z0, z1, breakRate, draw, archPoint);
      }
    }
  }

  #vaultPane(
    b: number,
    seg: number,
    z0: number,
    z1: number,
    breakRate: number,
    draw: Draw,
    archPoint: (a: number, z: number) => Vec3,
  ): void {
    const site = this.#site;
    const a0 = (seg / 6) * Math.PI + 0.03;
    const a1 = ((seg + 1) / 6) * Math.PI - 0.03;
    if (draw() < breakRate) {
      if (site.isDerelict) {
        this.#burstingVine(
          archPoint((a0 + a1) * 0.5, (z0 + z1) * 0.5),
          draw,
          b * 6 + seg,
        );
      }
      return;
    }
    const mesh = gridOf(
      (u, v) => archPoint(lerp(a1, a0, u), lerp(z0, z1, v)),
      3,
      3,
    );
    const isDull =
      site.isRuined || (site.decay > 0.3 && draw() < site.decay * 0.45);
    // Cool reflective glass wash (R.mist / R.blue) keeps the vault moonlit at night
    // while lower side glass-arch bays and interior lamps provide restrained warm glow.
    site.paint.washes.push({
      mesh,
      row: isDull ? R.slate : R.mist,
      ...(isDull
        ? {}
        : {
            second: {
              row: R.blue,
              mix: Array.from({ length: mesh.count }, (_, idx) =>
                lerp(0.25, 0.65, (idx % 4) / 3),
              ),
            },
          }),
      shift: isDull ? -0.14 : -0.02 + wobble(draw, 0.06),
      patch: 1.2,
      rough: 0.06,
      cast: false,
    });
    if (!isDull && draw() < 0.72) {
      this.#glassFoliageShadow(
        seg,
        archPoint((a0 + a1) * 0.5, (z0 + z1) * 0.5),
        (a0 + a1) * 0.5,
        draw,
      );
    }
  }

  #glassFoliageShadow(seg: number, mid: Vec3, angle: number, draw: Draw): void {
    if (seg < 1 || seg > 4) return;
    this.#site.paint.bags.leaves.add({
      p: [mid[0] * 0.98, mid[1] + 0.02, mid[2]],
      n: [Math.cos(angle), Math.sin(angle), 0],
      dir: [wobble(draw, 0.6), 0.7, wobble(draw, 0.6)],
      w: lerp(0.28, 0.52, draw()),
      h: lerp(0.2, 0.36, draw()),
      mark: oneOf([MARK.leaves, MARK.birch, MARK.ragged], draw),
      row: draw() < 0.65 ? R.woods : R.deep,
      tone: -0.06 + wobble(draw, 0.08),
      face: 0.15,
      lift: 0.015,
      seed: draw(),
    });
  }

  /** Layered overlapping vines bursting straight out of a shattered roof pane (NO spheres). */
  #burstingVine(at: Vec3, draw: Draw, idx: number): void {
    const site = this.#site;
    const sprays = site.isRuined ? 3 : 2;
    for (let k = 0; k < sprays; k++) {
      site.paint.part("buildings-a/leaf-spray", (idx + k) % 8, leafySpray, {
        bag: "leaves",
        p: [
          at[0] + wobble(draw, 0.42),
          at[1] + lerp(0.05, 0.58, draw()),
          at[2] + wobble(draw, 0.42),
        ],
        turn: draw() * TAU,
        size: lerp(0.55, 0.95, draw()),
        row: k === 0 ? R.ivy : R.leaf,
        tone: -0.06 + wobble(draw, 0.12),
      });
    }
  }

  /** Ornate iron ridge cresting and twin end finials crowning clear roof & lantern ridges without clipping. */
  #ridgeCresting(): void {
    const site = this.#site;
    const draw = drawsFrom(this.#seed + 251);
    const halfL = this.#l * 0.5;
    const finialRow = site.isRuined ? R.rust : R.gold;
    const hasAtrium = site.rank >= 3;
    const atriumClear = hasAtrium ? this.#w * 0.36 + 0.14 : 0;
    if (this.#roofStyle === "clerestory") {
      const halfLantern = this.#l * 0.36 + 0.1;
      const clearZ = Math.max(halfLantern, atriumClear);
      if (halfL > clearZ + 0.25) {
        this.#drawCrestRun(
          -halfL,
          -clearZ,
          this.#crownY,
          true,
          false,
          finialRow,
          draw,
        );
        this.#drawCrestRun(
          clearZ,
          halfL,
          this.#crownY,
          false,
          true,
          finialRow,
          draw,
        );
      }
      for (const [z0, z1] of this.#clerestorySpans()) {
        this.#drawCrestRun(
          z0,
          z1,
          this.#lanternPeakY,
          false,
          false,
          finialRow,
          draw,
        );
      }
      return;
    }
    if (hasAtrium && halfL > atriumClear + 0.25) {
      this.#drawCrestRun(
        -halfL,
        -atriumClear,
        this.#crownY,
        true,
        false,
        finialRow,
        draw,
      );
      this.#drawCrestRun(
        atriumClear,
        halfL,
        this.#crownY,
        false,
        true,
        finialRow,
        draw,
      );
      return;
    }
    this.#drawCrestRun(
      -halfL,
      halfL,
      this.#crownY,
      true,
      true,
      finialRow,
      draw,
    );
  }

  #drawCrestRun(
    zStart: number,
    zEnd: number,
    y: number,
    finialStart: boolean,
    finialEnd: boolean,
    finialRow: number,
    draw: Draw,
  ): void {
    const site = this.#site;
    const len = zEnd - zStart;
    if (len < 0.2) return;
    if (!site.isRuined) {
      site
        .joiner()
        .bar([0, y + 0.26, zStart], [0, y + 0.26, zEnd], 0.036, R.dark, 0.08);
    }
    const posts = Math.max(2, Math.round(len / 0.55));
    for (let i = 0; i <= posts; i++) {
      if (site.isRuined && draw() < 0.45) continue;
      const z = lerp(zStart, zEnd, i / posts);
      const isFinial = (i === 0 && finialStart) || (i === posts && finialEnd);
      this.#crestPost(z, y, isFinial, finialRow, draw);
    }
  }

  #crestPost(
    z: number,
    y: number,
    isFinial: boolean,
    finialRow: number,
    draw: Draw,
  ): void {
    const site = this.#site;
    const tilt = site.isRuined ? wobble(draw, 0.14) : 0;
    const h = isFinial ? 0.68 : 0.28;
    site
      .joiner()
      .bar([0, y, z], [tilt, y + h, z], isFinial ? 0.045 : 0.026, R.dark, 0.08);
    if (!isFinial) return;
    site.paint.wood.add(
      sphereOf(0.085, 8, 6).shifted(tilt, y + h * 0.58, z),
      finialRow,
      0.02,
    );
  }

  /** Raised central glass dome pavilion for flagship weights 3..4. */
  #centralAtrium(): void {
    const site = this.#site;
    const r = this.#w * 0.36;
    const y0 = this.#crownY - 0.12;
    const drumH = 1.25 + (site.rank - 3) * 0.3;
    const j = site.joiner();
    const ribs = 8;
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * TAU;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      j.bar([x, y0 - 0.3, z], [x, y0 + drumH, z], 0.075, this.#ribRow, 0.05);
      // Curved ogee dome rib rising to central lantern finial.
      for (let k = 0; k < 6; k++) {
        const f0 = k / 6;
        const f1 = (k + 1) / 6;
        const r0 = r * Math.cos(f0 * Math.PI * 0.5);
        const r1 = r * Math.cos(f1 * Math.PI * 0.5);
        const h0 = y0 + drumH + Math.sin(f0 * Math.PI * 0.5) * r * 1.08;
        const h1 = y0 + drumH + Math.sin(f1 * Math.PI * 0.5) * r * 1.08;
        j.bar(
          [Math.cos(a) * r0, h0, Math.sin(a) * r0],
          [Math.cos(a) * r1, h1, Math.sin(a) * r1],
          0.06,
          this.#ribRow,
          0.05,
        );
      }
    }
    const drumRow = site.isRuined ? R.slate : R.glass;
    const capRow = site.isRuined ? R.slate : R.mist;
    const drum = cylinderOf(r * 0.96, r * 0.96, drumH, ribs, 1, true).shifted(
      0,
      y0 + drumH * 0.5,
      0,
    );
    site.paint.wood.add(drum, drumRow, site.isRuined ? -0.14 : 0.04);
    const cap = coneOf(r * 0.96, r * 1.05, ribs).shifted(
      0,
      y0 + drumH + r * 0.52,
      0,
    );
    site.paint.wood.add(cap, capRow, site.isRuined ? -0.16 : 0.02);
    // Tall copper-gold spire finial.
    const tipY = y0 + drumH + r * 1.08;
    j.bar([0, tipY, 0], [0, tipY + 0.95, 0], 0.04, R.dark, 0.08);
    site.paint.wood.add(
      sphereOf(0.11, 8, 6).shifted(0, tipY + 0.34, 0),
      site.isRuined ? R.rust : R.gold,
      0.04,
    );
  }

  /** Gabled timber-and-glass entry vestibule with steps & flanking wrought-iron lantern posts. */
  #entryVestibule(): void {
    const site = this.#site;
    const draw = drawsFrom(this.#seed + 297);
    const zBase = this.#l * 0.5;
    const vw = 1.95 + site.rank * 0.1;
    const vd = 1.45;
    const vh = 2.35;
    const peak = vh + vw * 0.42;
    const frame = frameAt(0, 0, zBase, 0);
    const j = site.joiner(frame);

    // Stone stoop & steps.
    steps(site, within(frame, frameAt(0, 0, vd * 0.55, 0)), {
      wide: vw + 0.5,
      rise: 0.3,
      seed: this.#seed + 290,
      land: vd * 0.75,
    });
    // Timber vestibule corner posts, transom, mullioned side lights, and double-leaf glazed door.
    const sideSill = 0.55;
    for (const sx of SIDES) {
      const px = sx * vw * 0.48;
      j.bar([px, -0.4, vd], [px, vh, vd], 0.13, R.timber, -0.02);
      j.bar([px, vh, 0], [px, vh, vd + 0.14], 0.11, R.timber, -0.02);
      j.bar(
        [px, vh - 0.5, vd],
        [sx * (vw * 0.48 - 0.42), vh - 0.04, vd],
        0.08,
        R.timber,
        0,
      );
      site.post(px, zBase + vd, 0.18, vh);
      // Low timber dado rail + vertical & horizontal glazing bars on each vestibule flank.
      j.box(
        [px, sideSill * 0.5, vd * 0.5],
        [0.09, sideSill, vd * 0.94],
        R.timber,
        -0.06,
      );
      j.bar([px, sideSill, 0.04], [px, sideSill, vd], 0.075, R.timber, 0);
      j.bar(
        [px, sideSill, vd * 0.5],
        [px, vh, vd * 0.5],
        0.045,
        this.#ribRow,
        0.05,
      );
      for (const frac of [0.34, 0.68]) {
        const my = lerp(sideSill, vh, frac);
        j.bar([px, my, 0.04], [px, my, vd], 0.038, this.#ribRow, 0.05);
      }
      // Translucent glazed side panels matching the conservatory fanlight & vault.
      if (!site.isRuined) {
        const sp = planeOf(vd * 0.9, vh - sideSill - 0.04, 2, 3)
          .turnedY((sx * Math.PI) / 2)
          .shifted(px, sideSill + (vh - sideSill) * 0.5, vd * 0.5);
        this.#glazePane(sp.under(frame), draw, 0.0);
      }
    }
    j.box([0, vh, vd], [vw + 0.2, 0.13, 0.13], R.timber, 0.02);
    // Double-leaf conservatory door with mullioned pale-green glass upper halves.
    const doorW = vw * 0.76;
    const doorZ = vd - 0.04;
    j.box([0, 0.45, vd - 0.06], [doorW, 0.88, 0.08], R.canna, -0.04);
    j.box([0, 0.91, doorZ], [doorW, 0.07, 0.09], R.timber, 0.01);
    for (const sx of SIDES) {
      j.bar(
        [sx * doorW * 0.48, 0.06, doorZ],
        [sx * doorW * 0.48, vh - 0.05, doorZ],
        0.065,
        R.timber,
        0.01,
      );
      // One vertical glazing bar per door leaf.
      j.bar(
        [sx * doorW * 0.24, 0.93, doorZ + 0.01],
        [sx * doorW * 0.24, vh - 0.06, doorZ + 0.01],
        0.036,
        this.#ribRow,
        0.05,
      );
    }
    for (const frac of [0.34, 0.68]) {
      const my = lerp(0.93, vh - 0.06, frac);
      j.bar(
        [-doorW * 0.46, my, doorZ + 0.01],
        [doorW * 0.46, my, doorZ + 0.01],
        0.036,
        this.#ribRow,
        0.05,
      );
    }
    if (!site.isRuined) {
      const glassPane = planeOf(doorW * 0.9, vh - 1.0, 2, 3)
        .shifted(0, 0.94 + (vh - 1.0) * 0.5, vd - 0.05)
        .under(frame);
      this.#glazePane(glassPane, draw, 0.02);
    }
    j.box([0, vh * 0.5, vd - 0.02], [0.07, vh - 0.1, 0.09], R.timber, 0.02);
    // Gabled glass-and-timber vestibule roof.
    for (const s of SIDES) {
      j.bar(
        [0, peak, vd + 0.18],
        [s * (vw * 0.62), vh - 0.08, vd + 0.18],
        0.11,
        R.timber,
        0.04,
      );
      const slope = gridOf(
        (u, v) => [
          s * lerp(0, vw * 0.6, u),
          lerp(peak, vh - 0.08, u),
          lerp(-0.1, vd + 0.2, s > 0 ? 1 - v : v),
        ],
        2,
        2,
      );
      site.paint.washes.push({
        mesh: slope.under(frame),
        row: site.isRuined ? R.slate : R.mist,
        shift: site.isRuined ? -0.16 : 0.02,
        patch: 0.9,
        rough: 0.05,
        cast: false,
      });
    }
    // Flanking iron lantern post welcoming visitors at night.
    const post = lanternPost(
      {
        age: this.#age,
        seed: this.#seed + 313,
        height: 2.75,
        material: "iron",
        arm: "scroll",
        reach: 7.0,
      },
      site.parts,
    );
    mountPart(
      {
        paint: site.paint,
        parts: site.parts,
        solids: site.solids,
        lamps: site.lamps,
      },
      post,
      [vw * 0.65 + 0.55, 0, zBase + vd + 0.55],
      -0.4,
    );
  }

  /** Potted botanical beds, raised benches, layered greenery & warm interior night lamps. */
  #interiorBotanicals(): void {
    const draw = drawsFrom(this.#seed + 340);
    for (const sx of SIDES) this.#pottingBench(sx, draw);
    this.#centralPlanters();
    this.#interiorLamps();
  }

  #pottingBench(sx: number, draw: Draw): void {
    const site = this.#site;
    const j = site.joiner();
    const benchW = this.#w * 0.26;
    const benchL = this.#l * 0.8;
    const benchH = 0.78;
    const bx = sx * (this.#w * 0.5 - benchW * 0.58 - 0.12);
    const blooms = [R.coral, R.rose, R.sun, R.violet, R.blossom] as const;
    j.box([bx, benchH, 0], [benchW, 0.09, benchL], R.timber, -0.04);
    for (const lz of [-benchL * 0.42, 0, benchL * 0.42]) {
      j.bar([bx, 0.05, lz], [bx, benchH, lz], 0.09, R.timber, -0.08);
    }
    const pots = Math.max(3, this.#bays + 1);
    for (let i = 0; i < pots; i++) {
      const pz = lerp(-benchL * 0.42, benchL * 0.42, i / (pots - 1));
      const potR = lerp(0.16, 0.26, draw());
      const pot = cylinderOf(potR, potR * 0.74, 0.34, 10).shifted(
        bx + wobble(draw, 0.08),
        benchH + 0.2,
        pz,
      );
      site.paint.wood.add(pot, R.clay, 0.02 + wobble(draw, 0.08));
      placeBotanicalCluster(
        site,
        [bx, benchH + 0.38, pz],
        lerp(0.32, 0.56, draw()),
        this.#seed + 400 + i * 17 + (sx > 0 ? 50 : 0),
        {
          row: draw() < 0.6 ? R.leaf : R.canna,
          bloom: draw() < 0.65 ? oneOf(blooms, draw) : undefined,
          layers: 3,
        },
      );
    }
  }

  #centralPlanters(): void {
    const site = this.#site;
    const centerCount = Math.max(2, Math.floor(this.#bays * 0.75));
    for (let i = 0; i < centerCount; i++) {
      const cz = lerp(
        -this.#l * 0.3,
        this.#l * 0.22,
        i / Math.max(1, centerCount - 1),
      );
      const planter = boxOf(0.85, 0.52, 0.85).shifted(0, 0.28, cz);
      site.paint.wood.add(planter, site.hue.trim, -0.04);
      placeBotanicalCluster(
        site,
        [0, 0.78, cz],
        0.75 + site.rank * 0.08,
        this.#seed + 520 + i * 19,
        {
          row: R.canna,
          bloom: site.isTended ? R.blossom : undefined,
          layers: 4,
        },
      );
    }
  }

  #interiorLamps(): void {
    const site = this.#site;
    if (site.isRuined) return;
    const j = site.joiner();
    const reach = lerp(8.5, 4.5, site.decay);
    const glowStops = this.#bays >= 4 ? [-this.#l * 0.26, this.#l * 0.26] : [0];
    for (const lz of glowStops) {
      site.lamps.push({ at: [0, this.#wallH * 0.72, lz], reach });
      j.bar(
        [0, this.#crownY - 0.1, lz],
        [0, this.#wallH * 0.82, lz],
        0.025,
        R.dark,
        0.08,
      );
      site.paint.wood.add(
        sphereOf(0.22, 10, 8).shifted(0, this.#wallH * 0.72, lz),
        R.lamp,
        0.3,
      );
    }
  }

  /** Exterior flower beds, stacked terracotta pots, and wild ruin weeds. */
  #exteriorGarden(): void {
    const site = this.#site;
    const draw = drawsFrom(this.#seed + 600);
    // Cluster of terracotta pots beside the entry vestibule.
    for (let i = 0; i < 3; i++) {
      const px = -1.35 - i * 0.34;
      const pz = this.#l * 0.5 + 0.55 + (i % 2) * 0.32;
      const pot = cylinderOf(0.18, 0.13, 0.3, 10).shifted(px, 0.15, pz);
      site.paint.wood.add(pot, R.clay, 0.04 + wobble(draw, 0.06));
      placeBotanicalCluster(
        site,
        [px, 0.34, pz],
        0.28,
        this.#seed + 620 + i * 7,
        {
          row: R.leaf,
          bloom: R.coral,
          layers: 2,
        },
      );
    }
    footBeds(site, site.draws("beds"), Math.max(this.#w, this.#l) * 0.58, {
      n: 14 + site.rank * 2,
      clear: 0.62,
    });
    if (site.isDerelict) {
      // Wild vines & weeds surging through the floor and broken doorway.
      for (let i = 0; i < 4; i++) {
        placeBotanicalCluster(
          site,
          [wobble(draw, this.#w * 0.7), 0.25, wobble(draw, this.#l * 0.7)],
          0.68,
          this.#seed + 700 + i * 13,
          { row: i % 2 === 0 ? R.ivy : R.moss, layers: 3 },
        );
      }
      rubble(
        site,
        site.draws("rubble"),
        6 + site.rank * 2,
        (d) => [wobble(d, this.#w * 1.1), wobble(d, this.#l * 1.1)],
        { size: 0.36 },
      );
      scatterBaseWeeds(
        site,
        Math.max(this.#w, this.#l) * 0.58,
        42,
        this.#seed + 760,
      );
    }
    // Subtle corner stone bollards at front.
    for (const sx of SIDES) {
      block(
        site,
        frameAt(sx * (this.#w * 0.5 + 0.04), 0.36, this.#l * 0.5 + 0.04, 0),
        draw,
        {
          size: [0.34, 0.72, 0.34],
          row: site.hue.trim,
          tone: 0.02,
          rough: 0.02,
        },
      );
    }
  }
}

/** Builds a compositional Greenhouse with vaulted/gabled/clerestory roof, stove chimney & cold-frame wing. */
export function greenhouse(asked: GreenhouseAsked, parts: Parts): Form {
  const defaults = pickBuildingDefaults("greenhouse", asked, {
    roofs: ["slate", "tile"],
  });
  const { site, draw, seed } = openBuilding(
    "greenhouse",
    asked,
    defaults,
    parts,
  );
  const frontZ = new GreenhouseBuilder(site, draw, seed, asked.frame).build();
  return finishBuilding(site, frontZ);
}
