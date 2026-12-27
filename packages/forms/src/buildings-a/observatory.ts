// Working Observatory: cylindrical honey-stone turret on a stepped
// `stone-plinth` with arched stone doorway, `glass-arch` clerestory window band,
// ribbed verdigris-copper dome with open viewing slit & brass telescope barrel
// peeking out, wrought-iron roof weathervane, and warm desk lamp glow inside.
// At age 4 copper plates tarnish & breach, vines drape the walls, the vane tilts,
// and the interior darkens (`lamps: []`).

import { TAU, type Vec3, clamp, drawsFrom, fbm, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, coneOf, cylinderOf, sphereOf } from "../bodies.ts";
import type { Age, Form } from "../form.ts";
import { frameAt, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { footBeds } from "../landmark/beds.ts";
import { corbels, ring } from "../landmark/courses.ts";
import { floor, rubble, steps } from "../landmark/ground.ts";
import { house } from "../landmark/house.ts";
import { fit, turret } from "../landmark/round.ts";
import { type Opening, type Profile, type Sheet } from "../landmark/sheet.ts";
import { type Site, at5, range } from "../landmark/site.ts";
import { roundWall } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import type { Parts } from "../paint/paint.ts";
import {
  glassArch,
  lanternPost,
  mountPart,
  stonePlinth,
} from "../parts/index.ts";
import { Surface, gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import {
  type BuildingAsked,
  finishBuilding,
  openBuilding,
  scatterBaseWeeds,
} from "./common.ts";

export interface ObservatoryAsked extends BuildingAsked {
  /** Azimuth angle (radians) of the dome's viewing slit and brass telescope. */
  readonly slitYaw?: number;
}

const DEFAULTS = {
  stone: "honey",
  roof: "slate",
  build: "stout",
} as const;

class ObservatoryBuilder {
  readonly #site: Site;
  readonly #seed: number;
  readonly #plinthH: number;
  readonly #plinthR: number;
  readonly #radius: number;
  readonly #drumH: number;
  readonly #domeH: number;
  readonly #slitYaw: number;
  readonly #side: Side;

  constructor(site: Site, draw: Draw, seed: number, slitYaw?: number) {
    const { rank, isSlender } = site;
    this.#site = site;
    this.#seed = seed;
    const widthScale = isSlender ? 0.92 : 1.06;
    const heightScale = isSlender ? 1.08 : 0.95;
    this.#radius =
      at5([2.25, 2.75, 3.25, 3.85, 4.45], rank) *
      widthScale *
      range(draw, 0.96, 1.04);
    this.#drumH =
      at5([4.2, 5.0, 5.8, 6.7, 7.6], rank) *
      heightScale *
      range(draw, 0.96, 1.04);
    this.#domeH = this.#radius * range(draw, 0.94, 1.06);
    this.#plinthH = at5([0.68, 0.78, 0.88, 1.0, 1.15], rank);
    this.#plinthR = this.#radius + at5([0.85, 1.0, 1.2, 1.45, 1.7], rank);
    this.#slitYaw = slitYaw ?? range(draw, -0.55, 0.65);
    this.#side = draw() < 0.5 ? 1 : -1;
  }

  get #age(): Age {
    return (4 - this.#site.care) as Age;
  }

  get #corniceY(): number {
    return this.#plinthH + this.#drumH;
  }

  build(): number {
    const site = this.#site;
    this.#plinth();
    const drum = this.#stoneTurret();
    this.#clerestoryArches();
    this.#cornice(drum);
    this.#copperDome();
    this.#telescope();
    this.#weathervane();
    this.#deskLamp();
    if (site.rank >= 2) this.#studyWing();
    if (site.rank >= 3) this.#transitTurret();
    this.#grounds();
    return this.#plinthR + 3.2;
  }

  /** Stepped honey-stone plinth anchoring the cylindrical turret (`sink: 1.2`). */
  #plinth(): void {
    const site = this.#site;
    const plinthForm = stonePlinth(
      {
        age: this.#age,
        seed: this.#seed + 11,
        radius: this.#plinthR,
        height: this.#plinthH,
        steps: site.rank >= 2 ? 3 : 2,
        shape: "circular",
        stone: "honey",
        sink: 1.2,
        hasApron: true,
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
      plinthForm,
      [0, 0, 0],
      0,
    );
    steps(site, frameAt(0, 0, this.#radius + 0.14, 0), {
      wide: 2.1 + site.rank * 0.16,
      rise: this.#plinthH + 0.12,
      seed: this.#seed + 17,
      land: 0.68,
    });
  }

  /** Cylindrical honey-stone turret with arched portal doorway and string courses. */
  #stoneTurret(): Sheet {
    const site = this.#site;
    const { rank, decay } = site;
    const base = frameAt(0, this.#plinthH, 0, 0);
    const profile: Profile = [
      [this.#radius * 1.06, -0.45],
      [this.#radius * 1.01, 0.55],
      [this.#radius, this.#drumH],
    ];
    const way: Opening = {
      t: 0,
      v: 0.1,
      w: 1.15 + rank * 0.08,
      h: 2.15 + rank * 0.1,
      isArched: true,
      kind: "door",
      hasPortal: true,
    };
    // Lower arched study windows flanking the doorway.
    const lowerWins: Opening[] = [0.28, 0.72].map((t) => ({
      t,
      v: 1.0,
      w: 0.68 + rank * 0.04,
      h: 1.25,
      isArched: true,
      kind: "window",
    }));
    const openings = [way, ...lowerWins];
    // Keep the load-bearing cylindrical drum continuous beneath the 360-degree cornice & dome.
    const wall = roundWall(site, base, profile, this.#seed + 37, {
      openings,
      isClean: true,
      hasInside: false,
      thick: 0.44 + rank * 0.04,
      ledges: [this.#drumH * 0.54, this.#drumH],
      ivy: at5([0.32, 0.34, 0.24, 0.14, 0.18], site.care),
      course: 0.32,
      long: 0.62,
      per: 250 - rank * 25,
      leaf: 0.08,
    });
    const { sheet, standing, field } = wall;
    site.post(0, 0, this.#radius * 1.05, this.#corniceY);
    fit(site, sheet, openings, site.draws("dress"), {
      standing,
      lit: 0.75,
      box: 0.35,
      shutter: 0,
      deep: 0.24,
    });
    // Mid-height dressed string course carrying the clerestory sill.
    ring(site, sheet, this.#drumH * 0.55, {
      h: 0.24,
      out: 0.14,
      deep: 0.36,
      seed: this.#seed + 53,
      gone: decay * 0.16,
      field,
    });
    return sheet;
  }

  /** Radial ring of curved `glass-arch` clerestory windows wrapping the upper turret drum. */
  #clerestoryArches(): void {
    const site = this.#site;
    const count = at5([4, 5, 6, 7, 8], site.rank);
    const sillY = this.#plinthH + this.#drumH * 0.56;
    const archH = clamp(this.#drumH * 0.36, 1.55, 2.35);
    const archW = clamp(((TAU * this.#radius) / count) * 0.56, 1.15, 1.75);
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
          frame: "iron",
          lit: false,
        },
        site.parts,
      );
      mountPart(
        { paint: site.paint, parts: site.parts },
        archForm,
        [
          Math.sin(a) * (this.#radius + 0.04),
          sillY,
          Math.cos(a) * (this.#radius + 0.04),
        ],
        a,
      );
    }
  }

  /** Corbeled stone cornice & dark iron rotating dome track ring. */
  #cornice(drum: Sheet): void {
    const site = this.#site;
    corbels(site, drum, this.#drumH - 0.04, {
      h: 0.44,
      out: 0.34,
      every: 0.68,
      seed: this.#seed + 131,
      gone: site.decay * 0.14,
    });
    ring(site, drum, this.#drumH + 0.08, {
      h: 0.24,
      out: 0.38,
      deep: 0.62,
      seed: this.#seed + 139,
      gone: site.decay * 0.14,
    });
    // Rotating iron dome track skirt.
    const track = cylinderOf(
      this.#radius + 0.12,
      this.#radius + 0.16,
      0.34,
      24,
    ).shifted(0, this.#corniceY + 0.22, 0);
    site.paint.wood.add(track, R.dark, 0.06);
    floor(site, frameAt(0, this.#corniceY + 0.12, 0, 0), this.#radius - 0.1, {
      row: R.timber,
      tone: -0.14,
      seed: this.#seed + 143,
    });
  }

  /** Ribbed verdigris-copper dome with viewing slit, shutter tracks & age-4 breaches. */
  #copperDome(): void {
    const draw = drawsFrom(this.#seed + 161);
    const y0 = this.#corniceY + 0.34;
    const r = this.#radius + 0.06;
    const h = this.#domeH;
    const panels = 12;
    const slitHalf = 0.24;
    const domePoint = (az: number, elev: number): Vec3 => {
      const cosE = Math.cos(elev);
      return [
        Math.sin(az) * r * cosE,
        y0 + Math.sin(elev) * h,
        Math.cos(az) * r * cosE,
      ];
    };
    this.#domePanels(panels, slitHalf, domePoint, draw);
    this.#domeRibs(panels, slitHalf, domePoint);
    this.#slitShutters(slitHalf, domePoint, draw);
  }

  #domePanels(
    panels: number,
    slitHalf: number,
    domePoint: (az: number, elev: number) => Vec3,
    draw: Draw,
  ): void {
    const site = this.#site;
    const decay = site.decay;
    const isRuined = site.isRuined;
    for (let i = 0; i < panels; i++) {
      const az0 =
        this.#slitYaw + slitHalf + ((TAU - slitHalf * 2) * i) / panels;
      const az1 =
        this.#slitYaw + slitHalf + ((TAU - slitHalf * 2) * (i + 1)) / panels;
      for (let tier = 0; tier < 3; tier++) {
        const e0 = (tier / 3) * (Math.PI * 0.47);
        const e1 = ((tier + 1) / 3) * (Math.PI * 0.47);
        if (isRuined && draw() < 0.34) continue;
        // Traverse u from az0 to az1 and v from e1 to e0 so normals face outward.
        const mesh = gridOf(
          (u, v) => domePoint(lerp(az0, az1, u), lerp(e1, e0, v)),
          3,
          3,
        );
        const patina = fbm(i * 0.7 + this.#seed, tier * 1.1, 2);
        const isTarnished = isRuined && (patina > 0.54 || draw() < 0.35);
        const mainRow = isTarnished ? R.rust : R.mist;
        const altRow = isRuined ? R.slate : R.blue;
        site.paint.washes.push({
          mesh,
          row: mainRow,
          second: {
            row: altRow,
            mix: Array.from({ length: mesh.count }, (_, idx) =>
              clamp(0.28 + decay * 0.35 + (idx % 3) * 0.1, 0, 1),
            ),
          },
          shift: (isRuined ? -0.14 : 0.02) + wobble(draw, 0.07),
          patch: 1.1,
          rough: 0.07,
        });
      }
    }
  }

  #domeRibs(
    panels: number,
    slitHalf: number,
    domePoint: (az: number, elev: number) => Vec3,
  ): void {
    const j = this.#site.joiner();
    const ribRow = this.#site.isRuined ? R.dark : R.woods;
    for (let i = 0; i <= panels; i++) {
      const az = this.#slitYaw + slitHalf + ((TAU - slitHalf * 2) * i) / panels;
      for (let k = 0; k < 8; k++) {
        const e0 = (k / 8) * (Math.PI * 0.48);
        const e1 = ((k + 1) / 8) * (Math.PI * 0.48);
        j.bar(domePoint(az, e0), domePoint(az, e1), 0.075, ribRow, -0.04);
      }
    }
    // Exposed inner oak ribs visible through breached copper plates at age 4.
    if (!this.#site.isRuined) return;
    const inner = (az: number, elev: number): Vec3 => {
      const p = domePoint(az, elev);
      return [p[0] * 0.94, p[1] - 0.08, p[2] * 0.94];
    };
    for (let i = 0; i < panels; i++) {
      const az =
        this.#slitYaw + slitHalf + ((TAU - slitHalf * 2) * (i + 0.5)) / panels;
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

  /** Sliding dome slit shutters framing the telescope viewing slot. */
  #slitShutters(
    slitHalf: number,
    domePoint: (az: number, elev: number) => Vec3,
    draw: Draw,
  ): void {
    const site = this.#site;
    const j = site.joiner();
    // Slit cheek rails.
    for (const s of SIDES) {
      const az = this.#slitYaw + s * slitHalf;
      for (let k = 0; k < 8; k++) {
        const e0 = (k / 8) * (Math.PI * 0.48);
        const e1 = ((k + 1) / 8) * (Math.PI * 0.48);
        j.bar(domePoint(az, e0), domePoint(az, e1), 0.11, R.dark, 0.06);
      }
      // Open folded shutter wing slid aside along the dome flank.
      const sAz0 = this.#slitYaw + s * (slitHalf + 0.04);
      const sAz1 = this.#slitYaw + s * (slitHalf + 0.24);
      const skew = site.isRuined ? wobble(draw, 0.08) : 0;
      const mesh = gridOf(
        (u, v) => {
          const p = domePoint(lerp(sAz0, sAz1, u) + skew, lerp(1.38, 0.1, v));
          return [p[0] * 1.03, p[1] + 0.05, p[2] * 1.03];
        },
        2,
        6,
      );
      site.paint.washes.push({
        mesh,
        row: site.isRuined ? R.rust : R.blue,
        shift: -0.06,
        patch: 0.8,
        rough: 0.06,
      });
    }
    // Interior recess behind the dome slit: deep shadow by day, warm lamplight at night.
    if (site.isRuined) return;
    const glowMesh = gridOf(
      (u, v) => {
        const p = domePoint(
          this.#slitYaw + lerp(-slitHalf * 0.85, slitHalf * 0.85, u),
          lerp(1.25, 0.08, v),
        );
        return [p[0] * 0.82, p[1], p[2] * 0.82];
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

  /** Gleaming brass telescope barrel on an equatorial yoke peeking through the dome slit. */
  #telescope(): void {
    const site = this.#site;
    const pivotY = this.#corniceY + this.#domeH * 0.44;
    const elev = site.isRuined ? 0.18 : 0.62;
    const len = this.#radius * 1.48;
    const barrelR = clamp(this.#radius * 0.11, 0.22, 0.38);
    const frame = within(
      frameAt(0, pivotY, 0, this.#slitYaw),
      new Matrix4().makeRotationX(-elev),
    );
    const j = site.joiner(frame);
    const brass = site.isRuined ? R.rust : R.gold;
    // Equatorial pedestal & fork yoke inside the dome.
    site
      .joiner()
      .bar([0, this.#corniceY + 0.1, 0], [0, pivotY, 0], 0.22, R.dark, 0.04);
    // Main stepped brass optical tube & objective dew shield.
    const mainTube = cylinderOf(barrelR * 0.92, barrelR, len * 0.72, 16)
      .turnedX(Math.PI / 2)
      .shifted(0, 0, len * 0.28);
    j.add(mainTube, brass, 0.02);
    const dewShield = cylinderOf(barrelR * 1.12, barrelR * 1.04, len * 0.34, 16)
      .turnedX(Math.PI / 2)
      .shifted(0, 0, len * 0.74);
    j.add(dewShield, brass, 0.08);
    // Brass reinforcement collar rings & dark iron counterweight.
    for (const zFrac of [0.1, 0.56, 0.9]) {
      const collar = cylinderOf(barrelR * 1.18, barrelR * 1.18, 0.08, 16)
        .turnedX(Math.PI / 2)
        .shifted(0, 0, len * zFrac);
      j.add(collar, R.dark, 0.08);
    }
    // Glass objective lens + dark iron bezel ring (or dark broken recess at age 4).
    const lens = cylinderOf(barrelR * 0.9, barrelR * 0.9, 0.06, 14)
      .turnedX(Math.PI / 2)
      .shifted(0, 0, len * 0.9);
    j.add(lens, site.isRuined ? R.dark : R.sky, 0.14);
    const bezel = cylinderOf(barrelR * 1.15, barrelR * 1.15, 0.07, 16)
      .turnedX(Math.PI / 2)
      .shifted(0, 0, len * 0.89);
    j.add(bezel, R.dark, 0.08);
    // Parallel brass finder scope mounted atop the main barrel.
    const finder = cylinderOf(barrelR * 0.28, barrelR * 0.3, len * 0.45, 10)
      .turnedX(Math.PI / 2)
      .shifted(barrelR * 0.95, barrelR * 0.75, len * 0.42);
    j.add(finder, brass, 0.05);
  }

  /** Wrought-iron celestial roof weathervane / armillary finial crowning the dome. */
  #weathervane(): void {
    const site = this.#site;
    const tipY = this.#corniceY + 0.34 + this.#domeH;
    const tilt = site.isRuined ? 0.32 : 0;
    const frame = within(
      frameAt(0, tipY, 0, this.#slitYaw + 0.4),
      new Matrix4().makeRotationZ(tilt),
    );
    const j = site.joiner(frame);
    const metal = site.isRuined ? R.rust : R.gold;
    // Finial collar & vertical iron mast.
    j.add(coneOf(0.32, 0.28, 12).shifted(0, 0.08, 0), R.dark, 0.06);
    j.bar([0, 0.1, 0], [0, 1.55, 0], 0.042, R.dark, 0.08);
    j.add(sphereOf(0.11, 8, 6).shifted(0, 0.68, 0), metal, 0.04);
    // Cardinal cross arms.
    j.bar([-0.55, 1.05, 0], [0.55, 1.05, 0], 0.028, R.dark, 0.08);
    j.bar([0, 1.05, -0.55], [0, 1.05, 0.55], 0.028, R.dark, 0.08);
    // Weathervane arrow & crescent tail.
    j.bar([0, 1.38, -0.68], [0, 1.38, 0.72], 0.036, metal, 0.04);
    j.add(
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
    j.add(tail, metal, 0.04);
  }

  /** Warm astronomer's desk lamp glow inside the turret and welcoming entry lantern. */
  #deskLamp(): void {
    const site = this.#site;
    if (site.isRuined) return;
    const reach = lerp(9.5, 5.0, site.decay);
    site.lamps.push({ at: [0, this.#plinthH + this.#drumH * 0.72, 0], reach });
    // Wrought-iron lantern post beside the entry steps.
    const post = lanternPost(
      {
        age: this.#age,
        seed: this.#seed + 241,
        height: 2.85,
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
      [-this.#side * (this.#plinthR * 0.68), 0, this.#plinthR + 0.5],
      this.#side * 0.35,
    );
  }

  /** Scholar's study & chart-room wing attached at weights 2..4. */
  #studyWing(): void {
    const site = this.#site;
    const ww = 3.2 + (site.rank - 2) * 0.45;
    const wl = 4.2 + (site.rank - 2) * 0.55;
    const wx = this.#side * (this.#radius + ww * 0.36);
    const wz = -0.5;
    house(site, frameAt(wx, this.#plinthH * 0.25, wz, this.#side * 0.08), {
      w: ww,
      l: wl,
      h: 2.65,
      rise: ww * 0.68,
      seed: this.#seed + 280,
      foot: -1.4,
      isPlastered: false,
      hasDoor: true,
      hasChimney: true,
      roof: "slate",
      ivy: 0.26,
      lit: 0.85,
    });
    site.solids.push({
      at: [wx, 1.4, wz],
      half: [ww * 0.5, 1.6, wl * 0.5],
      turn: this.#side * 0.08,
    });
  }

  /** Secondary smaller transit-scope turret for monumental observatories (weight 3..4). */
  #transitTurret(): void {
    const site = this.#site;
    const tr = this.#radius * 0.42;
    const th = this.#drumH * 0.78;
    const tx = -this.#side * (this.#radius + tr * 0.58);
    const tz = -this.#radius * 0.45;
    turret(
      site,
      frameAt(tx, this.#plinthH * 0.4, tz, 0),
      site.draws("transit"),
      {
        radius: tr,
        tall: th,
        foot: -1.4,
        seed: this.#seed + 311,
        shape: "dome",
        steep: 1.05,
        kind: "slate",
        ivy: 0.26,
      },
    );
  }

  /** Stone sundial plinth, garden beds, and creeping ruin vines. */
  #grounds(): void {
    const site = this.#site;
    // Small stone sundial pedestal on the forecourt side.
    const sx = this.#side * (this.#plinthR * 0.74);
    const sz = this.#plinthR * 0.78;
    site.paint.wood.add(
      boxOf(0.54, 0.24, 0.54).shifted(sx, 0.12, sz),
      site.hue.trim,
      -0.04,
    );
    site.paint.wood.add(
      cylinderOf(0.14, 0.18, 0.82, 10).shifted(sx, 0.62, sz),
      site.hue.trim,
      0,
    );
    site.paint.wood.add(
      cylinderOf(0.28, 0.26, 0.08, 12).shifted(sx, 1.06, sz),
      R.gold,
      0.02,
    );

    footBeds(site, site.draws("beds"), this.#plinthR * 1.04, {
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
          const dist = this.#plinthR * lerp(0.95, 1.32, d());
          return [Math.sin(a) * dist, Math.cos(a) * dist];
        },
        { size: 0.46 },
      );
      scatterBaseWeeds(site, this.#plinthR * 0.96, 32, this.#seed + 410);
    }
  }
}

/** Builds a honey-stone Observatory with `glass-arch` clerestory, verdigris dome & brass telescope. */
export function observatory(asked: ObservatoryAsked, parts: Parts): Form {
  const { site, draw, seed } = openBuilding(
    "observatory",
    asked,
    DEFAULTS,
    parts,
  );
  const frontZ = new ObservatoryBuilder(
    site,
    draw,
    seed,
    asked.slitYaw,
  ).build();
  return finishBuilding(site, frontZ);
}
