// Four distinct compositional roof & astronomical instrument crowns for
// Observatories: copper-ribbed split dome, slate conical cupola with telescope
// dormer, open brass armillary deck, and jettied timber-shingle lantern.

import { TAU, type Vec3, clamp, drawsFrom, fbm, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, coneOf, cylinderOf, sphereOf } from "../bodies.ts";
import type { Age } from "../form.ts";
import type { Vernacular } from "../grammar/index.ts";
import { Joiner } from "../home/joiner.ts";
import { frameAt, placeIn, wayIn, within } from "../home/space.ts";
import { SIDES } from "../home/volumes.ts";
import { corbels } from "../landmark/courses.ts";
import { floor } from "../landmark/ground.ts";
import { roundRoof } from "../landmark/roofs.ts";
import { merlons } from "../landmark/round.ts";
import type { Sheet } from "../landmark/sheet.ts";
import type { Site } from "../landmark/site.ts";
import { cupola, roundWall } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import { Surface, gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";

export const CROWN_STYLES = [
  "copper-split-dome",
  "slate-conical-cupola",
  "open-armillary-deck",
  "timber-shingle-lantern",
] as const;

export type CrownStyle = (typeof CROWN_STYLES)[number];

export interface CrownMount {
  readonly center: Vec3;
  readonly radius: number;
  readonly domeH: number;
  readonly slitYaw: number;
  readonly seed: number;
  readonly age: Age;
  readonly vernacular: Vernacular;
  /** Optional drum wall sheet directly underneath the crown (for corbels/cornice). */
  readonly topSheet?: Sheet;
  /** Local height on `topSheet` where the cornice sits. */
  readonly topSheetY?: number;
}

/** Dispatches the selected compositional roof/instrument crown onto any tower mount. */
export function buildObservatoryCrown(
  site: Site,
  style: CrownStyle,
  mount: CrownMount,
): void {
  switch (style) {
    case "copper-split-dome": {
      buildCopperSplitDome(site, mount);
      break;
    }
    case "slate-conical-cupola": {
      buildSlateConicalCupola(site, mount);
      break;
    }
    case "open-armillary-deck": {
      buildOpenArmillaryDeck(site, mount);
      break;
    }
    case "timber-shingle-lantern": {
      buildTimberShingleLantern(site, mount);
      break;
    }
  }
}

/** 1. Ribbed copper/patina split dome with sliding shutters, brass refractor & weathervane. */
export function buildCopperSplitDome(site: Site, mount: CrownMount): void {
  const { center, radius, domeH, slitYaw, seed, vernacular } = mount;
  const draw = drawsFrom(seed + 161);
  const frame = frameAt(center[0], center[1], center[2], 0);
  const yTrack = center[1];
  const track = cylinderOf(radius + 0.12, radius + 0.16, 0.36, 24).shifted(
    center[0],
    yTrack + 0.18,
    center[2],
  );
  site.paint.wood.add(track, R.dark, 0.06);
  floor(site, frameAt(center[0], yTrack + 0.08, center[2], 0), radius - 0.1, {
    row: R.timber,
    tone: -0.14,
    seed: seed + 143,
  });

  const y0 = yTrack + 0.34;
  const r = radius + 0.06;
  const panels = 12;
  const slitHalf = 0.24;
  const domePoint = (az: number, elev: number): Vec3 => {
    const cosE = Math.cos(elev);
    return [
      center[0] + Math.sin(az) * r * cosE,
      y0 + Math.sin(elev) * domeH,
      center[2] + Math.cos(az) * r * cosE,
    ];
  };

  paintDomePanels(site, mount, { panels, slitHalf, domePoint, draw });
  buildDomeRibs(site, mount, { panels, slitHalf, domePoint });
  buildDomeShuttersAndGlow(site, mount, { slitHalf, domePoint, draw });

  buildTelescopeBarrel(site, {
    pivot: [center[0], yTrack + domeH * 0.44, center[2]],
    baseY: yTrack + 0.08,
    yaw: slitYaw,
    elev: site.isRuined ? 0.18 : 0.62,
    length: radius * 1.48,
    barrelR: clamp(radius * 0.11, 0.22, 0.38),
    brassRow: vernacular.metalRow,
  });

  buildCelestialWeathervane(
    site,
    within(frame, frameAt(0, 0.34 + domeH, 0, slitYaw + 0.4)),
    vernacular.metalRow,
  );
}

interface DomeGeom {
  readonly panels: number;
  readonly slitHalf: number;
  readonly domePoint: (az: number, elev: number) => Vec3;
  readonly draw: Draw;
}

function paintDomePanels(
  site: Site,
  mount: CrownMount,
  { panels, slitHalf, domePoint, draw }: DomeGeom,
): void {
  const { slitYaw, age } = mount;
  const breachChance = ([0, 0, 0.09, 0.22, 0.38] as const)[age];
  const tarnishCut = ([1, 1, 0.56, 0.48, 0.42] as const)[age];
  for (let i = 0; i < panels; i++) {
    const az0 = slitYaw + slitHalf + ((TAU - slitHalf * 2) * i) / panels;
    const az1 = slitYaw + slitHalf + ((TAU - slitHalf * 2) * (i + 1)) / panels;
    for (let tier = 0; tier < 3; tier++) {
      const e0 = (tier / 3) * (Math.PI * 0.47);
      const e1 = ((tier + 1) / 3) * (Math.PI * 0.47);
      if (draw() < breachChance) continue;
      addDomePanel(
        site,
        mount,
        domePoint,
        [az0, az1, e0, e1],
        [i, tier],
        tarnishCut,
        draw,
      );
    }
  }
}

function addDomePanel(
  site: Site,
  { seed, age, vernacular }: CrownMount,
  domePoint: (az: number, elev: number) => Vec3,
  [az0, az1, e0, e1]: readonly [number, number, number, number],
  [i, tier]: readonly [number, number],
  tarnishCut: number,
  draw: Draw,
): void {
  // Traverse u from az0 to az1 and v from e1 to e0 so normals face outward.
  const mesh = gridOf(
    (u, v) => domePoint(lerp(az0, az1, u), lerp(e1, e0, v)),
    3,
    3,
  );
  const patina = fbm(i * 0.7 + seed, tier * 1.1, 2);
  const isTarnished = patina > tarnishCut || (site.isRuined && draw() < 0.45);
  site.paint.washes.push({
    mesh,
    row: isTarnished ? R.rust : vernacular.domeMain,
    second: {
      row: age >= 2 ? R.moss : vernacular.domeAlt,
      mix: Array.from({ length: mesh.count }, (_, idx) =>
        clamp(0.26 + site.decay * 0.42 + (idx % 3) * 0.1, 0, 1),
      ),
    },
    shift: (site.isRuined ? -0.1 : -0.03 * site.decay) + wobble(draw, 0.07),
    patch: 1.1,
    rough: 0.07,
  });
}

function buildDomeRibs(
  site: Site,
  mount: CrownMount,
  { panels, slitHalf, domePoint }: Omit<DomeGeom, "draw">,
): void {
  const { center, slitYaw, age, vernacular } = mount;
  const j = site.joiner();
  const ribRow = site.isRuined ? R.dark : vernacular.domeRib;
  for (let i = 0; i <= panels; i++) {
    const az = slitYaw + slitHalf + ((TAU - slitHalf * 2) * i) / panels;
    for (let k = 0; k < 8; k++) {
      const e0 = (k / 8) * (Math.PI * 0.48);
      const e1 = ((k + 1) / 8) * (Math.PI * 0.48);
      j.bar(domePoint(az, e0), domePoint(az, e1), 0.075, ribRow, -0.04);
    }
  }
  // Exposed inner oak ribs visible through breached copper plates from age >= 2.
  if (age < 2) return;
  const inner = (az: number, elev: number): Vec3 => {
    const p = domePoint(az, elev);
    return [
      center[0] + (p[0] - center[0]) * 0.93,
      p[1] - 0.08,
      center[2] + (p[2] - center[2]) * 0.93,
    ];
  };
  for (let i = 0; i < panels; i++) {
    const az = slitYaw + slitHalf + ((TAU - slitHalf * 2) * (i + 0.5)) / panels;
    for (let k = 0; k < 6; k++) {
      j.bar(
        inner(az, (k / 6) * 1.4),
        inner(az, ((k + 1) / 6) * 1.4),
        0.08,
        R.timber,
        -0.08,
      );
    }
  }
}

function buildDomeShuttersAndGlow(
  site: Site,
  mount: CrownMount,
  { slitHalf, domePoint, draw }: Omit<DomeGeom, "panels">,
): void {
  const { center, slitYaw, vernacular } = mount;
  const j = site.joiner();
  for (const s of SIDES) {
    const az = slitYaw + s * slitHalf;
    for (let k = 0; k < 8; k++) {
      const e0 = (k / 8) * (Math.PI * 0.48);
      const e1 = ((k + 1) / 8) * (Math.PI * 0.48);
      j.bar(domePoint(az, e0), domePoint(az, e1), 0.11, R.dark, 0.06);
    }
    const sAz0 = slitYaw + s * (slitHalf + 0.04);
    const sAz1 = slitYaw + s * (slitHalf + 0.24);
    const skew = site.isRuined ? wobble(draw, 0.08) : 0;
    const shutterMesh = gridOf(
      (u, v) => {
        const p = domePoint(lerp(sAz0, sAz1, u) + skew, lerp(1.38, 0.1, v));
        return [
          center[0] + (p[0] - center[0]) * 1.03,
          p[1] + 0.05,
          center[2] + (p[2] - center[2]) * 1.03,
        ];
      },
      2,
      6,
    );
    site.paint.washes.push({
      mesh: shutterMesh,
      row: site.isRuined ? R.dark : vernacular.domeAlt,
      ...(site.isRuined
        ? {
            second: {
              row: R.moss,
              mix: Array.from({ length: shutterMesh.count }, (_, idx) =>
                clamp(0.55 + (idx % 3) * 0.1, 0, 1),
              ),
            },
          }
        : {}),
      shift: site.isRuined ? -0.18 : -0.06,
      patch: 0.8,
      rough: 0.06,
    });
  }
  if (site.isRuined) return;
  const glowMesh = gridOf(
    (u, v) => {
      const p = domePoint(
        slitYaw + lerp(-slitHalf * 0.85, slitHalf * 0.85, u),
        lerp(1.25, 0.08, v),
      );
      return [
        center[0] + (p[0] - center[0]) * 0.82,
        p[1],
        center[2] + (p[2] - center[2]) * 0.82,
      ];
    },
    2,
    5,
  );
  site.paint.washes.push({
    mesh: glowMesh,
    row: R.room,
    shift: 0.04,
    patch: 1,
    rough: 0.05,
    cast: false,
  });
}

/** 2. Steep concave-flared storybook slate/tile cone pierced by a telescope dormer & glazed cupola. */
function buildSlateConicalCupola(site: Site, mount: CrownMount): void {
  const { center, radius, slitYaw, seed, vernacular } = mount;
  const baseFrame = frameAt(center[0], center[1], center[2], 0);
  const coneH = radius * (1.42 + (vernacular.roofPitch - 0.9) * 0.45);
  // Wide overhanging timber eaves ring beneath the steep cone.
  const eaveRing = cylinderOf(radius + 0.34, radius + 0.42, 0.22, 24).shifted(
    center[0],
    center[1] + 0.06,
    center[2],
  );
  site.paint.wood.add(eaveRing, R.timber, -0.06);

  // Steep witch-hat shingled roof (slate or warm terracotta tile).
  roundRoof(site, frameAt(center[0], center[1] + 0.04, center[2], 0), {
    radius: radius + 0.08,
    tall: coneH,
    seed: seed + 171,
    over: 0.42,
    shape: "witch",
    kind: vernacular.roof,
    green: 0.24,
    hasFinial: false,
    ribs: 8,
  });

  // Projecting telescope dormer bay piercing the sloped roof at mid-height.
  const dormY = center[1] + coneH * 0.24;
  const dormDist = radius * 0.72;
  const dormFrame = frameAt(
    center[0] + Math.sin(slitYaw) * dormDist,
    dormY,
    center[2] + Math.cos(slitYaw) * dormDist,
    slitYaw,
  );
  buildTelescopeDormer(site, dormFrame, radius, vernacular);

  // Glazed miniature octagonal cupola lantern crowning the steep cone apex.
  const cupR = clamp(radius * 0.34, 0.76, 1.35);
  const cupH = clamp(radius * 0.48, 1.15, 1.85);
  const cupY = center[1] + coneH * 0.72;
  cupola(site, frameAt(center[0], cupY, center[2], 0), {
    radius: cupR,
    tall: cupH,
    seed: seed + 183,
    shape: "onion",
    kind: vernacular.roof,
  });

  // Crescent & star brass finial rising from the cupola cap.
  buildCrescentFinial(
    site,
    within(
      baseFrame,
      frameAt(0, coneH * 0.72 + cupH + cupR * 1.12, 0, slitYaw),
    ),
    vernacular.metalRow,
  );
  if (!site.isRuined) {
    site.lamps.push({
      at: [center[0], cupY + cupH * 0.52, center[2]],
      reach: lerp(8.5, 4.5, site.decay),
    });
  }
}

/** 3. Open-sky stone observation deck with parapet/iron balustrade & monumental brass armillary sphere. */
function buildOpenArmillaryDeck(site: Site, mount: CrownMount): void {
  const { center, radius, slitYaw, seed, vernacular } = mount;
  const draw = drawsFrom(seed + 193);
  const y0 = center[1];
  const deckR = radius + 0.36;
  const deckFrame = frameAt(center[0], y0, center[2], 0);

  // Overhanging stone deck slab + paved observation floor.
  const slab = cylinderOf(deckR + 0.08, radius + 0.06, 0.3, 20).shifted(
    center[0],
    y0 + 0.14,
    center[2],
  );
  site.paint.wood.add(slab, site.hue.trim, site.hue.tone);
  floor(site, frameAt(center[0], y0 + 0.28, center[2], 0), deckR - 0.06, {
    row: R.stone,
    tone: -0.05,
    seed: seed + 197,
    tufts: site.isDerelict ? 26 : 0,
  });

  // Alternate between crenellated stone merlons and wrought-iron railing balustrade.
  if (seed % 2 === 0) {
    merlons(
      site,
      frameAt(center[0], y0 + 0.24, center[2], 0),
      deckR - 0.08,
      0.62,
      seed + 201,
    );
  } else {
    buildIronDeckRailing(site, deckFrame, deckR - 0.08, 0.28, 1.02, draw);
  }

  // Monumental central brass armillary sphere on an octagonal stone equatorial pedestal.
  const pedH = clamp(radius * 0.44, 1.05, 1.65);
  const sphereR = clamp(radius * 0.56, 1.25, 2.25);
  const sphereCenterY = y0 + 0.3 + pedH + sphereR * 0.82;
  const j = site.joiner(deckFrame);
  j.add(
    cylinderOf(radius * 0.28, radius * 0.36, pedH, 8).shifted(
      0,
      0.28 + pedH * 0.5,
      0,
    ),
    site.hue.trim,
    site.hue.tone + 0.02,
  );
  j.add(
    cylinderOf(radius * 0.34, radius * 0.34, 0.16, 8).shifted(
      0,
      0.28 + pedH + 0.04,
      0,
    ),
    site.hue.trim,
    site.hue.tone + 0.05,
  );

  // Curved brass cradle holding the armillary sphere (tarnished dark patina in ruin).
  const brass = site.isRuined ? R.moss : vernacular.metalRow;
  const ruinTilt = site.isRuined ? 0.28 : 0;
  const armFrame = within(
    frameAt(center[0], sphereCenterY, center[2], slitYaw),
    new Matrix4().makeRotationZ(ruinTilt),
  );
  const aj = site.joiner(armFrame);
  // Meridian ring (vertical), ecliptic ring (tilted 23.5 deg), equatorial ring (horizontal).
  buildBrassRing(aj, sphereR, 0.075, new Matrix4(), brass, 0.05);
  buildBrassRing(
    aj,
    sphereR * 0.94,
    0.068,
    new Matrix4().makeRotationX(Math.PI * 0.5),
    brass,
    0.02,
  );
  buildBrassRing(
    aj,
    sphereR * 0.88,
    0.062,
    new Matrix4()
      .makeRotationX(Math.PI * 0.5 + 0.42)
      .multiply(new Matrix4().makeRotationY(0.55)),
    brass,
    0.08,
  );
  buildBrassRing(
    aj,
    sphereR * 0.72,
    0.048,
    new Matrix4().makeRotationY(Math.PI * 0.5),
    R.dark,
    0.08,
  );
  // Polar axis arrow piercing through the sphere with gilded solar orb at center.
  const axisFrame = within(armFrame, new Matrix4().makeRotationX(-0.56));
  const pj = site.joiner(axisFrame);
  pj.bar([0, -sphereR * 1.24, 0], [0, sphereR * 1.38, 0], 0.048, R.dark, 0.08);
  pj.add(coneOf(0.14, 0.38, 8).shifted(0, sphereR * 1.48, 0), brass, 0.08);
  pj.add(sphereOf(sphereR * 0.16, 10, 8), brass, 0.1);

  // Small hooded wooden chart-desk & tripod spotting scope on the deck perimeter.
  const boothA = slitYaw + Math.PI * 0.72;
  const bx = center[0] + Math.sin(boothA) * (deckR * 0.56);
  const bz = center[2] + Math.cos(boothA) * (deckR * 0.56);
  const boothFrame = frameAt(bx, y0 + 0.28, bz, boothA + Math.PI);
  const bj = site.joiner(boothFrame);
  bj.box([0, 0.95, 0], [1.25, 1.9, 1.05], R.timber, -0.04);
  bj.add(
    coneOf(0.95, 0.72, 4)
      .turnedY(Math.PI * 0.25)
      .shifted(0, 2.26, 0),
    vernacular.roof === "tile" ? R.clay : R.lead,
    -0.02,
  );
  // Companion brass tripod telescope looking out over the sunlit rail.
  const scopeA = slitYaw - 0.42;
  buildTripodScope(
    site,
    frameAt(
      center[0] + Math.sin(scopeA) * (deckR * 0.62),
      y0 + 0.28,
      center[2] + Math.cos(scopeA) * (deckR * 0.62),
      scopeA,
    ),
    brass,
  );

  // Subtle warm brass deck lantern beside the chart booth.
  if (!site.isRuined) {
    bj.add(sphereOf(0.14, 8, 6).shifted(0, 1.55, 0.58), R.lamp, 0.3);
    site.lamps.push({
      at: placeIn(boothFrame, 0, 1.55, 0.75),
      reach: lerp(9.0, 4.5, site.decay),
    });
  }
}

/** 4. Cantilevered timber-framed glass lantern pavilion topped by a flared shingled pagoda/bell cap. */
function buildTimberShingleLantern(site: Site, mount: CrownMount): void {
  const { center, radius, slitYaw, seed, vernacular, topSheet, topSheetY } =
    mount;
  const y0 = center[1];
  const jettyOut = 0.44 + site.rank * 0.05;
  const wide = radius + jettyOut;
  const lanH = clamp(radius * 0.72, 1.95, 2.85);
  const baseFrame = frameAt(center[0], y0, center[2], 0);

  // Corbeled timber knee struts supporting the jettied lantern floor.
  if (topSheet !== undefined && topSheetY !== undefined) {
    corbels(site, topSheet, topSheetY - 0.02, {
      h: 0.46,
      out: jettyOut + 0.08,
      every: 0.68,
      seed: seed + 211,
      gone: site.decay * 0.14,
    });
  }
  const j = site.joiner(baseFrame);
  const struts = 10;
  for (let i = 0; i < struts; i++) {
    const a = (i / struts) * TAU;
    j.bar(
      [Math.sin(a) * (radius - 0.06), -0.68, Math.cos(a) * (radius - 0.06)],
      [Math.sin(a) * (wide - 0.06), 0.04, Math.cos(a) * (wide - 0.06)],
      0.11,
      R.timber,
      -0.05,
    );
  }
  // Overhanging timber floor deck & lower sill rail.
  floor(site, frameAt(center[0], y0 + 0.05, center[2], 0), wide, {
    row: R.timber,
    tone: -0.09,
    seed: seed + 215,
  });
  const sillWallH = lanH * 0.3;
  const sillProfile = [
    [wide, 0],
    [wide * 1.02, sillWallH],
  ] as const;
  roundWall(site, baseFrame, sillProfile, seed + 219, {
    skin: "boards",
    ivy: 0.08,
    thick: 0.2,
    isClean: true,
    base: -4,
    cell: 0.28,
  });

  // Panoramic wrap-around timber-mullioned astronomer lantern glazing.
  const glassY = y0 + sillWallH;
  const glassH = lanH - sillWallH;
  const bays = 8 + Math.min(4, site.rank);
  for (let i = 0; i < bays; i++) {
    const a = (i / bays) * TAU;
    const nextA = ((i + 1) / bays) * TAU;
    const p0: Vec3 = [Math.sin(a) * wide, sillWallH, Math.cos(a) * wide];
    const p1: Vec3 = [Math.sin(a) * wide, lanH, Math.cos(a) * wide];
    const pNextTop: Vec3 = [
      Math.sin(nextA) * wide,
      lanH,
      Math.cos(nextA) * wide,
    ];
    const pNextBot: Vec3 = [
      Math.sin(nextA) * wide,
      sillWallH,
      Math.cos(nextA) * wide,
    ];
    j.bar(p0, p1, 0.11, R.timber, -0.03);
    j.bar(p1, pNextTop, 0.12, R.timber, 0.02);
    j.bar(p0, pNextBot, 0.1, R.timber, 0.01);
    // Decorative upper mullion cross-bar.
    const midY = sillWallH + glassH * 0.68;
    j.bar(
      [Math.sin(a) * wide, midY, Math.cos(a) * wide],
      [Math.sin(nextA) * wide, midY, Math.cos(nextA) * wide],
      0.055,
      R.timber,
      0.01,
    );
  }

  // Glowing warm glass drum inside the timber lantern (dark shattered slate at age 4).
  const glassDrum = cylinderOf(
    wide * 0.92,
    wide * 0.92,
    glassH * 0.96,
    20,
    1,
    true,
  ).shifted(center[0], glassY + glassH * 0.48, center[2]);
  if (site.isRuined) {
    site.paint.wood.add(glassDrum, R.slate, -0.16);
  } else {
    site.paint.wood.add(glassDrum, R.glass, 0.12);
    site.lamps.push({
      at: [center[0], glassY + glassH * 0.45, center[2]],
      reach: lerp(11.0, 5.5, site.decay),
    });
  }

  // Brass telescope projecting cleanly out through the glazed timber lantern window bay.
  buildTelescopeBarrel(site, {
    pivot: [center[0], glassY + glassH * 0.42, center[2]],
    baseY: y0 + 0.08,
    yaw: slitYaw,
    elev: site.isRuined ? 0.06 : 0.16,
    length: wide * 1.38,
    barrelR: clamp(radius * 0.09, 0.18, 0.3),
    brassRow: vernacular.metalRow,
  });

  // Two-tier stepped shingled onion/bell cap crowning the timber lantern!
  const roofY = y0 + lanH - 0.04;
  const tier1H = wide * 0.62;
  roundRoof(site, frameAt(center[0], roofY, center[2], 0), {
    radius: wide * 1.02,
    tall: tier1H,
    seed: seed + 227,
    over: 0.48,
    shape: "onion",
    kind: vernacular.roof === "tile" ? "tile" : "thatch",
    green: 0.18,
    hasFinial: false,
    ribs: 8,
  });
  const tier2Y = roofY + tier1H * 0.78;
  const tier2R = wide * 0.44;
  const tier2H = tier2R * 1.45;
  const collar = cylinderOf(tier2R, tier2R * 1.06, 0.42, 12).shifted(
    center[0],
    tier2Y + 0.18,
    center[2],
  );
  site.paint.wood.add(collar, R.timber, -0.04);
  roundRoof(site, frameAt(center[0], tier2Y + 0.36, center[2], 0), {
    radius: tier2R,
    tall: tier2H,
    seed: seed + 233,
    over: 0.24,
    shape: "witch",
    kind: vernacular.roof,
    green: 0.12,
    hasFinial: false,
    ribs: 6,
  });

  // Astrolabe spire finial at the very peak.
  buildCrescentFinial(
    site,
    frameAt(center[0], tier2Y + 0.36 + tier2H, center[2], slitYaw),
    vernacular.metalRow,
  );
}

/** Shared stepped gleaming brass refractor telescope on an equatorial pedestal. */
export function buildTelescopeBarrel(
  site: Site,
  spec: {
    readonly pivot: Vec3;
    readonly baseY: number;
    readonly yaw: number;
    readonly elev: number;
    readonly length: number;
    readonly barrelR: number;
    readonly brassRow: number;
  },
): void {
  const { pivot, baseY, yaw, elev, length, barrelR, brassRow } = spec;
  const brass = site.isRuined ? R.dark : brassRow;
  const patinaRow = site.isRuined ? R.moss : brass;
  const toneShift = site.isRuined ? -0.16 : 0;
  const frame = within(
    frameAt(pivot[0], pivot[1], pivot[2], yaw),
    new Matrix4().makeRotationX(-elev),
  );
  const j = site.joiner(frame);
  site.joiner().bar([pivot[0], baseY, pivot[2]], pivot, 0.2, R.dark, 0.04);
  const mainTube = cylinderOf(barrelR * 0.92, barrelR, length * 0.72, 16)
    .turnedX(Math.PI / 2)
    .shifted(0, 0, length * 0.28);
  j.add(mainTube, brass, 0.02 + toneShift);
  const dewShield = cylinderOf(
    barrelR * 1.12,
    barrelR * 1.04,
    length * 0.34,
    16,
  )
    .turnedX(Math.PI / 2)
    .shifted(0, 0, length * 0.74);
  j.add(dewShield, patinaRow, site.isRuined ? -0.14 : 0.08);
  for (const zFrac of [0.1, 0.56, 0.9]) {
    const collar = cylinderOf(barrelR * 1.18, barrelR * 1.18, 0.08, 16)
      .turnedX(Math.PI / 2)
      .shifted(0, 0, length * zFrac);
    j.add(collar, R.dark, 0.08);
  }
  const lens = cylinderOf(barrelR * 0.9, barrelR * 0.9, 0.06, 14)
    .turnedX(Math.PI / 2)
    .shifted(0, 0, length * 0.9);
  j.add(lens, site.isRuined ? R.dark : R.sky, 0.14);
  const bezel = cylinderOf(barrelR * 1.15, barrelR * 1.15, 0.07, 16)
    .turnedX(Math.PI / 2)
    .shifted(0, 0, length * 0.89);
  j.add(bezel, R.dark, 0.08);
  const finder = cylinderOf(barrelR * 0.28, barrelR * 0.3, length * 0.45, 10)
    .turnedX(Math.PI / 2)
    .shifted(barrelR * 0.95, barrelR * 0.75, length * 0.42);
  j.add(finder, patinaRow, site.isRuined ? -0.14 : 0.05);
}

/** Small wooden/copper roof dormer housing a protruding refractor telescope. */
function buildTelescopeDormer(
  site: Site,
  frame: Matrix4,
  radius: number,
  vernacular: Vernacular,
): void {
  const j = site.joiner(frame);
  const w = clamp(radius * 0.42, 1.05, 1.55);
  const h = w * 0.92;
  const deep = radius * 0.62;
  // Cheek walls & dark interior backing.
  for (const s of SIDES) {
    j.box(
      [s * (w * 0.5), h * 0.5, -deep * 0.35],
      [0.12, h, deep],
      R.timber,
      -0.04,
    );
  }
  j.box([0, -0.06, -deep * 0.3], [w + 0.24, 0.14, deep], R.timber, 0.02);
  j.box(
    [0, h * 0.5, -deep * 0.5],
    [w * 0.86, h * 0.88, 0.12],
    site.isRuined ? R.dark : R.room,
    0.04,
  );
  // Gabled copper/slate hood over the telescope hatch.
  const peak = h + w * 0.48;
  for (const s of SIDES) {
    j.bar(
      [0, peak, 0.18],
      [s * (w * 0.62), h - 0.06, 0.18],
      0.11,
      R.timber,
      0.04,
    );
    const roofSlope = gridOf(
      (u, v) => [
        s * lerp(0, w * 0.64, u),
        lerp(peak, h - 0.08, u),
        lerp(0.22, -deep * 0.9, v),
      ],
      2,
      2,
    );
    j.add(
      roofSlope,
      site.isRuined ? R.moss : vernacular.domeMain,
      site.isRuined ? -0.18 : -0.02,
    );
  }
  // Angled brass refractor emerging out of the dormer hatch.
  const scopeOrigin = placeIn(frame, 0, h * 0.42, -0.15);
  const scopeFrame = within(
    frame,
    new Matrix4()
      .makeTranslation(0, h * 0.42, -0.15)
      .multiply(new Matrix4().makeRotationX(site.isRuined ? -0.08 : -0.44)),
  );
  const sj = site.joiner(scopeFrame);
  const br = clamp(radius * 0.08, 0.16, 0.26);
  const len = radius * 0.92;
  const brass = site.isRuined ? R.dark : vernacular.metalRow;
  sj.add(
    cylinderOf(br * 0.92, br, len, 12)
      .turnedX(Math.PI / 2)
      .shifted(0, 0, len * 0.45),
    brass,
    site.isRuined ? -0.12 : 0.06,
  );
  sj.add(
    cylinderOf(br * 1.16, br * 1.16, 0.08, 12)
      .turnedX(Math.PI / 2)
      .shifted(0, 0, len * 0.92),
    R.dark,
    0.08,
  );
  if (!site.isRuined) {
    site.lamps.push({ at: scopeOrigin, reach: 4.5 });
  }
}

/** Compact brass spotting scope on a three-legged timber tripod for decks & balconies. */
export function buildTripodScope(
  site: Site,
  frame: Matrix4,
  brassRow: number,
): void {
  const j = site.joiner(frame);
  const headY = 1.18;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.3;
    j.bar(
      [Math.sin(a) * 0.38, 0, Math.cos(a) * 0.38],
      [0, headY, 0],
      0.042,
      R.timber,
      -0.04,
    );
  }
  const brass = site.isRuined ? R.dark : brassRow;
  const tubeFrame = within(
    frame,
    new Matrix4()
      .makeTranslation(0, headY + 0.08, 0)
      .multiply(new Matrix4().makeRotationX(site.isRuined ? -0.05 : -0.42)),
  );
  const tj = site.joiner(tubeFrame);
  tj.add(
    cylinderOf(0.06, 0.095, 1.12, 10)
      .turnedX(Math.PI / 2)
      .shifted(0, 0, 0.18),
    brass,
    site.isRuined ? -0.12 : 0.06,
  );
  if (site.isRuined) {
    tj.add(
      cylinderOf(0.102, 0.102, 0.22, 10)
        .turnedX(Math.PI / 2)
        .shifted(0, 0, 0.56),
      R.moss,
      -0.16,
    );
  }
  tj.add(
    cylinderOf(0.11, 0.11, 0.06, 10)
      .turnedX(Math.PI / 2)
      .shifted(0, 0, 0.72),
    R.dark,
    0.08,
  );
}

