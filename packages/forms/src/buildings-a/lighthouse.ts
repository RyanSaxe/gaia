// Working Lighthouse: tapered limewashed stone tower seated on a stepped
// `stone-plinth` base with weathered stone bands, recessed spiral-stair slits,
// corbeled iron gallery rail, domed lantern room crowned with a `lantern-post`
// golden beacon, and an attached keeper's stone annex cottage. At age 4 plaster
// peels to raw ashlar stone, ivy climbs the shaft, gallery glass shatters, and
// the beacon extinguishes completely (`lamps: []`).

import { TAU, type Vec3, drawsFrom, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, sphereOf } from "../bodies.ts";
import type { Age, Form } from "../form.ts";
import { frameAt } from "../home/space.ts";
import type { Side } from "../home/volumes.ts";
import { footBeds } from "../landmark/beds.ts";
import { corbels, ring } from "../landmark/courses.ts";
import { floor, rubble, steps } from "../landmark/ground.ts";
import { house } from "../landmark/house.ts";
import { roundRoof } from "../landmark/roofs.ts";
import { fit, winding, withDoor } from "../landmark/round.ts";
import {
  type Opening,
  type Profile,
  type Sheet,
  drumOf,
} from "../landmark/sheet.ts";
import { type Site, at5, range } from "../landmark/site.ts";
import { roundWall } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Parts } from "../paint/paint.ts";
import { lanternPost, mountPart, stonePlinth } from "../parts/index.ts";
import {
  type BuildingAsked,
  finishBuilding,
  openBuilding,
  scatterBaseWeeds,
} from "./common.ts";

export interface LighthouseAsked extends BuildingAsked {
  /** Coastal painted stripe accent color on the upper shaft. */
  readonly stripe?: "coral" | "slate" | "none";
}

const DEFAULTS = {
  stone: "chalk",
  roof: "slate",
  build: "slender",
} as const;

class LighthouseBuilder {
  readonly #site: Site;
  readonly #seed: number;
  readonly #plinthR: number;
  readonly #plinthH: number;
  readonly #baseR: number;
  readonly #neckR: number;
  readonly #shaftH: number;
  readonly #side: Side;
  readonly #stripe: "coral" | "slate" | "none";

  constructor(
    site: Site,
    draw: Draw,
    seed: number,
    stripe: "coral" | "slate" | "none",
  ) {
    const { rank, isSlender } = site;
    this.#site = site;
    this.#seed = seed;
    this.#stripe = stripe;
    const widthScale = isSlender ? 0.94 : 1.08;
    const heightScale = isSlender ? 1.08 : 0.94;
    this.#baseR =
      at5([1.75, 2.05, 2.38, 2.72, 3.1], rank) *
      widthScale *
      range(draw, 0.96, 1.04);
    this.#neckR = this.#baseR * range(draw, 0.56, 0.64);
    this.#shaftH =
      at5([6.8, 9.2, 11.8, 14.5, 17.5], rank) *
      heightScale *
      range(draw, 0.96, 1.04);
    this.#plinthH = at5([0.72, 0.85, 0.96, 1.08, 1.2], rank);
    this.#plinthR = this.#baseR + at5([0.95, 1.1, 1.25, 1.42, 1.6], rank);
    this.#side = draw() < 0.5 ? 1 : -1;
  }

  get #age(): Age {
    return (4 - this.#site.care) as Age;
  }

