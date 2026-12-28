// What a household adds about its house: wood and water by the back door, benches,
// pots, washing, a trained pear, an arch over the path and smoke.

import {
  type Vec3,
  add,
  along,
  drawsFrom,
  fbm,
  lerp,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { FINE } from "../paint/masses.ts";
import { normalized } from "../paint/turns.ts";
import { gridOf } from "../surface.ts";
import type { Joiner } from "./joiner.ts";
import type { Spot } from "./openings.ts";
import type { Claim, Places } from "./places.ts";
import { pot } from "./porch.ts";
import type { Roofing } from "./roofing.ts";
import { toned } from "./sheets.ts";
import { woodpile } from "./sheds.ts";
import type { Site } from "./site.ts";
import { roofOver } from "./slopes.ts";
import { frameAt, outOf, placeIn, steps, wayIn, within } from "./space.ts";
import type { Stairs } from "./stairs.ts";
import { barrel, bench, brackets, can, doorstep, tools } from "./things.ts";
import { oak } from "./timber.ts";
import { facing } from "./turns.ts";
import { SIDES, type Slope, Span } from "./volumes.ts";
import type { Wall } from "./walls.ts";

/** What the household finds when it moves in. */
interface Household {
  readonly roofing: Roofing;
  readonly stairs: Stairs;
  readonly places: Places;
  readonly kitchen: Spot | undefined;
  /** Where the pots of the chimneys open. */
  readonly pots: readonly Vec3[];
}

class Keeping {
  readonly #site: Site;
  readonly #places: Places;
  readonly #draw: Draw;
  /** The walls that stand, by where they face. */
  readonly #back: readonly Wall[];
  readonly #side: readonly Wall[];
  readonly #front: readonly Wall[];

  constructor(site: Site, places: Places) {
    this.#site = site;
    this.#places = places;
    this.#draw = drawsFrom(site.seed + 560);
    const whole = site.faces.filter((w) => !site.isBroken(w.volume));
    this.#back = whole.filter(({ n }) => n[2] < -0.5);
    this.#side = whole.filter(({ n }) => Math.abs(n[0]) > 0.5);
    this.#front = whole.filter(({ n }) => n[2] > 0.5);
  }

  #claim(walls: readonly Wall[], wide: number): Claim | undefined {
    return this.#places.claim(walls, wide, this.#draw);
  }

  /** Stands something on the ground at a claim, `r` wide each way and `out` before the wall. */
  #stand(
    { frame }: Claim,
    r: number,
    thing: (joiner: Joiner) => void,
    out = 0.35,
  ): void {
    const p = placeIn(frame, 0, 0, out);
    this.#site.ground.stand(p[0], p[2], r, () =>
      thing(this.#site.joiner(frame)),
    );
  }

  #pot([x, y, z]: Vec3, s: number, seed: number): void {
    const site = this.#site;
    site.ground.stand(x, z, 0.12 * s, () => pot(site, [x, y, z], s, seed));
  }

  /** A house where nobody has set anything down for long keeps a barrel at most. */
  neglected(): void {
    const claim = this.#claim([...this.#side, ...this.#back], 0.75);
    if (claim === undefined || this.#draw() >= 0.7) return;
    this.#stand(claim, 0.28, barrel, 0.36);
  }

  /** What is in use every day: a bench, a barrel, firewood, tools and a can. */
  daily(): void {
    const { isHut, plan } = this.#site;
    const draw = this.#draw;
    if (!isHut) this.#bench();
    const [side, front] = [this.#side, this.#front];
    const water = this.#claim(side.length > 0 ? side : this.#back, 0.75);
    if (water && draw() < 0.85) this.#stand(water, 0.28, barrel);
    const hasStore = plan.volumes.some(({ skin }) => skin === "posts");
    if (!isHut || !hasStore) this.#wood();
    const shed = this.#claim([...(isHut ? front : this.#back), ...side], 0.8);
    if (shed) this.#stand(shed, 0.25, (joiner) => tools(joiner, draw));
    const tap = this.#claim([...front, ...side], 0.7);
    if (tap) this.#stand(tap, 0.12, can);
  }

  #bench(): void {
    if (this.#draw() >= 0.55 + 0.3 * this.#site.care.tended) return;
    const claim = this.#claim(this.#front, 1.5);
    if (claim) this.#stand(claim, 0.55, bench);
  }

  /** Firewood, stacked no higher than the sill of a window it stands under. */
  #wood(): void {
    const { isHut, holes } = this.#site;
    const draw = this.#draw;
    const walls = draw() < 0.6 ? this.#back : this.#side;
    const claim = this.#claim(walls, isHut ? 1.1 : 2);
    if (claim === undefined) return;
    const { wall, x, frame } = claim;
    const sills = holes
      .filter((o) => o.wall === wall && Math.abs(o.x - x) < o.w / 2 + 1)
      .map((o) => o.y - 0.12);
    const sill = Math.min(...sills, 9);
    const half = isHut ? 0.5 : 0.95;
    const high = Math.min(isHut ? 0.7 : 1.05, sill / 1.08);
    const pile = { frame, from: -half, to: half, z: 0.08, high };
    woodpile(this.#site, pile, draw);
  }

  /** Pots along the walls, and one on either side of the way to the door. */
  pots(): void {
    const { plan, isHut, seed } = this.#site;
    const draw = this.#draw;
    const walls = [...this.#front, ...this.#side, ...this.#back];
    for (let i = 0; i < 1 + plan.weight; i++) {
      const claim = this.#claim(walls, 0.6);
      if (claim === undefined) continue;
      const [x, , z] = placeIn(claim.frame, 0, 0, 0.36);
      this.#pot([x, -0.04, z], 0.8 + 0.5 * draw(), seed + 600 + i * 9);
    }
    if (isHut) return;
    const { door } = plan;
    for (const [x, s] of [
      [door.x - 0.98, 1],
      [door.x + 1.02, 0.82],
    ] as const) {
      const at: Vec3 = [x, -0.1, this.#way + 0.5];
      this.#pot(at, s, seed + 650 + Math.trunc(x * 7));
    }
  }

  /** Where the way to the door begins. */
  get #way(): number {
    const { porch, door } = this.#site.plan;
    return porch?.front ?? door.z;
  }

  /** What stands in the garden about it. */
  garden(pots: readonly Vec3[]): void {
    const { plan, care, isHut, ground } = this.#site;
    const draw = this.#draw;
    if (plan.weight > 0 && draw() < 0.35 + 0.45 * care.tended) {
      ground.follow(() => this.#washing());
    }
    if (!isHut) this.#fittings();
    if (care.tended <= 0.8) return;
    const [mouth] = pots;
    if (mouth !== undefined) this.#smoke(mouth);
    if (isHut || draw() >= 0.8) return;
    const z = this.#way + 2.6;
    ground.stand(plan.door.x, z, 0.85, () => this.#arch(z));
  }

  /** What a wall of more than a hut carries: a pear or two, and rain pipes under a hard roof. */
  #fittings(): void {
    const { plan, t } = this.#site;
    for (let i = 0; i < (plan.weight > 2 ? 2 : 1); i++) {
      if (this.#draw() < 0.8) this.#pear();
    }
    if (t.cover !== "thatch" && t.cover !== "turf") this.#pipes();
  }

  /** Washing on a line behind the house. */
  #washing(): void {
    const { walls, like } = this.#site;
    const draw = this.#draw;
    const far = Math.min(...walls.map((w) => w.frame.elements[14])) - 3.2;
    const long = 2.6;
    const cx = wobble(draw, 4);
    const joiner = this.#site.joiner(frameAt(cx, 0, far, wobble(draw, 0.5)));
    for (const x of [-long, long]) {
      joiner.box([x, 0.6, 0], [0.09, 2.6, 0.09], R.timber, 0.04);
      joiner.box([x, 1.82, 0], [0.07, 0.07, 0.7], R.timber, 0.04);
    }
    const sag = (x: number): number => 1.84 - 0.16 * (1 - (x / long) ** 2);
    const line = steps(12, (k): Vec3 => {
      const x = lerp(-long, long, k);
      return [x, sag(x), 0.25];
    });
    for (const [i, b] of line.entries()) {
      const a = line[i - 1];
      if (a !== undefined) joiner.bar(a, b, 0.012, R.cream, 0.05);
    }
    let next = -long + 0.35;
    while (next < long - 0.5) {
      const from = next;
      const w = 0.35 + 0.75 * draw();
      const h = 0.45 + 0.75 * draw();
      const row = oneOf(
        [R.white, R.white, R.daisy, R.daisy, R.rosy, like.curtain],
        draw,
      );
      const k = draw() * 9;
      if (from + w > long - 0.2) break;
      const cloth = gridOf(
        (u, v) => {
          const px = from + u * w;
          const blown = 0.05 * v * Math.sin(u * 5 + k + v * 2);
          return [px, sag(px) - v * h, 0.25 + blown + 0.06 * v * v];
        },
        10,
        8,
      ).withFlex((_, i) => {
        const down = Math.floor(i / 11);
        return down === 0 ? 0 : (down / 8) ** 1.35;
      });
      const folded = toned(
        cloth,
        (_, i) => 0.05 * Math.cos((i % 11) * 0.5 + k) - 0.04,
      );
      joiner.add(folded, row, 0.02);
      next += w + 0.08 + 0.2 * draw();
    }
  }

  /** Where a pear may be trained: on a high wall, clear of windows. */
  #warmPlaces(): Spot[] {
    const site = this.#site;
    return [...this.#back, ...this.#side]
      .filter(({ volume: v, w }) => v.hasOwnRoof && v.skin === "wall" && w > 3)
      .flatMap((wall) => {
        const holes = site.holesIn(wall);
        return this.#places
          .along(wall, 2, 0.3)
          .filter(
            (x) =>
              wall.line(x) > 2.4 &&
              wall.top(x - 1) > 2.3 &&
              wall.top(x + 1) > 2.3 &&
              !holes.some(
                (o) => o.y < 2.3 && Math.abs(o.x - x) < o.w / 2 + 1.25,
              ),
          )
          .map((x) => ({ wall, x }));
      });
  }

  /** A pear trained flat against a warm wall, its arms tied out level, one above another. */
  #pear(): void {
    const site = this.#site;
    const draw = this.#draw;
    const room = this.#warmPlaces();
    if (room.length === 0) return;
    const { wall, x } = oneOf(room, draw);
    const joiner = site.joiner(within(wall.frame, frameAt(x, 0, 0.14, 0)));
    const high = Math.min(wall.top(x) - 0.35, 2.7);
    const fruit = oneOf([R.gold, R.coral, R.daisy], draw);
    this.#places.take(wall, x, 2);
    const root = joiner.at(0, 0, 0);
    const low = Math.min(0, site.ground.at(root[0], root[2])) - 0.1;
    oak(site, joiner, [0, low, 0], [0.03, high, 0], 0.1, {
      bow: 0.03,
      moss: 0,
      taper: 0.5,
    });
    for (let y = 0.6; y < high + 0.05; y += 0.5) {
      for (const s of SIDES) this.#arm(joiner, { s, y, high, fruit });
    }
  }

  #arm(joiner: Joiner, { s, y, high, fruit }: Arm): void {
    const site = this.#site;
    const { leaves, bloom } = site.paint.bags;
    const draw = this.#draw;
    const n = outOf(joiner.frame);
    const long = 1.05 + 0.35 * draw();
    const at = (k: number): Vec3 => [
      s * k * long,
      y + 0.13 * Math.sin(k * 1.5),
      0.02,
    ];
    const how = { bow: 0.03, moss: 0, taper: 0.4 };
    oak(site, joiner, [0, y - 0.08, 0], at(1), 0.06, how);
    for (let i = 0; i < 95; i++) {
      const k = 0.08 + 0.94 * draw();
      const off: Vec3 = [
        wobble(draw, 0.12),
        (draw() - 0.35) * 0.3,
        0.02 + 0.09 * draw(),
      ];
      const p = joiner.at(...add(at(k), off));
      const z = 0.04 + 0.03 * draw();
      leaves.add({
        p,
        n: normalized([
          n[0] + wobble(draw, 0.6),
          n[1] + 0.3,
          n[2] + wobble(draw, 0.6),
        ]),
        dir: [draw() - 0.5, draw() - 0.3, draw() - 0.5],
        w: z,
        h: z * 0.72,
        mark: oneOf(FINE, draw),
        row: draw() < 0.7 ? R.leaf : R.moss,
        tone: -0.06 + wobble(draw, 0.16) + 0.05 * smooth(0.6, high, y),
        face: 0.4,
        lift: 0.02,
        seed: draw(),
        flex: 0.004,
      });
      if (i % 12 > 0) continue;
      bloom.add({
        p: add(along(p, n, 0.05), [0, -0.05, 0]),
        n,
        dir: UP,
        w: 0.04,
        h: 0.034,
        mark: fruit === R.daisy ? MARK.petal : MARK.dab,
        row: fruit,
        tone: -0.08 + wobble(draw, 0.1),
        face: 0.6,
        lift: 0.03,
        seed: draw(),
      });
    }
  }

  /** Rain runs down iron pipes at some corners. */
  #pipes(): void {
    const { faces, plan } = this.#site;
    const draw = this.#draw;
    const walls = faces.filter(
      ({ side, volume: v, w }) =>
        side !== undefined &&
        !v.round &&
        v.beneath === undefined &&
        v.skin === "wall" &&
        v.sides.length > 1 &&
        w > 3,
    );
    const many = Math.min(walls.length, plan.weight);
    for (let i = 0; i < many; i++) {
      const wall = oneOf(walls, draw);
      const x = (draw() < 0.5 ? -1 : 1) * (wall.w / 2 - 0.28);
      if (this.#isClearDown(wall, x)) this.#pipe(wall, x);
    }
  }

  #isClearDown(wall: Wall, x: number): boolean {
    const site = this.#site;
    const joiner = site.joiner(wall.frame);
    const top = wall.top(x) - 0.02;
    return (
      !site.hides(joiner.at(x, 0.6, 0.3), undefined, 0.15) &&
      !site.hides(joiner.at(x, top - 0.3, 0.3), undefined, 0.1) &&
      !site.holesIn(wall).some((o) => Math.abs(o.x - x) < o.w / 2 + 0.1) &&
      !this.#places.isTaken(wall, x, 0.2)
    );
  }

  #pipe(wall: Wall, x: number): void {
    const { volume: v, side } = wall;
    if (v.round || side === undefined) return;
    const { reach, eave } = v.slopes[side] as Slope;
    const joiner = this.#site.joiner(wall.frame);
    const top = wall.top(x) - 0.02;
    const end = joiner.at(x, 0, 0.09);
    const low = Math.min(0, this.#site.ground.at(end[0], end[2]));
    const pipe = cylinderOf(0.042, 0.042, top - 0.35 - low, 8);
    const at = [x, (top - 0.35 + low) / 2, 0.09] as const;
    joiner.add(pipe.shifted(...at), R.slate, -0.04);
    const gutter: Vec3 = [x, eave - 0.1, reach - v.wide[side] - 0.03];
    joiner.bar([x, top - 0.36, 0.09], gutter, 0.07, R.slate, -0.04);
    for (const y of [0.5, top * 0.55]) {
      joiner.box([x, y, 0.08], [0.13, 0.05, 0.1], R.slate, -0.1);
    }
    this.#places.take(wall, x, 0.3);
  }

  /** A thread of smoke from the first chimney that has a pot. */
  #smoke([x, y, z]: Vec3): void {
    const { stains } = this.#site.paint.bags;
    const draw = this.#draw;
    const n = normalized([-0.4, 0.8, 0.4]);
    for (let i = 0; i < 15; i++) {
      const a = (i + draw()) / 15;
      const d = a * a * 2.6;
      const s = 0.16 + 0.62 * a;
      stains.add({
        p: [
          x + d + 0.24 * a * Math.sin(a * 8) + wobble(draw, 0.3) * a,
          y + 0.12 + 3.4 * a + wobble(draw, 0.16),
          z - d * 0.35 + wobble(draw, 0.3) * a,
        ],
        n,
        dir: [0.5, 1, 0],
        w: s * 1.25,
        h: s * 0.8,
        mark: MARK.puff,
        row: R.white,
        tone: -0.14 - 0.12 * a,
        face: 1,
        lift: 0,
        seed: draw(),
        flex: 0.05 + 0.3 * a,
      });
    }
  }

  /** An arch over the path, grown over with leaves and flowers. */
  #arch(z: number): void {
    const site = this.#site;
    const { door } = site.plan;
    const draw = this.#draw;
    const x = door.x + wobble(draw, 0.2);
    const joiner = site.joiner(frameAt(x, 0, z, wobble(draw, 0.16)));
    for (const dz of [-0.24, 0.24]) {
      const path = steps(60, (k): Vec3 => {
        const isFoot = k * (1 - k) < 1e-6;
        return add(archAt(k), [0, isFoot ? -0.3 : 0, dz]);
      });
      const ends = [
        [-ARCH, 0, dz],
        [ARCH, 0, dz],
      ] as const;
      const how = { path, moss: 0, taper: 1, tone: -0.1 };
      oak(site, joiner, ...ends, 0.055, how);
    }
    for (let k = 0.06; k < 0.95; k += 0.075) {
      const [a, b] = [-0.24, 0.24].map((dz) => add(archAt(k), [0, 0, dz]));
      joiner.bar(a as Vec3, b as Vec3, 0.035, R.timber, -0.08);
    }
    for (let i = 0; i < 190; i++) this.#archLeaves(joiner, i);
  }

  #archLeaves(joiner: Joiner, i: number): void {
    const { uses, like, seed } = this.#site;
    const draw = this.#draw;
    const k = (i + draw()) / 190;
    const p = archAt(k);
    const out: Vec3 =
      p[1] < SPRING
        ? [Math.sign(p[0]), 0, 0]
        : normalized(sub(p, [0, SPRING, 0]));
    const a = draw() * 6.28;
    const o = add(scale(out, Math.cos(a)), [0, 0, Math.sin(a) * 1.7]);
    const n = wayIn(joiner.frame, ...normalized(add(o, [0, 0.35, 0])));
    const mass = fbm(k * 6 + seed, 3.3, 2) + 0.25 * Math.sin(Math.PI * k);
    const thick = 0.6 + 0.7 * smooth(0.2, 0.6, mass);
    const d = 0.2 * thick * Math.sqrt(draw()) * 0.9;
    const at = joiner.at(...along(p, o, d * (Math.cos(a) < 0 ? 0.35 : 1)));
    if (i % 3 === 0) {
      uses.add("sown", draw, {
        p: along(at, n, 0.05),
        turn: facing(n, draw() * 6.28),
        size: 1.5,
        mark: 1.35,
        full: 0.4,
        row: like.climber === "wisteria" ? R.violet : like.flower,
        tone: -0.08,
      });
      return;
    }
    uses.add("tuft", draw, {
      p: at,
      turn: facing(n, draw() * 6.28),
      size: 0.9,
      row: draw() < 0.3 ? R.moss : R.leaf,
      tone: -0.1 + 0.14 * n[1] + (d > 0.13 ? 0.05 : -0.06) + wobble(draw, 0.06),
    });
  }
}