/** Segmented circular brass ring for open armillary spheres. */
function buildBrassRing(
  joiner: ReturnType<Site["joiner"]>,
  radius: number,
  thickness: number,
  rot: Matrix4,
  row: number,
  tone: number,
): void {
  const segs = 24;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU;
    const a1 = ((i + 1) / segs) * TAU;
    const p0 = placeIn(rot, Math.sin(a0) * radius, Math.cos(a0) * radius, 0);
    const p1 = placeIn(rot, Math.sin(a1) * radius, Math.cos(a1) * radius, 0);
    joiner.bar(p0, p1, thickness, row, tone);
  }
}

/** Wrought-iron balustrade railing circling an open observation deck. */
function buildIronDeckRailing(
  site: Site,
  frame: Matrix4,
  railR: number,
  y0: number,
  railH: number,
  draw: Draw,
): void {
  const j = site.joiner(frame);
  const posts = Math.max(12, Math.round((TAU * railR) / 0.62));
  const at = (i: number, dy: number): Vec3 => {
    const a = (i / posts) * TAU;
    return [Math.sin(a) * railR, y0 + dy, Math.cos(a) * railR];
  };
  for (let i = 0; i < posts; i++) {
    if (site.isRuined && draw() < 0.35) continue;
    const foot = at(i, 0);
    const top = at(i, railH);
    const isCorner = i % 3 === 0;
    j.bar(foot, top, isCorner ? 0.065 : 0.038, R.dark, 0.08);
    if (isCorner && !site.isRuined) {
      j.add(
        sphereOf(0.085, 8, 6).shifted(top[0], top[1] + 0.06, top[2]),
        R.gold,
        0.06,
      );
    }
    if (site.isRuined && draw() < 0.42) continue;
    j.bar(at(i, railH), at(i + 1, railH), 0.052, R.dark, 0.09);
    j.bar(at(i, railH * 0.5), at(i + 1, railH * 0.5), 0.032, R.dark, 0.06);
  }
}