  get #galleryY(): number {
    return this.#plinthH + this.#shaftH;
  }

  build(): number {
    this.#plinth();
    const shaft = this.#towerShaft();
    this.#galleryDeck(shaft);
    this.#lanternRoom();
    this.#keepersCottage();
    this.#coastalGrounds();
    return this.#plinthR + 3.2;
  }

  /** Stepped dressed-stone plinth grounding the lighthouse to sink: 1.2. */
  #plinth(): void {
    const site = this.#site;
    const plinthForm = stonePlinth(
      {
        age: this.#age,
        seed: this.#seed + 13,
        radius: this.#plinthR,
        height: this.#plinthH,
        steps: site.rank >= 2 ? 3 : 2,
        shape: "octagonal",
        stone: site.isCool ? "silver" : "honey",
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
    // Stone entry steps climbing the plinth to the tower door.
    steps(site, frameAt(0, 0, this.#baseR + 0.38, 0), {
      wide: 1.9 + site.rank * 0.14,
      rise: this.#plinthH + 0.12,
      seed: this.#seed + 19,
      land: 0.68,
    });
  }

  /** Tapered limewashed stone tower shaft with string bands and spiral-stair slits. */
  #towerShaft(): Sheet {
    const site = this.#site;
    const { rank, decay } = site;
    const base = frameAt(0, this.#plinthH, 0, 0);
    const profile: Profile = [
      [this.#baseR * 1.08, -0.5],
      [this.#baseR * 1.02, 0.55],
      [lerp(this.#baseR, this.#neckR, 0.58), this.#shaftH * 0.55],
      [this.#neckR, this.#shaftH],
    ];
    const whole = drumOf(base, profile, { seed: this.#seed + 31 });
    const way: Opening = {
      t: 0,
      v: 0.1,
      w: 0.96 + rank * 0.06,
      h: 1.92 + rank * 0.08,
      isArched: true,
      kind: "door",
      hasPortal: rank >= 1,
    };
    const slits = winding(site.draws("slits"), {
      from: 2.5,
      to: this.#shaftH - 1.1,
      every: 2.1,
      w: 0.24,
      h: 0.82,
      start: 0.16,
      turn: 0.27,
      slits: 0.9,
      stairs: 1,
    });
    const openings = withDoor(whole, way, slits);
    const wall = roundWall(site, base, profile, this.#seed + 37, {
      openings,
      skin: "plaster",
      // Keep the masonry shaft continuous up to the gallery deck even in ruin so the heavy stone gallery never floats.
      holes: site.isFailing ? 0.76 : undefined,
      thick: 0.44 + rank * 0.04,
      ledges: [this.#shaftH * 0.35, this.#shaftH * 0.68, this.#shaftH],
      ivy: at5([0.52, 0.44, 0.28, 0.14, 0.16], site.care),
      per: 360 - rank * 35,
      leaf: 0.08,
    });
    const { sheet, standing, field } = wall;
    site.post(0, 0, this.#baseR * 1.05, this.#galleryY);
    fit(site, sheet, openings, site.draws("dress"), {
      standing,
      lit: 0.55,
      box: 0.15,
      shutter: 0,
      deep: 0.24,
    });
    this.#stoneBands(sheet, field, decay);
    return sheet;
  }

  /** Horizontal weathered stone courses and optional painted coastal band. */
  #stoneBands(
    sheet: Sheet,
    field: ((t: number, v: number) => number) | undefined,
    decay: number,
  ): void {
    const site = this.#site;
    for (const frac of [0.34, 0.68]) {
      const y = this.#shaftH * frac;
      ring(site, sheet, y, {
        h: 0.24,
        out: 0.11,
        deep: 0.32,
        seed: this.#seed + Math.round(y * 10),
        gone: decay * 0.18,
        field,
        row: site.hue.trim,
        tone: -0.05,
      });
    }
    if (this.#stripe === "none" || site.isRuined) return;
    const bandRow = this.#stripe === "coral" ? R.coral : R.lead;
    const yMid = this.#shaftH * 0.52;
    const bandH = Math.min(2.2, this.#shaftH * 0.2);
    const rLow = sheet.radius(yMid - bandH * 0.5) + 0.035;
    const rHigh = sheet.radius(yMid + bandH * 0.5) + 0.035;
    const band = cylinderOf(rHigh, rLow, bandH, 24, 1, true).shifted(
      0,
      this.#plinthH + yMid,
      0,
    );
    site.paint.wood.add(band, bandRow, -0.04 - decay * 0.1);
  }

  /** Corbeled stone gallery floor and cantilevered wrought-iron rail balustrade. */
  #galleryDeck(shaft: Sheet): void {
    const site = this.#site;
    const draw = drawsFrom(this.#seed + 91);
    const y = this.#galleryY;
    const out = 0.68 + site.rank * 0.06;
    const deckR = this.#neckR + out;
    corbels(site, shaft, this.#shaftH - 0.04, {
      h: 0.52,
      out: out + 0.08,
      every: 0.62,
      seed: this.#seed + 97,
      gone: site.decay * 0.16,
    });
    ring(site, shaft, this.#shaftH + 0.06, {
      h: 0.22,
      out: out + 0.06,
      deep: out + 0.34,
      seed: this.#seed + 101,
      row: site.hue.trim,
      tone: -0.03,
      gone: site.decay * 0.12,
    });
    floor(site, frameAt(0, y + 0.14, 0, 0), deckR, {
      row: R.stone,
      tone: -0.08,
      seed: this.#seed + 105,
    });
    this.#ironGalleryRail(y + 0.16, deckR - 0.05, draw);
  }

  #ironGalleryRail(y: number, railR: number, draw: Draw): void {
    const site = this.#site;
    const j = site.joiner();
    const posts = Math.max(12, Math.round((TAU * railR) / 0.52));
    const railH = 1.02;
    const at = (i: number, dy: number): Vec3 => {
      const a = (i / posts) * TAU;
      return [Math.sin(a) * railR, y + dy, Math.cos(a) * railR];
    };
    for (let i = 0; i < posts; i++) {
      if (site.isRuined && draw() < 0.38) continue;
      const tilt = site.isRuined ? wobble(draw, 0.14) : 0;
      const foot = at(i, 0);
      const top: Vec3 = [foot[0] + tilt, foot[1] + railH, foot[2] + tilt];
      j.bar(foot, top, 0.042, R.dark, 0.08);
      if (site.isRuined && draw() < 0.45) continue;
      j.bar(at(i, railH), at(i + 1, railH), 0.048, R.dark, 0.09);
      j.bar(at(i, railH * 0.52), at(i + 1, railH * 0.52), 0.03, R.dark, 0.06);
    }
  }

  /** Glazed lantern drum, dome cap, mounted `lantern-post` crown beacon & Fresnel glow. */
  #lanternRoom(): void {
    const site = this.#site;
    const draw = drawsFrom(this.#seed + 131);
    const y0 = this.#galleryY + 0.18;
    const roomR = this.#neckR * 0.86;
    const parapetH = 0.72;
    const glassH = 1.55 + site.rank * 0.14;
    const j = site.joiner();

    // Iron-clad lower lantern parapet drum.
    const parapet = cylinderOf(roomR, roomR * 1.04, parapetH, 16).shifted(
      0,
      y0 + parapetH * 0.5,
      0,
    );
    site.paint.wood.add(parapet, R.dark, site.isRuined ? -0.02 : 0.05);

    // Glazed lantern room walls & iron mullions.
    const glassY = y0 + parapetH;
    const mullions = 10;
    for (let i = 0; i < mullions; i++) {
      const a = (i / mullions) * TAU;
      const [sx, sz] = [Math.sin(a) * roomR, Math.cos(a) * roomR];
      j.bar([sx, glassY, sz], [sx, glassY + glassH, sz], 0.048, R.dark, 0.08);
      const nextA = ((i + 1) / mullions) * TAU;
      j.bar(
        [sx, glassY + glassH, sz],
        [Math.sin(nextA) * roomR, glassY + glassH, Math.cos(nextA) * roomR],
        0.065,
        R.dark,
        0.08,
      );
    }
    if (site.isRuined) {
      this.#shatteredLanternShards(glassY, glassH, roomR, draw);
    } else {
      const drum = cylinderOf(
        roomR * 0.94,
        roomR * 0.94,
        glassH,
        18,
        1,
        true,
      ).shifted(0, glassY + glassH * 0.5, 0);
      site.paint.wood.add(drum, R.glass, 0.08);
      this.#fresnelBeacon(glassY + glassH * 0.48, roomR);
    }

    // Domed copper/slate lantern cap with vent ball & lightning finial.
    const capY = glassY + glassH;
    const capField = site.isRuined
      ? (t: number, v: number): number =>
          Math.sin(t * TAU - 0.5) * 0.9 + 0.25 - v * 0.15
      : undefined;
    roundRoof(site, frameAt(0, capY, 0, 0), {
      radius: roomR * 1.04,
      tall: roomR * 1.15,
      seed: this.#seed + 151,
      shape: "dome",
      over: 0.18,
      kind: "slate",
      green: 0.06,
      hasFinial: false,
      ribs: 8,
      field: capField,
    });
    const tipY = capY + roomR * 1.15;
    if (!site.isRuined) {
      site.paint.wood.add(
        sphereOf(0.22, 10, 8).shifted(0, tipY + 0.16, 0),
        R.gold,
        0.04,
      );
      j.bar([0, tipY + 0.3, 0], [0, tipY + 1.05, 0], 0.036, R.dark, 0.1);
    }
  }

  /** Mounted `lantern-post` crown beacon + warm Fresnel lens glow & night `Lamp`. */
  #fresnelBeacon(centerY: number, roomR: number): void {
    const site = this.#site;
    const beacon = lanternPost(
      {
        age: this.#age,
        seed: this.#seed + 163,
        height: 0.72,
        material: "iron",
        arm: "crown",
        reach: 14 + site.rank * 2,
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
      beacon,
      [0, centerY - 0.72, 0],
      0,
    );
    // Rotating faceted Fresnel lens prism assembly + opposite glowing beam cones inside the lantern drum.
    const draw = drawsFrom(this.#seed + 173);
    const rotor = site.paint.moving({
      kind: "spin",
      pivot: [0, centerY, 0],
      axis: [0, 1, 0],
      speed: 0.75,
      phase: draw() * TAU,
    });
    const prismTone = 0.34 - this.#age * 0.05;
    const lens = cylinderOf(roomR * 0.42, roomR * 0.42, 0.74, 8).shifted(
      0,
      centerY,
      0,
    );
    rotor.wood.add(lens, R.lamp, prismTone);
    for (const end of [-1, 1] as const) {
      const cap = cylinderOf(
        end > 0 ? roomR * 0.32 : roomR * 0.45,
        end > 0 ? roomR * 0.45 : roomR * 0.32,
        0.13,
        8,
      ).shifted(0, centerY + end * 0.4, 0);
      rotor.wood.add(cap, R.gold, 0.06);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      const rib = boxOf(0.036, 0.82, 0.036).shifted(
        Math.sin(a) * roomR * 0.44,
        centerY,
        Math.cos(a) * roomR * 0.44,
      );
      rotor.wood.add(rib, R.gold, 0.04);
    }
    const beamLen = roomR * 0.5;
    const beamMid = roomR * 0.36 + beamLen * 0.5;
    for (const dir of [-1, 1] as const) {
      const cone = cylinderOf(
        dir > 0 ? roomR * 0.32 : roomR * 0.14,
        dir > 0 ? roomR * 0.14 : roomR * 0.32,
        beamLen,
        10,
      )
        .turnedX(Math.PI / 2)
        .shifted(0, centerY, dir * beamMid);
      rotor.wood.add(cone, R.lamp, 0.38 - this.#age * 0.06);
    }
    // Subtle warm golden ambient glow puffs inside the static lantern glass drum.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      site.paint.bags.stains.add({
        p: [
          Math.sin(a) * roomR * 0.75,
          centerY + wobble(draw, 0.25),
          Math.cos(a) * roomR * 0.75,
        ],
        n: [Math.sin(a), 0.1, Math.cos(a)],
        dir: [0, 1, 0],
        w: 0.65 + site.rank * 0.08,
        h: 0.55 + site.rank * 0.08,
        mark: MARK.puff,
        row: R.lamp,
        tone: 0.28,
        face: 1,
        lift: 0.02,
        seed: draw(),
      });
    }
  }

  #shatteredLanternShards(
    glassY: number,
    glassH: number,
    roomR: number,
    draw: Draw,
  ): void {
    const site = this.#site;
    const j = site.joiner();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + draw() * 0.4;
      j.box(
        [
          Math.sin(a) * roomR * 0.9,
          glassY + glassH * 0.22,
          Math.cos(a) * roomR * 0.9,
        ],
        [0.32, glassH * 0.38, 0.04],
        R.slate,
        -0.14,
        wobble(draw, 0.4),
      );
    }
  }

  /** Keeper's stone annex cottage tucked against the lighthouse plinth. */
  #keepersCottage(): void {
    const site = this.#site;
    const { rank } = site;
    const cw = at5([2.8, 3.3, 3.8, 4.3, 4.8], rank);
    const cl = at5([3.4, 4.1, 4.8, 5.4, 6.2], rank);
    const ch = at5([2.2, 2.4, 2.6, 2.8, 3.0], rank);
    const offsetX = this.#side * (this.#baseR + cw * 0.36);
    const offsetZ = -0.35;
    const at = frameAt(
      offsetX,
      this.#plinthH * 0.2,
      offsetZ,
      this.#side * 0.08,
    );
    house(site, at, {
      w: cw,
      l: cl,
      h: ch,
      rise: cw * 0.65,
      seed: this.#seed + 220,
      foot: -1.4,
      isPlastered: true,
      isTimbered: false,
      hasDoor: true,
      hasChimney: true,
      roof: "slate",
      ivy: 0.24 + 0.3 * site.wild,
      lit: 0.85,
    });
    site.solids.push({
      at: [offsetX, ch * 0.5, offsetZ],
      half: [cw * 0.5, ch * 0.55, cl * 0.5],
      turn: this.#side * 0.08,
    });
    // Secondary oil store wing at weights 3..4.
    if (rank >= 3) {
      const ow = 2.6 + (rank - 3) * 0.4;
      const ol = 3.2 + (rank - 3) * 0.4;
      const ox = -this.#side * (this.#baseR + ow * 0.38);
      house(site, frameAt(ox, 0, -0.5, -this.#side * 0.1), {
        w: ow,
        l: ol,
        h: 2.25,
        rise: ow * 0.55,
        seed: this.#seed + 260,
        foot: -1.4,
        isPlastered: false,
        hasDoor: true,
        hasChimney: false,
        roof: "slate",
      });
      site.solids.push({
        at: [ox, 1.2, -0.5],
        half: [ow * 0.5, 1.3, ol * 0.5],
        turn: -this.#side * 0.1,
      });
    }
  }

  /** Coastal lantern post, hardy foot beds, and ruin rubble. */
  #coastalGrounds(): void {
    const site = this.#site;
    if (!site.isRuined && site.rank >= 1) {
      const post = lanternPost(
        {
          age: this.#age,
          seed: this.#seed + 291,
          height: 2.8,
          material: "iron",
          arm: "scroll",
          reach: 6.5,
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
        [-this.#side * (this.#plinthR * 0.72), 0, this.#plinthR + 0.45],
        this.#side * 0.4,
      );
    }
    footBeds(site, site.draws("beds"), this.#plinthR * 1.05, {
      n: 8 + site.rank * 2,
      clear: 0.72,
    });
    if (site.isDerelict) {
      rubble(
        site,
        site.draws("rubble"),
        (site.isRuined ? 12 : 4) + site.rank * 3,
        (d) => {
          const a = Math.PI + wobble(d, 2.2);
          const dist = this.#plinthR * lerp(0.95, 1.45, d());
          return [Math.sin(a) * dist, Math.cos(a) * dist];
        },
        { size: 0.48 + site.rank * 0.04 },
      );
      scatterBaseWeeds(site, this.#plinthR * 1.02, 44, this.#seed + 330);
    }
  }
}

/** Builds a coastal Lighthouse on a `stone-plinth` with `lantern-post` beacon and keeper's annex. */
export function lighthouse(asked: LighthouseAsked, parts: Parts): Form {
  const { site, draw, seed } = openBuilding(
    "lighthouse",
    asked,
    DEFAULTS,
    parts,
  );
  const frontZ = new LighthouseBuilder(
    site,
    draw,
    seed,
    asked.stripe ?? "coral",
  ).build();
  return finishBuilding(site, frontZ);
}