/** One arm of a pear. */
interface Arm {
  readonly s: -1 | 1;
  readonly y: number;
  readonly high: number;
  readonly fruit: number;
}

/** Half the width of the arch over a path, and how high its straight sides go. */
const ARCH = 0.85;
const SPRING = 1.55;

/** A point of that arch, a share `k` of the way over the path. */
function archAt(k: number): Vec3 {
  const a = k * 3;
  if (a < 1) return [-ARCH, SPRING * a, 0];
  if (a > 2) return [ARCH, SPRING * (3 - a), 0];
  const turn = (a - 1) * Math.PI;
  return [-ARCH * Math.cos(turn), SPRING + 0.72 * Math.sin(turn), 0];
}

/** The kitchen door has two worn steps and, where there is room, a small roof of its own on two brackets. */
function backDoor(roofing: Roofing, stairs: Stairs, { wall, x }: Spot): void {
  const { site } = roofing;
  const joiner = site.joiner(within(wall.frame, frameAt(x, 0, 0, 0)));
  const flight = { frame: joiner.frame, z: 0.93, top: -0.06, half: 0.8 };
  stairs.lead({ ...flight, many: 2 });
  doorstep(joiner);
  const y = 2.3;
  if (wall.top(x) <= y + 0.75 || roofing.isReed) return;
  const hood = new Span({
    id: "hood",
    x: 0,
    z: 0,
    turn: 0,
    frame: within(joiner.frame, frameAt(0, 0, 0.36, 0)),
    wide: { [-1]: 0.85, 1: 0.85 },
    l: 0.72,
    h: y,
    rise: 0.5,
    oz: 0.1,
    ov: 0.1,
    flare: 1.1,
    thick: site.t.thick * 0.6,
    soft: 0,
  });
  roofOver(roofing, hood, {
    seed: site.seed + 470,
    give: 0.1,
    green: site.like.green * 0.5,
    isSmall: true,
  });
  brackets(joiner, y);
}

/** Sets a household about its house, as far as somebody still tends it. */
export function keepHouse(household: Household): void {
  const { roofing, stairs, places, kitchen, pots } = household;
  const { site } = roofing;
  const { care } = site;
  const isUsed = kitchen !== undefined && !site.isBroken(kitchen.wall.volume);
  if (isUsed) backDoor(roofing, stairs, kitchen);
  const keeping = new Keeping(site, places);
  if (care.tended > 0.3) {
    keeping.daily();
    keeping.pots();
    keeping.garden(pots);
  } else if (care.tended > 0.05 || care.worn > 0.7) keeping.neglected();
}
