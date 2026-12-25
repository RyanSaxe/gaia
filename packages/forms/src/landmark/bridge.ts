// The high stone bridge with houses crowded on it, each of its own height and time,
// gables out over the water.

import { type Vec3, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { gridOf } from "../surface.ts";
import { type Bedded, garden } from "./beds.ts";
import { garland } from "./garland.ts";
import { GRASS, rubble } from "./ground.ts";
import { house } from "./house.ts";
import { lantern } from "./openings.ts";
import { turret } from "./round.ts";
import { type Top, brokenTop, flatOf } from "./sheet.ts";
import { type Site, at5, range, seedOf } from "./site.ts";
import {
  type Arch,
  arched,
  borne,
  coping,
  crownAt,
  pierBeds,
  span,
} from "./span.ts";
import { buttress } from "./things.ts";
import { plant } from "./trees.ts";

/** How wide its arches are against its length, by how many it has. */
const ARCHES = {
  1: [0.44],
  3: [0.17, 0.25, 0.17],
  5: [0.115, 0.15, 0.19, 0.15, 0.115],
} as const;
/** How many houses stand on either side of its road, by its weight. */
const HOUSES = [
  [1, 0],
  [1, 1],
  [3, 2],
  [4, 4],
  [6, 5],
] as const;

class Bridge {
  readonly #site: Site;
  readonly #wide: number;
  readonly #high: number;
  readonly #deep: number;
  readonly #seed: number;
  readonly #side: Side;
  /** How high its road is, and how high it still stands. */
  readonly #deck: Top;
  readonly #broken: Top | undefined;
  readonly #arches: readonly Arch[];
  /** The arch that broke first, or would. */
  readonly #lost: Arch;
  /** How wide a pier is, and how long all arches are together. */
  readonly #pier: number;
  readonly #whole: number;

  constructor(site: Site) {
    const { rank, isSlender } = site;
    const draw = site.draws("shape");
    this.#site = site;
    this.#wide = at5([8.5, 12, 17.2, 23.6, 31], rank) * range(draw, 0.95, 1.05);
    this.#high = at5([2.3, 3.1, 4.6, 6, 7.6], rank) * (isSlender ? 1.16 : 0.94);
    this.#deep = at5([2.2, 3.8, 5.6, 6.6, 7.6], rank);
    this.#seed = seedOf(draw);
    this.#side = draw() < 0.5 ? -1 : 1;
    this.#deck = arched(this.#high);
    this.#pier = 0.032 * this.#wide;
    const widths = ARCHES[([1, 1, 3, 3, 5] as const)[rank]];
    this.#whole = widths.reduce(
      (sum, w) => sum + w * this.#wide + this.#pier,
      -this.#pier,
    );
    this.#arches = this.#setOut(widths);
    const lost = this.#side > 0 ? this.#arches.at(-1) : this.#arches[0];
    this.#lost = lost as Arch;
    this.#broken = site.isRuined ? this.#fallen() : undefined;
  }

  #setOut(widths: readonly number[]): Arch[] {
    const wide = this.#wide;
    const deck = this.#deck;
    const out: Arch[] = [];
    let x = -this.#whole / 2;
    for (const share of widths) {
      const w = share * wide;
      const under =
        Math.min(deck(x / wide + 0.5), deck((x + w) / wide + 0.5)) - 0.8;
      out.push({ x: x + w / 2, w, h: Math.max(w / 2 - 0.4, under) });
      x += w + this.#pier;
    }
    return out;
  }

  #fallen(): Top {
    const wide = this.#wide;
    const high = this.#high;
    const seed = this.#seed;
    const { x, w } = this.#lost;
    const front = frameAt(0, 0, this.#deep / 2, 0);
    const whole = flatOf(front, wide, -3.5, high + 0.1, seed);
    const fall = brokenTop(whole, seed, high * 0.94, high * 1.06, {
      breach: x / wide + 0.5,
      wide: w / wide / 1.6,
      block: 1,
    });
    const isOpen = (t: number): boolean =>
      Math.abs((t - 0.5) * wide - x) < w * 0.42;
    const top: Top = (t) => Math.min(this.#deck(t), isOpen(t) ? -2 : fall(t));
    return borne(top, this.#arches, wide);
  }

  build(): number {
    const site = this.#site;
    const { rank } = site;
    const wide = this.#wide;
    const deep = this.#deep;
    span(site, {
      wide,
      high: this.#high + 0.1,
      deep,
      arches: this.#arches,
      top: this.#deck,
      broken: this.#broken,
      seed: this.#seed,
      per: 230 - rank * 25,
      leaf: 0.08 + rank * 0.007,
      ledges: [this.#high],
    });
    const stone = site.draws("stone");
    this.#road(stone);
    this.#parapets(stone);
    this.#piers();
    for (const s of SIDES) this.#stairs(s, stone);
    for (const s of SIDES) {
      site.solids.push({
        at: [(s * (wide + this.#whole)) / 4, this.#high / 3, 0],
        half: [(wide - this.#whole) / 4, this.#high / 3, deep / 2],
        turn: 0,
      });
    }
    const draw = site.draws("houses");
    this.#row(0, 1, draw);
    this.#row(1, -1, draw);
    if (rank >= 3) this.#turret(draw);
    if (!site.isRuined) this.#lamps();
    this.#foot(draw);
    return deep / 2 + 3;
  }

  /** The road over it, cobbled where it is still used. */
  #road(draw: Draw): void {
    const site = this.#site;
    const wide = this.#wide;
    const deep = this.#deep;
    const deck = this.#deck;
    const broken = this.#broken;
    const road = gridOf(
      (u, v) => {
        const y = Math.min(deck(v), broken ? broken(v) + 0.1 : 99) + 0.03;
        return [(v - 0.5) * wide * 0.996, y, (u - 0.5) * (deep - 0.1)];
      },
      8,
      60,
    );
    const isFallen = (i: number): boolean => {
      const t = road.place(i)[0] / wide + 0.5;
      return broken !== undefined && broken(t) < deck(t) - 0.5;
    };
    const { positions, normals, index } = road;
    const left = index.filter((_, i, all) => {
      const first = i - (i % 3);
      return !all.slice(first, first + 3).some(isFallen);
    });
    site.paint.washes.push({
      mesh: { positions, normals, index: left },
      row: site.isRuined ? R.moss : R.earth,
      shift: -0.1,
      patch: 1.2,
      rough: 0.16,
    });
    for (let i = 0; i < (site.isRuined ? 0 : wide * deep * 5); i++) {
      const t = draw();
      site.paint.bags.solids.add({
        p: [(t - 0.5) * wide, deck(t) + 0.05, (draw() - 0.5) * (deep - 0.6)],
        n: UP,
        dir: [0, 0, 1],
        w: 0.13 + 0.08 * draw(),
        h: 0.13 + 0.05 * draw(),
        mark: MARK.dab,
        row: draw() < 0.7 ? R.earth : site.hue.main,
        tone: -0.1 + wobble(draw, 0.16),
        face: 0,
        seed: draw(),
      });
    }
  }

  #parapets(draw: Draw): void {
    const deck = this.#deck;
    const broken = this.#broken;
    for (const course of [
      { y: deck, h: 0.5, w: 0.3, out: 0.02 },
      { y: deck, h: 0.13, w: 0.46, out: 0.08, base: 0.5 },
      { y: (t: number) => deck(t) - 0.3, h: 0.22, w: 0.34, out: 0.14 },
    ]) {
      const how = { ...course, broken };
      coping(this.#site, this.#wide, this.#deep, how, draw);
    }
  }

  #piers(): void {
    const site = this.#site;
    const { rank } = site;
    const high = this.#high;
    const deep = this.#deep;
    const pier = this.#pier;
    for (const [i, next] of this.#arches.slice(1).entries()) {
      const last = this.#arches[i] as Arch;
      const x = (last.x + last.w / 2 + next.x - next.w / 2) / 2;
      for (const turn of [0, Math.PI]) {
        const at = within(
          frameAt(x, 0, 0, turn),
          frameAt(0, 0, deep / 2 - 0.2, 0),
        );
        buttress(site, at, {
          h: high * 0.86,
          w: pier * 0.95 + 0.2,
          deep: 1.1 + rank * 0.12,
          foot: -3.5,
          seed: this.#seed + i,
        });
      }
      site.solids.push({
        at: [x, high / 2, 0],
        half: [pier / 2 + 0.1, high / 2, deep / 2],
        turn: 0,
      });
    }
  }

  /** Steps that come down to the grass at one end, with beds beside them. */
  #stairs(e: Side, draw: Draw): void {
    const site = this.#site;
    const { hue, rank, wild } = site;
    const low = this.#deck(0);
    if (this.#broken && this.#broken(e < 0 ? 0.01 : 0.99) < low - 0.4) return;
    const frame = frameAt((e * this.#wide) / 2, 0, 0, (e * Math.PI) / 2);
    const joiner = site.joiner(frame);
    const n = Math.max(2, Math.round(low / 0.19));
    const wide = this.#deep - 0.5;
    for (let i = 0; i < n; i++) {
      const top = low * (1 - (i + 1) / (n + 1));
      const z = 0.17 + i * 0.33;
      let x = -wide / 2;
      while (x < wide / 2 - 0.05) {
        const own = 0.5 + 0.7 * draw();
        const long = wide / 2 - x - own < 0.35 ? wide / 2 - x : own;
        const at: Vec3 = [
          x + long / 2,
          (top - 0.7) / 2 + wobble(draw, 0.02),
          z,
        ];
        const size: Vec3 = [long - 0.012, top + 0.7, 0.4];
        const tone = hue.step - 0.1 + wobble(draw, 0.06);
        joiner.box(at, size, hue.trim, tone);
        if (draw() < 0.12 + 0.5 * wild) {
          const line = [
            placeIn(frame, x, top, z - 0.1),
            placeIn(frame, x + long * 0.7, top, z - 0.1),
          ];
          garland(site, line, draw() * 900, GRASS);
        }
        x += long;
      }
    }
    const spots: Bedded[] = [];
    const many = 3 + rank;
    for (const s of SIDES) {
      for (let i = 0; i < many; i++) {
        const [x, , z] = placeIn(
          frame,
          s * (wide / 2 + 0.55 + 0.5 * draw()),
          0,
          0.3 + (i * (n * 0.33 + 0.8)) / many,
        );
        spots.push({ x, z, back: 0.1 + 0.7 * draw() });
      }
    }
    garden(site, spots, draw);
  }

  /** Whether an arch is open at a height, so that nothing can be braced against it. */
  #isOpen(x: number, y: number): boolean {
    return this.#arches.some((arch) => (crownAt(arch, x) ?? -Infinity) > y);
  }

  /** Houses shoulder to shoulder along one side of the road. */
  #row(k: 0 | 1, s: Side, draw: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const wide = this.#wide;
    const many = HOUSES[rank][k];
    const all = wide * at5([0.3, 0.4, 0.62, 0.66, 0.72], rank);
    let from = -all / 2;
    for (let i = 0; i < many; i++) {
      const w = (all / many) * range(draw, 0.86, 1.02);
      const x = from + all / many / 2;
      from += all / many;
      if (many > 3 && draw() < 0.12) {
        plant(site, draw, {
          x,
          y: this.#deck(x / wide + 0.5),
          z: s * (this.#deep / 2 - 0.8),
          kind: "lime",
          scale: 0.36,
          leaves: 3400,
        });
      } else if (this.#carries(x, w)) {
        this.#house(x, w, s, this.#seed + 50 + i * 3 + k, draw);
      }
    }
  }

  /** Whether the bridge still stands under a house. */
  #carries(x: number, w: number): boolean {
    const broken = this.#broken;
    if (broken === undefined) return true;
    return [-0.5, -0.25, 0, 0.25, 0.5].every((e) => {
      const t = (x + e * w) / this.#wide + 0.5;
      return broken(t) >= this.#deck(t) - 0.55;
    });
  }

  #house(x: number, w: number, s: Side, seed: number, draw: Draw): void {
    const site = this.#site;
    const { rank, isRuined } = site;
    const wide = this.#wide;
    const deep = this.#deep;
    const deck = this.#deck;
    const l = deep * at5([0.62, 0.42, 0.4, 0.38, 0.37], rank);
    const tall = oneOf([2.4, 2.6, 4.7, 5], draw);
    const low = Math.min(
      deck((x - w / 2) / wide + 0.5),
      deck((x + w / 2) / wide + 0.5),
    );
    const y = Math.max(low, deck(x / wide + 0.5) - 0.15);
    const z = s * (deep / 2 - l / 2 + 0.36);
    const frame = frameAt(x, y, z, s > 0 ? 0 : Math.PI);
    const own = Math.min(w, 4.4);
    house(site, frame, {
      w: own,
      l,
      h: rank < 2 ? 2.2 : tall,
      rise: own * range(draw, 0.7, 1),
      seed,
      foot: Math.max(-0.62, low - y - 0.2),
      isPlastered: draw() < 0.8,
      isTimbered: draw() < 0.5,
      lit: 0.55,
      over: 0.24,
      ivy: 0.14,
      green: 0.24,
      roof: draw() < 0.72 ? site.roof : oneOf(["tile", "slate"] as const, draw),
      hasChimney: draw() < 0.65,
    });
    if (isRuined) return;
    // Struts from the bridge up to the overhang.
    const joiner = site.joiner(frame);
    for (const e of [-1, 0, 1]) {
      if (this.#isOpen(x + s * e * own * 0.42, low - 0.7)) continue;
      const foot: Vec3 = [e * own * 0.42, low - y - 0.62, l / 2 - 0.42];
      const top: Vec3 = [e * own * 0.42, low - y - 0.12, l / 2 - 0.03];
      joiner.bar(foot, top, 0.13, R.timber, -0.06);
    }
  }

  #turret(draw: Draw): void {
    const { rank } = this.#site;
    const side = this.#side;
    const at = frameAt(side * this.#wide * 0.42, 0, this.#deep / 2 - 0.5, 0);
    turret(this.#site, at, draw, {
      radius: 1.25 + rank * 0.12,
      tall: this.#deck(0.5 + side * 0.42) + 5 + rank,
      seed: this.#seed + 90,
      steep: 2.4,
      foot: -3.5,
    });
  }

  /** Lamp posts stand on the parapet at both ends. */
  #lamps(): void {
    const site = this.#site;
    for (const e of SIDES) {
      for (const s of SIDES) {
        const z = s * (this.#deep / 2 - 0.13);
        const turn = s > 0 ? Math.PI : 0;
        const at = frameAt(e * this.#wide * 0.44, this.#deck(0.06), z, turn);
        const joiner = site.joiner(at);
        joiner.box([0, 1.2, 0], [0.12, 2.1, 0.12], R.dark, 0.1);
        joiner.box([0, 0.72, 0], [0.3, 0.3, 0.3], site.hue.trim, 0);
        lantern(site, within(at, frameAt(0, 1.95, 0.06, 0)));
      }
    }
  }

  #foot(draw: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const wide = this.#wide;
    const deep = this.#deep;
    const n = 5 + rank;
    const step = (wide * 0.94) / n;
    const places = Array.from({ length: n + 1 }, (_, i) => (i - n / 2) * step);
    pierBeds(site, places, { pier: 0.8, deep, out: 1.4 });
    for (const s of rank > 1 ? ([1, -1] as const) : ([1] as const)) {
      plant(site, draw, {
        x: s * this.#side * wide * 0.44,
        z: -s * (deep / 2 + 2.2),
        kind: oneOf(["lime", "oak"] as const, draw),
        scale: 0.4 + rank * 0.08,
        leaves: 4500 + rank * 2000,
      });
    }
    if (site.decay <= 0.5) return;
    const { x, w } = this.#lost;
    const many = (site.isRuined ? 18 : 5) + rank * 5;
    rubble(
      site,
      site.draws("rubble"),
      many,
      (own) => [x + (own() - 0.5) * w * 1.2, (own() - 0.5) * (deep + 3)],
      { size: 0.7 + rank * 0.07 },
    );
  }
}

/** Raises a bridge, and says how far before its middle one arrives. */
export const bridge = (site: Site): number => new Bridge(site).build();
