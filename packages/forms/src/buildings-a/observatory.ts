// Compositional Procedural Observatory: composes along 5 independent axes
// driven by seed + traits so every observatory has an unmistakable silhouette
// and material identity while grounding cleanly into steep slopes:
//   1. Body plan: round-drum | octagonal-tower | twin-linked-domes | hillside-vaulted-wing
//   2. Crown style: copper-split-dome | slate-conical-cupola | open-armillary-deck | timber-shingle-lantern
//   3. Material family: warm-limestone | half-timber-plaster | weathered-slate | terracotta-trim
//   4. Attachment: wrap-balcony | spiral-stair-turret | chart-wing-chimney | arched-porch-stair
//   5. Window rhythm: clerestory-arches | tall-lancets | shuttered-casements | oculus-portholes
// At age 4, roofs/domes breach to reveal timber ribs, finials tilt, vines climb,
// and all interior/exterior night lighting extinguishes completely (`lamps: []`).

import { TAU, type Vec3, clamp, lerp, streamOf, sub } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf } from "../bodies.ts";
import type { Age, Form } from "../form.ts";
import {
  type FoundationPlan,
  MATERIAL_FAMILIES,
  type MaterialFamily,
  SlotLedger,
  VERNACULARS,
  type Vernacular,
  buildRetainingPlinth,
  frameTimberFace,
  pickAxis,
  planFoundation,
} from "../grammar/index.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { footBeds, ledgeBush } from "../landmark/beds.ts";
import { corbels, ring } from "../landmark/courses.ts";
import { garland } from "../landmark/garland.ts";
import { rubble, steps } from "../landmark/ground.ts";
import { house } from "../landmark/house.ts";
import { door } from "../landmark/openings.ts";
import { roofOver } from "../landmark/roofs.ts";
import { balcony, fit, turret, winding } from "../landmark/round.ts";
import {
  type Opening,
  type Profile,
  type Sheet,
  flatOf,
  sheetOf,
} from "../landmark/sheet.ts";
import { type Site, at5, range } from "../landmark/site.ts";
import { buttress, stack } from "../landmark/things.ts";
import { portal, raise, roundWall } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import type { Parts } from "../paint/paint.ts";
import { glassArch, lanternPost, mountPart } from "../parts/index.ts";
import { Matrix4 } from "../three.ts";
import {
  type BuildingAsked,
  finishBuilding,
  openBuilding,
  scatterBaseWeeds,
} from "./common.ts";
import {
  CROWN_STYLES,
  type CrownMount,
  type CrownStyle,
  buildCopperSplitDome,
  buildObservatoryCrown,
  buildTripodScope,
} from "./observatory-crowns.ts";

export const OBSERVATORY_BODY_PLANS = [
  "round-drum",
  "octagonal-tower",
  "twin-linked-domes",
  "hillside-vaulted-wing",
] as const;
export type ObservatoryBodyPlan = (typeof OBSERVATORY_BODY_PLANS)[number];

export const OBSERVATORY_WINDOW_RHYTHMS = [
  "clerestory-arches",
  "tall-lancets",
  "shuttered-casements",
  "oculus-portholes",
] as const;
export type ObservatoryWindowRhythm =
  (typeof OBSERVATORY_WINDOW_RHYTHMS)[number];

export const OBSERVATORY_ATTACHMENTS = [
  "wrap-balcony",
  "spiral-stair-turret",
  "chart-wing-chimney",
  "arched-porch-stair",
] as const;
export type ObservatoryAttachment = (typeof OBSERVATORY_ATTACHMENTS)[number];

export interface ObservatoryAsked extends BuildingAsked {
  /** Azimuth angle (radians) of the dome's viewing slit and brass telescope. */
  readonly slitYaw?: number;
  /** Optional explicit overrides for any of the 5 compositional axes. */
  readonly bodyPlan?: ObservatoryBodyPlan;
  readonly crownStyle?: CrownStyle;
  readonly materialFamily?: MaterialFamily;
  readonly windowRhythm?: ObservatoryWindowRhythm;
  readonly attachment?: ObservatoryAttachment;
}

export interface ObservatoryAxes {
  readonly bodyPlan: ObservatoryBodyPlan;
  readonly crownStyle: CrownStyle;
  readonly materialFamily: MaterialFamily;
  readonly windowRhythm: ObservatoryWindowRhythm;
  readonly attachment: ObservatoryAttachment;
  readonly build: "slender" | "stout";
}

/** Deterministically picks one option for an independent compositional axis. */
function drawAxis<T>(
  rand: { fork(name: string): { next(): number } },
  salt: string,
  items: readonly T[],
): T {
  const s = rand.fork(salt);
  return pickAxis(items, () => s.next());
}

/** Deterministically resolves all 5 compositional observatory axes from `asked`. */
export function resolveObservatoryAxes(
  asked: ObservatoryAsked,
): ObservatoryAxes {
  const baseRand = asked.rand ?? streamOf(`observatory|${asked.seed ?? 1}`);
  const root = baseRand.fork("observatory-axes");
  const bodyPlan =
    asked.bodyPlan ?? drawAxis(root, "body", OBSERVATORY_BODY_PLANS);
  const crownStyle = asked.crownStyle ?? drawAxis(root, "crown", CROWN_STYLES);
  const materialFamily =
    asked.materialFamily ?? drawAxis(root, "material", MATERIAL_FAMILIES);
  const windowRhythm =
    asked.windowRhythm ?? drawAxis(root, "windows", OBSERVATORY_WINDOW_RHYTHMS);
  const attachment =
    asked.attachment ?? drawAxis(root, "attach", OBSERVATORY_ATTACHMENTS);
  const build =
    asked.build ?? drawAxis(root, "stance", ["slender", "stout"] as const);
  return {
    bodyPlan,
    crownStyle,
    materialFamily,
    windowRhythm,
    attachment,
    build,
  };
}

interface BuiltBody {
  readonly crownCenter: Vec3;
  readonly crownRadius: number;
  readonly bodyCenter: Vec3;
  readonly bodyRadius: number;
  readonly drumH: number;
  readonly plinthH: number;
  readonly plinthR: number;
  readonly frontZ: number;
  readonly doorwayAt: Vec3;
  readonly topSheet?: Sheet;
  readonly topSheetY?: number;
}

class ObservatoryBuilder {
  readonly #site: Site;
  readonly #draw: Draw;
  readonly #seed: number;
  readonly #axes: ObservatoryAxes;
  readonly #vernacular: Vernacular;
  readonly #ledger = new SlotLedger();
  readonly #foundation: FoundationPlan;
  readonly #plinthH: number;
  readonly #radius: number;
  readonly #drumH: number;
  readonly #domeH: number;
  readonly #slitYaw: number;
  readonly #side: Side;