/** Wrought-iron celestial weathervane crowning a dome. */
export function buildCelestialWeathervane(
  site: Site,
  frame: Matrix4,
  metalRow: number,
): void {
  const tilt = site.isRuined ? 0.32 : 0;
  const pose = within(frame, new Matrix4().makeRotationZ(tilt));
  const j = site.joiner(pose);
  const metal = site.isRuined ? R.moss : metalRow;
  j.add(coneOf(0.32, 0.28, 12).shifted(0, 0.08, 0), R.dark, 0.06);
  j.bar([0, 0.1, 0], [0, 1.55, 0], 0.042, R.dark, 0.08);
  j.add(sphereOf(0.11, 8, 6).shifted(0, 0.68, 0), metal, 0.04);
  j.bar([-0.55, 1.05, 0], [0.55, 1.05, 0], 0.028, R.dark, 0.08);
  j.bar([0, 1.05, -0.55], [0, 1.05, 0.55], 0.028, R.dark, 0.08);
  const vj = site.isRuined
    ? j
    : new Joiner(
        site.paint.moving({
          kind: "sway",
          pivot: placeIn(pose, 0, 1.38, 0),
          axis: wayIn(pose, 0, 1, 0),
          amp: 0.24,
          speed: 0.7,
          phase: site.draws("vane")() * TAU,
        }).built,
        pose,
      );
  vj.bar([0, 1.38, -0.68], [0, 1.38, 0.72], 0.036, metal, 0.04);
  vj.add(
    coneOf(0.11, 0.28, 6)
      .turnedX(Math.PI / 2)
      .shifted(0, 1.38, 0.8),
    metal,
    0.08,
  );
  const tail = Surface.of(
    [
      [0, 1.38, -0.42],
      [0, 1.56, -0.78],
      [0, 1.2, -0.78],
    ],
    [0, 1, 2],
  );
  vj.add(tail, metal, 0.04);
}

/** Forged-iron & gilded brass astronomical crescent/star finial for cupolas & lanterns. */
function buildCrescentFinial(
  site: Site,
  frame: Matrix4,
  metalRow: number,
): void {
  const tilt = site.isRuined ? -0.34 : 0;
  const pose = within(frame, new Matrix4().makeRotationZ(tilt));
  const j = site.joiner(pose);
  const metal = site.isRuined ? R.moss : metalRow;
  j.add(cylinderOf(0.035, 0.11, 0.45, 8).shifted(0, 0.2, 0), R.dark, 0.08);
  j.bar([0, 0.35, 0], [0, 1.68, 0], 0.036, R.dark, 0.09);
  j.add(sphereOf(0.13, 10, 8).shifted(0, 0.64, 0), metal, 0.06);
  // Small astrolabe halo ring around the spire + gilded star burst at peak.
  buildBrassRing(
    j,
    0.34,
    0.032,
    new Matrix4().makeTranslation(0, 1.22, 0),
    metal,
    0.06,
  );
  j.add(boxOf(0.32, 0.05, 0.05).shifted(0, 1.68, 0), metal, 0.08);
  j.add(boxOf(0.05, 0.32, 0.05).shifted(0, 1.68, 0), metal, 0.08);
}