  constructor(
    site: Site,
    draw: Draw,
    seed: number,
    axes: ObservatoryAxes,
    land: BuildingAsked["land"],
    slitYaw?: number,
  ) {
    const { rank, isSlender } = site;
    this.#site = site;
    this.#draw = draw;
    this.#seed = seed;
    this.#axes = axes;
    this.#vernacular = VERNACULARS[axes.materialFamily];
    const widthScale = isSlender ? 0.9 : 1.09;
    const heightScale = isSlender ? 1.12 : 0.92;
    this.#radius =
      at5([2.2, 2.65, 3.15, 3.7, 4.25], rank) *
      widthScale *
      range(draw, 0.95, 1.06);
    this.#drumH =
      at5([4.2, 5.1, 6.0, 6.9, 7.8], rank) *
      heightScale *
      range(draw, 0.94, 1.06);
    this.#domeH = this.#radius * range(draw, 0.92, 1.08);
    this.#plinthH = at5([0.74, 0.86, 0.98, 1.12, 1.26], rank);
    this.#slitYaw = slitYaw ?? range(draw, -0.75, 0.75);
    this.#side = draw() < 0.5 ? 1 : -1;
    // Plan deep retaining foundation for the full observatory + wing reach.
    const footReach =
      axes.bodyPlan === "twin-linked-domes" ||
      axes.bodyPlan === "hillside-vaulted-wing"
        ? this.#radius * 2.1
        : this.#radius + 1.45;
    this.#foundation = planFoundation(footReach, land);
  }

  get #age(): Age {
    return (4 - this.#site.care) as Age;
  }

  get #sink(): number {
    return this.#foundation.sinkDepth;
  }

  build(): number {
    const body = this.#buildBody();
    // Reserve doorway approach lane so attachments never block arrival.
    this.#ledger.claim({
      min: [-1.8, 0, body.doorwayAt[2] - 0.4],
      max: [1.8, 4.0, body.doorwayAt[2] + 3.2],
      tag: "door-clear",
    });

    const crownMount: CrownMount = {
      center: body.crownCenter,
      radius: body.crownRadius,
      domeH:
        this.#axes.bodyPlan === "hillside-vaulted-wing"
          ? body.crownRadius * 1.02
          : this.#domeH,
      slitYaw: this.#slitYaw,
      seed: this.#seed,
      age: this.#age,
      vernacular: this.#vernacular,
      ...(body.topSheet === undefined ? {} : { topSheet: body.topSheet }),
      ...(body.topSheetY === undefined ? {} : { topSheetY: body.topSheetY }),
    };
    buildObservatoryCrown(this.#site, this.#axes.crownStyle, crownMount);

    this.#buildAttachment(body);
    this.#interiorAndEntryLamps(body);
    this.#grounds(body);
    return body.frontZ;
  }

  /** Dispatches the 1 of 4 body plans and its slope-extending stone plinth. */
  #buildBody(): BuiltBody {
    const plan = this.#axes.bodyPlan;
    if (plan === "round-drum") return this.#bodyRoundDrum();
    if (plan === "octagonal-tower") return this.#bodyOctagonalTower();
    if (plan === "twin-linked-domes") return this.#bodyTwinLinkedDomes();
    return this.#bodyHillsideVaultedWing();
  }

  /** Body Plan 1: Tapered cylindrical drum on a deep circular battered retaining plinth. */
  #bodyRoundDrum(): BuiltBody {
    const site = this.#site;
    const r = this.#radius;
    const h = this.#drumH;
    const plinthR = r + at5([0.9, 1.08, 1.28, 1.48, 1.72], site.rank);
    const hasPorch = this.#axes.attachment === "arched-porch-stair";
    buildRetainingPlinth(site, {
      age: this.#age,
      seed: this.#seed + 11,
      shape: "circular",
      radius: plinthR,
      height: this.#plinthH,
      stone: this.#vernacular.stone,
      plan: this.#foundation,
      ...(hasPorch
        ? {}
        : { stairZ: r + 0.24, stairWidth: 2.0 + site.rank * 0.16 }),
    });

    const base = frameAt(0, this.#plinthH, 0, 0);
    const topR = r * (site.isSlender ? 0.93 : 0.98);
    const profile: Profile = [
      [r * 1.08, -0.55],
      [r * 1.02, 0.55],
      [topR, h],
    ];
    const openings = this.#drumOpenings(r, h, true);
    const wall = roundWall(site, base, profile, this.#seed + 37, {
      openings,
      skin: this.#vernacular.wallSkin,
      isClean: true,
      hasInside: false,
      thick: 0.44 + site.rank * 0.04,
      ledges: [h * 0.54, h],
      ivy: at5([0.46, 0.38, 0.28, 0.16, 0.2], site.care),
      course: 0.32,
      long: 0.62,
      per: 250 - site.rank * 22,
      leaf: 0.082,
    });
    const { sheet, standing, field } = wall;
    const corniceY = this.#plinthH + h;
    site.post(0, 0, r * 1.06, corniceY);
    this.#dressOpenings(sheet, openings, standing);
    this.#drumCorniceAndBelt(sheet, r, topR, h, field);
    this.#applyWindowRhythmToDrum([0, this.#plinthH, 0], topR, h);

    if (this.#vernacular.isTimberFramed && !site.isRuined) {
      this.#roundTimberFrieze(
        [0, this.#plinthH + h * 0.56, 0],
        topR + 0.05,
        h * 0.42,
      );
    }

    this.#ledger.claim({
      min: [-r - 0.2, 0, -r - 0.2],
      max: [r + 0.2, corniceY, r + 0.2],
      tag: "body",
    });

    return {
      crownCenter: [0, corniceY + 0.08, 0],
      crownRadius: topR,
      bodyCenter: [0, this.#plinthH, 0],
      bodyRadius: r,
      drumH: h,
      plinthH: this.#plinthH,
      plinthR,
      frontZ: plinthR + 3.2,
      doorwayAt: [0, this.#plinthH, r],
      topSheet: sheet,
      topSheetY: h,
    };
  }

  /** Body Plan 2: Faceted 8-sided stone tower with corner quoins & stepped upper octagon. */
  #bodyOctagonalTower(): BuiltBody {
    const site = this.#site;
    const r = this.#radius * 1.04;
    const h = this.#drumH * 1.06;
    const lowerH = h * 0.58;
    const upperR = r * 0.86;
    const plinthR = r + at5([0.95, 1.12, 1.32, 1.52, 1.78], site.rank);
    const hasPorch = this.#axes.attachment === "arched-porch-stair";

    buildRetainingPlinth(site, {
      age: this.#age,
      seed: this.#seed + 21,
      shape: "octagonal",
      radius: plinthR,
      height: this.#plinthH,
      stone: this.#vernacular.stone,
      plan: this.#foundation,
      ...(hasPorch
        ? {}
        : { stairZ: r * 0.94 + 0.22, stairWidth: 2.0 + site.rank * 0.14 }),
    });

    // Lower octagonal stage (8 crisp flat walls with corner quoins/timber posts).
    this.#octagonalStage({
      center: [0, this.#plinthH, 0],
      radius: r,
      height: lowerH,
      skin: this.#vernacular.wallSkin,
      isLower: true,
      seed: this.#seed + 41,
    });

    // Stepped stone cornice collar between lower and upper octagonal stages.
    const midY = this.#plinthH + lowerH;
    const ledge = cylinderOf(r * 1.05, r * 1.02, 0.28, 8).shifted(0, midY, 0);
    site.paint.wood.add(ledge, site.hue.trim, site.hue.tone + 0.02);

    // Upper stepped-in octagonal stage carrying the observation openings & crown.
    const upperH = h - lowerH;
    this.#octagonalStage({
      center: [0, midY + 0.1, 0],
      radius: upperR,
      height: upperH,
      skin: this.#vernacular.upperSkin,
      isLower: false,
      seed: this.#seed + 67,
    });

    const corniceY = midY + 0.1 + upperH;
    // Octagonal stone eaves cornice cap.
    const cap = cylinderOf(upperR * 1.12, upperR * 1.02, 0.34, 8).shifted(
      0,
      corniceY,
      0,
    );
    site.paint.wood.add(cap, site.hue.trim, site.hue.tone);
    site.post(0, 0, r * 1.02, corniceY);

    if (this.#axes.windowRhythm === "clerestory-arches") {
      this.#radialClerestory(
        [0, midY + 0.18, 0],
        upperR * 0.94,
        upperH * 0.84,
        8,
      );
    } else if (this.#axes.windowRhythm === "oculus-portholes") {
      this.#oculusRing([0, midY + upperH * 0.56, 0], upperR * 0.94, 8);
    }

    this.#ledger.claim({
      min: [-r - 0.2, 0, -r - 0.2],
      max: [r + 0.2, corniceY, r + 0.2],
      tag: "body",
    });

    return {
      crownCenter: [0, corniceY + 0.16, 0],
      crownRadius: upperR * 0.98,
      bodyCenter: [0, this.#plinthH, 0],
      bodyRadius: r,
      drumH: h,
      plinthH: this.#plinthH,
      plinthR,
      frontZ: plinthR + 3.2,
      doorwayAt: [0, this.#plinthH, r * 0.92],
    };
  }

  /** Builds one 8-sided octagonal stone/plaster stage with corner quoins & bay openings. */
  #octagonalStage(spec: {
    readonly center: Vec3;
    readonly radius: number;
    readonly height: number;
    readonly skin: "stone" | "plaster";
    readonly isLower: boolean;
    readonly seed: number;
  }): void {
    const site = this.#site;
    const { center, radius, height, skin, isLower, seed } = spec;
    const apothem = radius * Math.cos(Math.PI / 8);
    const faceW = 2 * radius * Math.sin(Math.PI / 8) + 0.08;
    const isLancets = this.#axes.windowRhythm === "tall-lancets";

    for (let k = 0; k < 8; k++) {
      const turn = (k / 8) * TAU;
      const frame = within(
        frameAt(center[0], center[1], center[2], turn),
        frameAt(0, 0, apothem, 0),
      );
      const sheet = flatOf(
        frame,
        faceW,
        isLower ? -0.45 : -0.1,
        height,
        seed + k,
      );
      const openings = this.#octagonalFaceOpenings(k, faceW, height, isLower);
      const wall = raise(site, sheet, seed + 20 + k, {
        openings,
        thick: 0.36,
        hasInside: false,
        isClean: true,
        skin,
        ledges: [height],
        ivy: isLower ? at5([0.48, 0.38, 0.26, 0.14, 0.18], site.care) : 0.1,
        course: 0.3,
        long: 0.56,
        per: 260,
        leaf: 0.08,
      });
      this.#dressOpenings(sheet, openings, wall.standing);
      this.#octagonalCornerDress(frame, faceW, height, isLower);
      if (isLower && isLancets && k % 2 === 0 && k !== 0) {
        buttress(site, within(frame, frameAt(0, 0, 0.02, 0)), {
          h: height * 0.85,
          w: 0.44,
          deep: 0.58,
          seed: seed + 50 + k,
          foot: -this.#plinthH - this.#sink * 0.5,
        });
      }
    }
  }

  #octagonalFaceOpenings(
    k: number,
    faceW: number,
    height: number,
    isLower: boolean,
  ): Opening[] {
    if (isLower) return this.#octagonalLowerOpenings(k, faceW, height);
    return this.#octagonalUpperOpenings(height);
  }

  #octagonalLowerOpenings(k: number, faceW: number, height: number): Opening[] {
    const isShutters = this.#axes.windowRhythm === "shuttered-casements";
    const isLancets = this.#axes.windowRhythm === "tall-lancets";
    if (k === 0) {
      return [
        {
          t: 0.5,
          v: 0.06,
          w: Math.min(faceW * 0.58, 1.15 + this.#site.rank * 0.06),
          h: Math.min(height * 0.68, 2.15),
          isArched: true,
          kind: "door",
          hasPortal: false,
        },
      ];
    }
    if (k % 2 !== 1) return [];
    return [
      {
        t: 0.5,
        v: height * 0.34,
        w: isLancets ? 0.44 : 0.68,
        h: isLancets ? height * 0.48 : 1.15,
        isArched: !isShutters,
        kind: "window",
      },
    ];
  }

  #octagonalUpperOpenings(height: number): Opening[] {
    const rhythm = this.#axes.windowRhythm;
    if (rhythm === "clerestory-arches" || rhythm === "oculus-portholes") {
      return [];
    }
    const isLancets = rhythm === "tall-lancets";
    return [
      {
        t: 0.5,
        v: height * 0.22,
        w: isLancets ? 0.52 : 0.78,
        h: isLancets ? height * 0.62 : height * 0.52,
        isArched: rhythm !== "shuttered-casements",
        kind: "window",
      },
    ];
  }

  #octagonalCornerDress(
    frame: Matrix4,
    faceW: number,
    height: number,
    isLower: boolean,
  ): void {
    const site = this.#site;
    if (this.#vernacular.isTimberFramed && !site.isRuined) {
      frameTimberFace(site, frame, {
        width: faceW,
        lowY: 0,
        highY: height,
        bays: 1,
        hasBraces: !isLower,
      });
      return;
    }
    const corner = within(frame, frameAt(-faceW * 0.5, 0, 0, 0));
    const cj = site.joiner(corner);
    const courses = Math.max(3, Math.floor(height / 0.42));
    for (let c = 0; c < courses; c++) {
      const y = (c + 0.5) * (height / courses);
      const qW = c % 2 === 0 ? 0.34 : 0.22;
      cj.box(
        [qW * 0.5 - 0.04, y, 0.04],
        [qW, height / courses - 0.03, 0.24],
        site.hue.trim,
        site.hue.tone + 0.04,
      );
    }
  }

  /** Body Plan 3: Twin asymmetric linked observatory towers joined by an arched skybridge. */
  #bodyTwinLinkedDomes(): BuiltBody {
    const site = this.#site;
    const r1 = this.#radius * 0.94;
    const h1 = this.#drumH * 1.04;
    const r2 = r1 * 0.68;
    const h2 = h1 * 0.74;
    const gap = r1 + r2 + 2.3 + site.rank * 0.25;
    const x1 = -this.#side * gap * 0.38;
    const x2 = this.#side * gap * 0.62;
    const z2 = -0.35;

    // Wide rectilinear stepped hillside terrace carrying both towers safely on slopes.
    const terraceW = gap + r1 + r2 + 1.8;
    const terraceD = r1 * 2 + 2.6;
    const hasPorch = this.#axes.attachment === "arched-porch-stair";
    buildRetainingPlinth(site, {
      age: this.#age,
      seed: this.#seed + 31,
      shape: "rectilinear",
      radius: Math.max(terraceW, terraceD) * 0.5,
      width: terraceW,
      depth: terraceD,
      height: this.#plinthH,
      stone: this.#vernacular.stone,
      plan: this.#foundation,
      ...(hasPorch
        ? {}
        : {
            stairZ: terraceD * 0.5 + 0.14,
            stairWidth: 2.3 + site.rank * 0.14,
          }),
    });

    // Primary main observatory drum.
    const base1 = frameAt(x1, this.#plinthH, 0, 0);
    const topR1 = r1 * 0.96;
    const open1 = this.#drumOpenings(r1, h1, true);
    const wall1 = roundWall(
      site,
      base1,
      [
        [r1 * 1.06, -0.5],
        [r1 * 1.01, 0.5],
        [topR1, h1],
      ],
      this.#seed + 47,
      {
        openings: open1,
        skin: this.#vernacular.wallSkin,
        isClean: true,
        hasInside: false,
        thick: 0.42,
        ledges: [h1 * 0.54, h1],
        ivy: at5([0.44, 0.36, 0.24, 0.14, 0.18], site.care),
        course: 0.32,
        long: 0.6,
        per: 240,
      },
    );
    this.#dressOpenings(wall1.sheet, open1, wall1.standing);
    this.#drumCorniceAndBelt(wall1.sheet, r1, topR1, h1, wall1.field);
    this.#applyWindowRhythmToDrum([x1, this.#plinthH, 0], topR1, h1);
    site.post(x1, 0, r1 * 1.04, this.#plinthH + h1);

    // Companion secondary transit-scope drum.
    const base2 = frameAt(x2, this.#plinthH, z2, 0);
    const topR2 = r2 * 0.95;
    const open2 = this.#drumOpenings(r2, h2, false);
    const wall2 = roundWall(
      site,
      base2,
      [
        [r2 * 1.06, -0.5],
        [r2 * 1.01, 0.45],
        [topR2, h2],
      ],
      this.#seed + 79,
      {
        openings: open2,
        skin: this.#vernacular.upperSkin,
        isClean: true,
        hasInside: false,
        thick: 0.36,
        ledges: [h2 * 0.55, h2],
        ivy: at5([0.48, 0.38, 0.26, 0.16, 0.2], site.care),
        course: 0.3,
        long: 0.56,
        per: 230,
      },
    );
    this.#dressOpenings(wall2.sheet, open2, wall2.standing);
    this.#drumCorniceAndBelt(wall2.sheet, r2, topR2, h2, wall2.field);
    site.post(x2, z2, r2 * 1.04, this.#plinthH + h2);

    // Secondary transit crown: always contrasts nicely (split copper/patina dome on companion!).
    buildCopperSplitDome(site, {
      center: [x2, this.#plinthH + h2 + 0.08, z2],
      radius: topR2,
      domeH: topR2 * 0.96,
      slitYaw: this.#slitYaw + this.#side * 0.65,
      seed: this.#seed + 311,
      age: this.#age,
      vernacular: this.#vernacular,
    });

    // Raised stone-and-timber arched skybridge gallery linking both drums.
    const bridgeY = this.#plinthH + Math.min(h1, h2) * 0.5;
    this.#skybridge(
      [x1 + this.#side * (r1 * 0.78), 0, 0],
      [x2 - this.#side * (r2 * 0.78), 0, z2],
      bridgeY,
      this.#seed + 109,
    );

    const corniceY = this.#plinthH + h1;
    this.#ledger.claim({
      min: [Math.min(x1 - r1, x2 - r2) - 0.3, 0, -terraceD * 0.5],
      max: [Math.max(x1 + r1, x2 + r2) + 0.3, corniceY, terraceD * 0.5],
      tag: "body",
    });

    return {
      crownCenter: [x1, corniceY + 0.08, 0],
      crownRadius: topR1,
      bodyCenter: [x1, this.#plinthH, 0],
      bodyRadius: r1,
      drumH: h1,
      plinthH: this.#plinthH,
      plinthR: Math.max(terraceW, terraceD) * 0.5,
      frontZ: terraceD * 0.5 + 3.4,
      doorwayAt: [x1, this.#plinthH, r1],
      topSheet: wall1.sheet,
      topSheetY: h1,
    };
  }

  /** Body Plan 4: Two-story hillside vaulted scholar's wing with an offset rising observation tower. */
  #bodyHillsideVaultedWing(): BuiltBody {
    const site = this.#site;
    const hallW = at5([3.6, 4.1, 4.7, 5.2, 5.8], site.rank);
    const hallL = at5([5.4, 6.2, 7.2, 8.2, 9.2], site.rank);
    const hallH = at5([2.8, 3.1, 3.4, 3.8, 4.2], site.rank);
    const towerR = clamp(this.#radius * 0.76, 1.85, 3.2);
    const towerH = hallH + at5([2.4, 2.9, 3.5, 4.1, 4.7], site.rank);
    const towerX = this.#side * (hallW * 0.44 + towerR * 0.34);
    const towerZ = -hallL * 0.16;
    const hallX = -this.#side * (towerR * 0.48);

    const terraceW = hallW + towerR * 2.1 + 1.4;
    const terraceD = Math.max(hallL, towerR * 2) + 2.1;
    const hasPorch = this.#axes.attachment === "arched-porch-stair";
    buildRetainingPlinth(site, {
      age: this.#age,
      seed: this.#seed + 35,
      shape: "rectilinear",
      radius: Math.max(terraceW, terraceD) * 0.5,
      width: terraceW,
      depth: terraceD,
      height: this.#plinthH,
      stone: this.#vernacular.stone,
      plan: this.#foundation,
      ...(hasPorch
        ? {}
        : {
            stairZ: terraceD * 0.5 + 0.14,
            stairWidth: 2.2 + site.rank * 0.14,
          }),
    });

    // Vaulted / gabled astronomer's library & chart-house wing (anchored deep to -sink!).
    house(site, frameAt(hallX, this.#plinthH, 0.15, 0), {
      w: hallW,
      l: hallL,
      h: hallH,
      rise: hallW * (0.58 + (this.#vernacular.roofPitch - 0.85) * 0.25),
      seed: this.#seed + 260,
      foot: -this.#plinthH - this.#sink,
      isPlastered:
        this.#vernacular.wallSkin === "plaster" ||
        this.#vernacular.upperSkin === "plaster",
      isTimbered: this.#vernacular.isTimberFramed,
      hasDoor: true,
      hasChimney: true,
      roof: this.#vernacular.roof,
      ivy: at5([0.46, 0.38, 0.28, 0.18, 0.22], site.care),
      lit: 0.85,
    });
    site.solids.push({
      at: [hallX, this.#plinthH + hallH * 0.5, 0.15],
      half: [hallW * 0.52, hallH * 0.55, hallL * 0.52],
      turn: 0,
    });

    // Rising corner observation drum anchored directly into the retaining terrace & hall shoulder.
    const towerBase = frameAt(towerX, this.#plinthH, towerZ, 0);
    const topR = towerR * 0.95;
    const openT = this.#drumOpenings(towerR, towerH, false);
    const wallT = roundWall(
      site,
      towerBase,
      [
        [towerR * 1.07, -this.#plinthH - this.#sink * 0.8],
        [towerR * 1.02, 0.5],
        [topR, towerH],
      ],
      this.#seed + 83,
      {
        openings: openT,
        skin: this.#vernacular.wallSkin,
        isClean: true,
        hasInside: false,
        thick: 0.4,
        ledges: [towerH * 0.56, towerH],
        ivy: at5([0.44, 0.34, 0.22, 0.12, 0.16], site.care),
        course: 0.3,
        long: 0.58,
        per: 240,
      },
    );
    this.#dressOpenings(wallT.sheet, openT, wallT.standing);
    this.#drumCorniceAndBelt(wallT.sheet, towerR, topR, towerH, wallT.field);
    this.#applyWindowRhythmToDrum(
      [towerX, this.#plinthH, towerZ],
      topR,
      towerH,
    );
    site.post(towerX, towerZ, towerR * 1.05, this.#plinthH + towerH);

    const corniceY = this.#plinthH + towerH;
    this.#ledger.claim({
      min: [hallX - hallW * 0.55, 0, -hallL * 0.55],
      max: [towerX + towerR + 0.3, corniceY, hallL * 0.55],
      tag: "body",
    });

    return {
      crownCenter: [towerX, corniceY + 0.08, towerZ],
      crownRadius: topR,
      bodyCenter: [towerX, this.#plinthH, towerZ],
      bodyRadius: towerR,
      drumH: towerH,
      plinthH: this.#plinthH,
      plinthR: Math.max(terraceW, terraceD) * 0.5,
      frontZ: terraceD * 0.5 + 3.4,
      doorwayAt: [hallX, this.#plinthH, hallL * 0.5 + 0.15],
      topSheet: wallT.sheet,
      topSheetY: towerH,
    };
  }

  /** Openings cut into a cylindrical drum according to the selected `windowRhythm`. */
  #drumOpenings(_radius: number, h: number, hasDoor: boolean): Opening[] {
    const { rank } = this.#site;
    const doorEntry: Opening[] = hasDoor
      ? [
          {
            t: 0,
            v: 0.1,
            w: 1.12 + rank * 0.07,
            h: 2.12 + rank * 0.08,
            isArched: true,
            kind: "door",
            hasPortal: this.#axes.attachment !== "arched-porch-stair",
          },
        ]
      : [];
    return [...doorEntry, ...this.#drumWindowsByRhythm(h, hasDoor)];
  }

  #drumWindowsByRhythm(h: number, hasDoor: boolean): Opening[] {
    const rhythm = this.#axes.windowRhythm;
    if (rhythm === "clerestory-arches") return this.#drumClerestoryLowers();
    if (rhythm === "tall-lancets") return this.#drumLancetOpenings(h, hasDoor);
    if (rhythm === "shuttered-casements") {
      return this.#drumCasementOpenings(h, hasDoor);
    }
    return this.#drumOculusSlits(h, hasDoor);
  }

  #drumClerestoryLowers(): Opening[] {
    return [0.28, 0.72].map((t) => ({
      t,
      v: 1.0,
      w: 0.66 + this.#site.rank * 0.04,
      h: 1.24,
      isArched: true,
      kind: "window",
    }));
  }

  #drumLancetOpenings(h: number, hasDoor: boolean): Opening[] {
    const { rank } = this.#site;
    const count = 4 + Math.min(2, rank);
    const out: Opening[] = [];
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      if (hasDoor && (t < 0.12 || t > 0.88)) continue;
      out.push({
        t,
        v: h * 0.36,
        w: 0.48 + rank * 0.03,
        h: clamp(h * 0.42, 1.85, 2.75),
        isArched: true,
        kind: "window",
      });
    }
    return out;
  }

  #drumCasementOpenings(h: number, hasDoor: boolean): Opening[] {
    const { rank } = this.#site;
    const tiers = h > 5.4 ? [1.05, h * 0.58] : [h * 0.44];
    const count = 4 + Math.min(2, rank);
    const out: Opening[] = [];
    for (const [ti, v] of tiers.entries()) {
      for (let i = 0; i < count; i++) {
        const t = (i + (ti % 2) * 0.5 + 0.5) / count;
        if (hasDoor && ti === 0 && (t < 0.14 || t > 0.86)) continue;
        out.push({
          t: t % 1,
          v,
          w: 0.72 + rank * 0.04,
          h: 1.08,
          isArched: false,
          kind: "window",
        });
      }
    }
    return out;
  }

  #drumOculusSlits(h: number, hasDoor: boolean): Opening[] {
    const slits = winding(this.#site.draws("oculus-slits"), {
      from: 1.4,
      to: h * 0.64,
      every: 1.6,
      w: 0.24,
      h: 0.82,
      start: 0.18,
      turn: 0.26,
      slits: 0.8,
      stairs: 1,
    });
    return slits.filter(
      (s) => !(hasDoor && s.v < 2.6 && (s.t < 0.15 || s.t > 0.85)),
    );
  }

  /** Dresses openings on a sheet using the chosen window rhythm's shutters, boxes & hoods. */
  #dressOpenings(
    sheet: Sheet,
    openings: readonly Opening[],
    standing: ((t: number, v: number) => number) | undefined,
  ): void {
    const rhythm = this.#axes.windowRhythm;
    const isShutters = rhythm === "shuttered-casements";
    const isLancets = rhythm === "tall-lancets";
    fit(this.#site, sheet, openings, this.#site.draws("dress"), {
      standing,
      lit: 0.78,
      box: isShutters ? 0.85 : 0.35,
      shutter: isShutters ? 0.9 : 0,
      hood: isLancets ? 0.85 : 0.15,
      deep: 0.24,
    });
  }

  /** Adds mid-height stone string course and top corbeled cornice ring to a round drum. */
  #drumCorniceAndBelt(
    sheet: Sheet,
    _r: number,
    _topR: number,
    h: number,
    field: ((t: number, v: number) => number) | undefined,
  ): void {
    const site = this.#site;
    ring(site, sheet, h * 0.55, {
      h: 0.24,
      out: 0.14,
      deep: 0.36,
      seed: this.#seed + 53,
      gone: site.decay * 0.16,
      field,
    });
    corbels(site, sheet, h - 0.04, {
      h: 0.44,
      out: 0.34,
      every: 0.68,
      seed: this.#seed + 131,
      gone: site.decay * 0.14,
    });
    ring(site, sheet, h + 0.06, {
      h: 0.24,
      out: 0.38,
      deep: 0.62,
      seed: this.#seed + 139,
      gone: site.decay * 0.14,
    });
  }

  /** Applies 3D surface ornaments specific to the chosen `windowRhythm` around a round drum. */
  #applyWindowRhythmToDrum(center: Vec3, radius: number, h: number): void {
    const rhythm = this.#axes.windowRhythm;
    if (rhythm === "clerestory-arches") {
      const count = at5([4, 5, 6, 7, 8], this.#site.rank);
      this.#radialClerestory(
        [center[0], center[1] + h * 0.56, center[2]],
        radius,
        clamp(h * 0.36, 1.5, 2.3),
        count,
      );
    } else if (rhythm === "oculus-portholes") {
      const count = at5([5, 6, 6, 8, 8], this.#site.rank);
      this.#oculusRing(
        [center[0], center[1] + h * 0.74, center[2]],
        radius,
        count,
      );
    } else if (rhythm === "tall-lancets") {
      // Rhythmic stone buttress ribs flanking the tall lancet bays.
      const count = 4;
      for (let i = 0; i < count; i++) {
        const a = ((i + 0.5) / count) * TAU;
        const pose = frameAt(
          center[0] + Math.sin(a) * (radius + 0.02),
          center[1],
          center[2] + Math.cos(a) * (radius + 0.02),
          a,
        );
        buttress(this.#site, pose, {
          h: h * 0.66,
          w: 0.42,
          deep: 0.56,
          seed: this.#seed + 91 + i * 7,
          foot: -this.#plinthH - this.#sink * 0.55,
        });
      }
    }
  }

  /** Radial ring of curved `glass-arch` clerestory bays wrapping the upper drum. */
  #radialClerestory(
    center: Vec3,
    radius: number,
    archH: number,
    count: number,
  ): void {
    const site = this.#site;
    const archW = clamp(((TAU * radius) / count) * 0.56, 1.05, 1.68);
    const frameKind = this.#vernacular.isTimberFramed ? "timber" : "iron";
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5) / count) * TAU;
      const archForm = glassArch(
        {
          age: this.#age,
          seed: this.#seed + 80 + i * 11,
          width: archW,
          height: archH,
          depth: 0.22,
          bays: 2,
          frame: frameKind,
          lit: false,
        },
        site.parts,
      );
      mountPart(
        { paint: site.paint, parts: site.parts },
        archForm,
        [
          center[0] + Math.sin(a) * (radius + 0.04),
          center[1],
          center[2] + Math.cos(a) * (radius + 0.04),
        ],
        a,
      );
    }
  }

  /** Circular brass/stone-rimmed oculus porthole windows ringing the upper observation tier. */
  #oculusRing(center: Vec3, radius: number, count: number): void {
    const site = this.#site;
    const r = clamp(radius * 0.2, 0.42, 0.64);
    const ringRow = site.isRuined ? R.dark : this.#vernacular.metalRow;
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5) / count) * TAU;
      const pose = frameAt(
        center[0] + Math.sin(a) * (radius + 0.05),
        center[1],
        center[2] + Math.cos(a) * (radius + 0.05),
        a,
      );
      const j = site.joiner(pose);
      // Carved stone outer surround + brass inner porthole bezel.
      const segs = 12;
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * TAU;
        const a1 = ((s + 1) / segs) * TAU;
        j.bar(
          [Math.sin(a0) * (r + 0.09), Math.cos(a0) * (r + 0.09), 0.02],
          [Math.sin(a1) * (r + 0.09), Math.cos(a1) * (r + 0.09), 0.02],
          0.1,
          site.hue.trim,
          site.hue.tone + 0.03,
        );
        j.bar(
          [Math.sin(a0) * r, Math.cos(a0) * r, 0.06],
          [Math.sin(a1) * r, Math.cos(a1) * r, 0.06],
          0.055,
          ringRow,
          0.04,
        );
      }
      // Cross mullions & warm glowing glass disc (cold dark slate at age 4).
      j.bar([-r, 0, 0.07], [r, 0, 0.07], 0.036, R.dark, 0.06);
      j.bar([0, -r, 0.07], [0, r, 0.07], 0.036, R.dark, 0.06);
      j.add(
        cylinderOf(r * 0.94, r * 0.94, 0.06, 16)
          .turnedX(Math.PI / 2)
          .shifted(0, 0, 0.01),
        site.isRuined ? R.slate : R.glass,
        site.isRuined ? -0.14 : 0.14,
      );
    }
  }

  /** Dark oak half-timbering posts, belt rails & braces wrapping a plastered round drum. */
  #roundTimberFrieze(center: Vec3, radius: number, h: number): void {
    const j = this.#site.joiner(frameAt(center[0], center[1], center[2], 0));
    const posts = 12;
    for (let i = 0; i < posts; i++) {
      const a0 = (i / posts) * TAU;
      const a1 = ((i + 1) / posts) * TAU;
      const [x0, z0] = [Math.sin(a0) * radius, Math.cos(a0) * radius];
      const [x1, z1] = [Math.sin(a1) * radius, Math.cos(a1) * radius];
      j.bar([x0, 0, z0], [x0, h, z0], 0.11, R.timber, -0.02);
      j.bar([x0, 0.06, z0], [x1, 0.06, z1], 0.12, R.timber, 0.02);
      j.bar([x0, h - 0.06, z0], [x1, h - 0.06, z1], 0.12, R.timber, 0.02);
      if (i % 2 === 0) {
        j.bar([x0, h * 0.1, z0], [x1, h * 0.9, z1], 0.085, R.timber, -0.04);
      }
    }
  }

  /** Elevated stone-and-timber arched skybridge joining twin observatory drums. */
  #skybridge(from: Vec3, to: Vec3, y: number, seed: number): void {
    const site = this.#site;
    const draw = this.#draw;
    const wide = 1.85;
    const by = sub(to, from);
    const long = Math.max(1.8, Math.hypot(by[0], by[2]));
    const frame = frameAt(
      (from[0] + to[0]) * 0.5,
      0,
      (from[2] + to[2]) * 0.5,
      Math.atan2(-by[2], by[0]),
    );
    const low = Math.max(this.#plinthH + 0.4, y - long * 0.45 - 0.35);
    const arch: Opening = {
      t: 0.5,
      v: low - 0.8,
      w: long * 0.8,
      h: y - low + 0.55,
      isArched: true,
      kind: "bare",
    };
    const high = y + 2.15;
    const wins: Opening[] = [0.28, 0.5, 0.72].map((t) => ({
      t,
      v: y + 0.62,
      w: 0.48,
      h: 1.05,
      isArched: true,
      kind: "window",
    }));
    const front = within(frame, frameAt(0, 0, wide * 0.5, 0));
    const back = within(frame, frameAt(0, 0, -wide * 0.5, Math.PI));
    const sheets = [front, back].map((at, k) =>
      flatOf(at, long + 0.5, low, high, seed + k),
    );
    for (const [k, sheet] of sheets.entries()) {
      raise(site, sheet, seed + k, {
        openings: [arch, ...wins],
        thick: k > 0 ? 0.2 : wide,
        hasInside: false,
        ivy: 0.28,
        base: -4,
        cell: 0.26,
        ledges: [y],
      });
      fit(site, sheet, wins, draw, { lit: 0.85, box: 0.5 });
      ring(site, sheet, y + 0.1, { h: 0.2, out: 0.1, seed });
    }
    const reach = wide * 0.5 + 0.28;
    const slope = Math.hypot(reach, 1.15);
    const whole = long + 0.45;
    for (const s of SIDES) {
      const sheet = sheetOf(frame, {
        at: (t, v) => [
          s * (t - 0.5) * whole,
          high - 0.1 + 1.15 * (v / slope),
          s * reach * (1 - v / slope),
        ],
        low: 0,
        high: slope,
        long: () => whole,
        isClosed: false,
        find: ([x, , z]) => [
          clamp((s * x) / whole + 0.5),
          (1 - Math.abs(z) / reach) * slope,
        ],
      });
      roofOver(site, sheet, seed + 3 + s, {
        green: 0.28,
        kind: this.#vernacular.roof,
      });
    }
    const [face] = sheets as [Sheet];
    garland(
      site,
      [face.at(0.04, y + 0.18), face.at(0.96, y + 0.18)],
      seed + 4,
      {
        per: 130,
        drop: 1.2,
        bare: 0.34,
        wide: 0.22,
      },
    );
  }

  /** Dispatches 1 of 4 silhouette-breaking attachments snapped via `SlotLedger`. */
  #buildAttachment(body: BuiltBody): void {
    switch (this.#axes.attachment) {
      case "wrap-balcony":
        this.#attachWrapBalcony(body);
        break;
      case "spiral-stair-turret":
        this.#attachSpiralStairTurret(body);
        break;
      case "chart-wing-chimney":
        this.#attachChartWingAndChimney(body);
        break;
      case "arched-porch-stair":
        this.#attachArchedPorchAndPerch(body);
        break;
    }
  }

  /** Attachment 1: Cantilevered upper viewing balcony with tripod spotting scope & hanging ivy. */
  #attachWrapBalcony(body: BuiltBody): void {
    const site = this.#site;
    const y = body.bodyCenter[1] + body.drumH * 0.58;
    const innerR = body.bodyRadius * 0.98;
    const outerR = innerR + 0.92 + site.rank * 0.08;
    const frame = frameAt(body.bodyCenter[0], y, body.bodyCenter[2], 0);
    balcony(site, frame, innerR, outerR, this.#site.draws("balcony"));
    // Age-scaled ivy garland: airy and light at thriving age 0, fuller and cascading at ages 2..4.
    const arc: Vec3[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = lerp(-0.95, 0.95, i / 8);
      arc.push([
        body.bodyCenter[0] + Math.sin(a) * (outerR + 0.04),
        y + 0.04,
        body.bodyCenter[2] + Math.cos(a) * (outerR + 0.04),
      ]);
    }
    garland(site, arc, this.#seed + 247, {
      per: at5([145, 125, 95, 65, 45], site.care),
      drop: at5([1.15, 0.98, 0.78, 0.58, 0.42], site.care),
      bare: at5([0.28, 0.34, 0.42, 0.54, 0.65], site.care),
      wide: at5([0.24, 0.22, 0.2, 0.18, 0.16], site.care),
      size: at5([0.082, 0.08, 0.076, 0.072, 0.068], site.care),
    });
    // Brass tripod spotting scope perched on the outer balcony walk.
    const sa = this.#side * 0.62;
    buildTripodScope(
      site,
      frameAt(
        body.bodyCenter[0] + Math.sin(sa) * (innerR + 0.48),
        y + 0.02,
        body.bodyCenter[2] + Math.cos(sa) * (innerR + 0.48),
        sa,
      ),
      this.#vernacular.metalRow,
    );
  }

  /** Attachment 2: Slim exterior spiral stair turret with pointed witch-hat cap & deep footing. */
  #attachSpiralStairTurret(body: BuiltBody): void {
    const site = this.#site;
    const tr = clamp(body.bodyRadius * 0.42, 1.05, 1.65);
    const th = body.drumH * 1.08 + 1.1;
    const angle = this.#side * 1.15;
    const dist = body.bodyRadius + tr * 0.52;
    const tx = body.bodyCenter[0] + Math.sin(angle) * dist;
    const tz = body.bodyCenter[2] + Math.cos(angle) * dist;
    const box = {
      min: [tx - tr, 0, tz - tr] as const,
      max: [tx + tr, body.plinthH + th, tz + tr] as const,
      tag: "turret" as const,
    };
    const finalX = this.#ledger.tryClaim(box)
      ? tx
      : body.bodyCenter[0] - Math.sin(angle) * dist;
    const finalZ =
      this.#ledger.all.at(-1) === box
        ? tz
        : body.bodyCenter[2] - Math.cos(angle) * dist * 0.55;
    turret(
      site,
      frameAt(finalX, body.plinthH * 0.6, finalZ, 0),
      site.draws("stair-turret"),
      {
        radius: tr,
        tall: th,
        foot: -body.plinthH - this.#sink,
        seed: this.#seed + 317,
        shape: "witch",
        steep: 2.35,
        kind: this.#vernacular.roof,
        ivy: at5([0.5, 0.4, 0.28, 0.16, 0.2], site.care),
      },
    );
  }

  /** Attachment 3: Gabled scholar's chart-room wing (or garden study bay) + tall stone chimney stack. */
  #attachChartWingAndChimney(body: BuiltBody): void {
    const site = this.#site;
    if (this.#axes.bodyPlan === "hillside-vaulted-wing") {
      // Already has a main vaulted wing: add a tall masonry chimney & compact garden turret on the opposite shoulder!
      const cx = body.bodyCenter[0] + this.#side * (body.bodyRadius * 0.92);
      const cz = body.bodyCenter[2] - body.bodyRadius * 0.35;
      stack(site, frameAt(cx, body.plinthH, cz, 0), {
        w: 0.78,
        y: [-this.#sink * 0.5, body.drumH * 0.85],
        seed: this.#seed + 291,
      });
      this.#attachWrapBalcony(body);
      return;
    }

    const ww = 3.1 + site.rank * 0.36;
    const wl = 4.0 + site.rank * 0.44;
    const wh = 2.65 + site.rank * 0.18;
    const side =
      this.#axes.bodyPlan === "twin-linked-domes" ? -this.#side : this.#side;
    const wx = body.bodyCenter[0] + side * (body.bodyRadius + ww * 0.38);
    const wz = -0.35;
    const yaw = side * 0.08;
    house(site, frameAt(wx, body.plinthH * 0.3, wz, yaw), {
      w: ww,
      l: wl,
      h: wh,
      rise: ww * (0.64 + (this.#vernacular.roofPitch - 0.9) * 0.2),
      seed: this.#seed + 281,
      foot: -body.plinthH - this.#sink,
      isPlastered: this.#vernacular.wallSkin === "plaster",
      isTimbered: this.#vernacular.isTimberFramed,
      hasDoor: true,
      hasChimney: true,
      roof: this.#vernacular.roof,
      ivy: at5([0.44, 0.36, 0.28, 0.16, 0.22], site.care),
      lit: 0.88,
    });
    site.solids.push({
      at: [wx, wh * 0.5 + body.plinthH * 0.3, wz],
      half: [ww * 0.5, wh * 0.55, wl * 0.5],
      turn: yaw,
    });
  }

  /** Attachment 4: Projecting arched stone entrance porch with stairs & upper flower-box stone perch. */
  #attachArchedPorchAndPerch(body: BuiltBody): void {
    const site = this.#site;
    const draw = this.#draw;
    const [dx, dy, dz] = body.doorwayAt;
    const gap = {
      w: 1.15 + site.rank * 0.06,
      h: 2.15 + site.rank * 0.08,
      isArched: true,
    };
    const porchBase = frameAt(dx, dy, dz + 0.18, 0);
    const front = portal(site, porchBase, gap, 0.95, this.#seed + 341, draw);
    door(site, front, gap, draw, { deep: 0.36 });
    // Deep masonry porch footing reaching down to -sink so porch never floats on slopes.
    site
      .joiner()
      .box(
        [dx, dy * 0.5 - this.#sink * 0.45, dz + 0.65],
        [gap.w + 1.55, dy + this.#sink * 0.9, 1.45],
        site.hue.main,
        site.hue.tone - 0.12,
      );
    steps(site, frameAt(dx, -0.18, dz + 1.32, 0), {
      wide: gap.w + 1.15,
      rise: dy + 0.26,
      seed: this.#seed + 349,
      land: 0.68,
    });

    // Cantilevered stone perch balcony with iron rail & blooming flower pots on the upper flank.
    const perchA = this.#side * 0.72;
    const perchY = body.bodyCenter[1] + body.drumH * 0.52;
    const perchPose = frameAt(
      body.bodyCenter[0] + Math.sin(perchA) * (body.bodyRadius + 0.06),
      perchY,
      body.bodyCenter[2] + Math.cos(perchA) * (body.bodyRadius + 0.06),
      perchA,
    );
    this.#stonePerchBalcony(
      perchPose,
      clamp(body.bodyRadius * 0.68, 1.45, 2.2),
    );
  }

  /** Carved stone bracketed perch balcony with dark iron railing and flower pots. */
  #stonePerchBalcony(frame: Matrix4, w: number): void {
    const site = this.#site;
    const j = site.joiner(frame);
    j.box(
      [0, -0.08, 0.42],
      [w, 0.16, 0.95],
      site.hue.trim,
      site.hue.tone + 0.02,
    );
    for (const s of SIDES) {
      j.box(
        [s * w * 0.36, -0.32, 0.28],
        [0.22, 0.32, 0.58],
        site.hue.trim,
        -0.06,
      );
      j.box(
        [s * w * 0.36, -0.54, 0.16],
        [0.18, 0.22, 0.32],
        site.hue.trim,
        -0.1,
      );
    }
    for (let i = 0; i <= 6; i++) {
      const x = (i / 6 - 0.5) * (w - 0.12);
      j.box([x, 0.42, 0.84], [0.045, 0.86, 0.045], R.dark, 0.1);
    }
    j.box([0, 0.84, 0.84], [w, 0.06, 0.06], R.dark, 0.12);
    for (const s of SIDES) {
      j.box(
        [s * (w * 0.5 - 0.05), 0.84, 0.42],
        [0.06, 0.06, 0.84],
        R.dark,
        0.12,
      );
      if (site.care >= 2) {
        ledgeBush(
          site,
          placeIn(frame, s * w * 0.3, 0.2, 0.55),
          0.26,
          this.#seed + (s > 0 ? 371 : 377),
          { n: 120, bloom: site.rose },
        );
      }
    }
    garland(
      site,
      [
        placeIn(frame, -w * 0.46, 0.04, 0.86),
        placeIn(frame, w * 0.46, 0.04, 0.86),
      ],
      this.#seed + 383,
      { per: 140, drop: 0.9, bare: 0.22, wide: 0.24, size: 0.075 },
    );
  }

  /** Warm astronomer's desk lamp inside the turret & wrought-iron entry lantern grounded on the plinth. */
  #interiorAndEntryLamps(body: BuiltBody): void {
    const site = this.#site;
    if (site.isRuined) return;
    site.lamps.push({
      at: [
        body.bodyCenter[0],
        body.bodyCenter[1] + body.drumH * 0.72,
        body.bodyCenter[2],
      ],
      reach: lerp(9.8, 5.0, site.decay),
    });
    const post = lanternPost(
      {
        age: this.#age,
        seed: this.#seed + 241,
        height: 2.65,
        material: this.#vernacular.isTimberFramed ? "timber" : "iron",
        arm: "scroll",
        reach: 7.4,
      },
      site.parts,
    );
    const isTerrace =
      this.#axes.bodyPlan === "twin-linked-domes" ||
      this.#axes.bodyPlan === "hillside-vaulted-wing";
    const lx = isTerrace
      ? body.doorwayAt[0] - this.#side * 1.85
      : -this.#side * (body.bodyRadius * 0.62 + 0.55);
    const lz = isTerrace ? body.doorwayAt[2] + 0.65 : body.doorwayAt[2] + 0.52;
    const ly = isTerrace ? body.plinthH : body.plinthH * 0.72;
    // Grounded stone mounting pier under the lantern so it never hovers on steep hillsides.
    site
      .joiner()
      .box(
        [lx, (ly - this.#sink * 0.65) * 0.5, lz],
        [0.48, ly + this.#sink * 0.65, 0.48],
        site.hue.trim,
        site.hue.tone - 0.04,
      );
    mountPart(
      {
        paint: site.paint,
        parts: site.parts,
        solids: site.solids,
        lamps: site.lamps,
      },
      post,
      [lx, ly, lz],
      this.#side * 0.35,
    );
  }

  /** Grounded stone sundial/celestial marker, lush foot beds, and ruin rubble/weeds. */
  #grounds(body: BuiltBody): void {
    const site = this.#site;
    const isTerrace =
      this.#axes.bodyPlan === "twin-linked-domes" ||
      this.#axes.bodyPlan === "hillside-vaulted-wing";
    const sx = isTerrace
      ? body.doorwayAt[0] + this.#side * 1.95
      : this.#side * (body.bodyRadius * 0.68 + 0.6);
    const sz = isTerrace ? body.doorwayAt[2] + 0.62 : body.doorwayAt[2] + 0.48;
    const sy = isTerrace ? body.plinthH : body.plinthH * 0.66;
    site.paint.wood.add(
      boxOf(0.56, sy + this.#sink * 0.6, 0.56).shifted(
        sx,
        (sy - this.#sink * 0.6) * 0.5,
        sz,
      ),
      site.hue.trim,
      -0.06,
    );
    site.paint.wood.add(
      cylinderOf(0.14, 0.18, 0.82, 10).shifted(sx, sy + 0.42, sz),
      site.hue.trim,
      0,
    );
    site.paint.wood.add(
      cylinderOf(0.28, 0.26, 0.08, 12).shifted(sx, sy + 0.86, sz),
      site.isRuined ? R.moss : this.#vernacular.metalRow,
      site.isRuined ? -0.14 : 0.02,
    );

    footBeds(site, site.draws("beds"), body.plinthR * 1.04, {
      n: 9 + site.rank * 2,
      clear: 0.66,
    });
    if (site.isDerelict) {
      rubble(
        site,
        site.draws("rubble"),
        (site.isRuined ? 10 : 4) + site.rank * 2,
        (d) => {
          const a = Math.PI + wobble(d, 2.2);
          const dist = body.plinthR * lerp(0.95, 1.32, d());
          return [Math.sin(a) * dist, Math.cos(a) * dist];
        },
        { size: 0.46 },
      );
      scatterBaseWeeds(site, body.plinthR * 0.96, 32, this.#seed + 410);
    }
  }
}

/**
 * Builds a compositional procedural Observatory composed across 5 independent
 * axes (body plan, roof/instrument crown, material family, annex/balcony/stair
 * attachment, and window rhythm) on a deep slope-extending stone retaining plinth.
 */
export function observatory(asked: ObservatoryAsked, parts: Parts): Form {
  const axes = resolveObservatoryAxes(asked);
  const vernacular = VERNACULARS[axes.materialFamily];
  const { site, draw, seed } = openBuilding(
    "observatory",
    asked,
    {
      stone: vernacular.stone,
      roof: vernacular.roof,
      build: axes.build,
    },
    parts,
  );
  const frontZ = new ObservatoryBuilder(
    site,
    draw,
    seed,
    axes,
    asked.land,
    asked.slitYaw,
  ).build();
  return finishBuilding(site, frontZ);
}
