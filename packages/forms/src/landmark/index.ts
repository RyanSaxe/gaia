// What a whole region is known by: one great work of many hands, that everybody
// steers by. It is seen from a kilometer away and from its doorstep.

import { type Vec3, totalOf } from "@gaia/numbers";
import type { Form } from "../form.ts";
import type { Marks } from "../paint/marks.ts";
import { PER_MARK } from "../paint/marks.ts";
import { BAGS, type Bag, type Paint, type Parts } from "../paint/paint.ts";
import { arcade } from "./arcade.ts";
import { bridge } from "./bridge.ts";
import { PLACED_BAGS, type Use } from "./cover.ts";
import { elder } from "./elder.ts";
import { planed } from "./grain.ts";
import { hall } from "./hall.ts";
import { chimneysOf } from "./house.ts";
import { keep } from "./keep.ts";
import { mill } from "./mill.ts";
import { Site, type SiteAsked } from "./site.ts";
import { touch } from "./touch.ts";
import { tower } from "./tower.ts";
import { gather } from "./trees.ts";

const FORMS = {
  tower,
  mill,
  keep,
  arcade,
  hall,
  bridge,
  tree: elder,
} as const;

export interface LandmarkAsked extends SiteAsked {
  readonly form: keyof typeof FORMS;
}

/** The marks a landmark of each weight may have. */
const BUDGETS = [60_000, 90_000, 130_000, 180_000, 250_000] as const;

/** One bag of one paint, with the parts that wait to be put in it. */
interface Pile {
  readonly marks: Marks;
  readonly uses: readonly Use[];
}

const sizeOf = ({ marks, uses }: Pile): number =>
  uses.reduce((sum, use) => sum + use.shown, marks.count);

const isBig = (pile: Pile): boolean => sizeOf(pile) > 400;

/**
 * Keeps a build within its budget. First an even share of the ivy goes, and what is
 * left grows a little to cover for it. Crowns give way next, and only when all that is
 * not enough do masonry and flower beds, because gaps show there first.
 */
class Budget {
  readonly #paints: readonly Paint[];
  readonly #uses: readonly Use[];
  readonly #most: number;

  constructor(paints: readonly Paint[], uses: readonly Use[], most: number) {
    this.#paints = paints;
    this.#uses = uses;
    this.#most = most;
  }

  get #count(): number {
    const own = this.#paints.flatMap(({ bags }) =>
      BAGS.map((name) => bags[name].count),
    );
    return this.#uses.reduce((sum, use) => sum + use.shown, totalOf(own));
  }

  #pile(paint: Paint, bag: Bag): Pile {
    const uses = this.#uses.filter((u) => u.paint === paint && u.bag === bag);
    return { marks: paint.bags[bag], uses };
  }

  #thin(piles: readonly Pile[], least: number): void {
    const over = this.#count - this.#most * 0.985;
    const all = totalOf(piles.map(sizeOf));
    if (over <= 0 || all === 0) return;
    const share = Math.max(least, 1 - over / all);
    const grow = Math.min(1.36, share ** -0.4);
    for (const { marks, uses } of piles) {
      for (const use of uses) {
        use.full *= share;
        use.mark *= grow;
      }
      let left = 0;
      marks.thin(() => {
        left += share;
        if (left < 1) return false;
        left--;
        return true;
      }, grow);
    }
  }

  keep(): void {
    const [own, ...rest] = this.#paints as [Paint, ...Paint[]];
    const piles = (paint: Paint, bags: readonly Bag[]): Pile[] =>
      bags.map((bag) => this.#pile(paint, bag));
    this.#thin(piles(own, ["leaves"]), 0.42);
    const crowns = rest.flatMap((paint) => piles(paint, ["canopy"]));
    this.#thin(crowns.filter(isBig), 0.6);
    const everything = [
      ...piles(own, ["leaves", "solids", "bloom"]),
      ...rest.flatMap((paint) => piles(paint, PLACED_BAGS)),
    ];
    this.#thin(everything.filter(isBig), 0.05);
    // A part shows whole marks only, so an even share can leave a few too many.
    while (this.#uses.length > 0 && this.#count > this.#most) {
      for (const use of this.#uses) use.full *= 0.99;
    }
  }
}

/** The ground a landmark covers and its height, by the marks it is painted with. */
function sizeOver(
  paints: readonly Paint[],
  uses: readonly Use[],
): Pick<Form, "radius" | "height"> {
  let [radius, height] = [1, 1];
  const reach = ([x, y, z]: Vec3): void => {
    radius = Math.max(radius, Math.hypot(x, z));
    height = Math.max(height, y);
  };
  for (const { bags } of paints) {
    for (const bag of PLACED_BAGS) {
      const { numbers } = bags[bag];
      for (let i = 0; i < numbers.length; i += PER_MARK) {
        reach(numbers.slice(i, i + 3) as unknown as Vec3);
      }
    }
  }
  for (const { at } of uses) {
    // A part reaches about half its width beyond its middle.
    const [x, y, z] = at.p;
    const out = 1 + (0.4 * at.size) / Math.max(1, Math.hypot(x, z));
    reach([x * out, y + 0.3 * at.size, z * out]);
  }
  return { radius, height };
}

export function landmark(asked: LandmarkAsked, parts: Parts): Form {
  const { form, rand, weight } = asked;
  const site = new Site({ ...asked, rand: rand.fork(form) }, parts);
  const { paint, more, cover } = site;
  paint.built.grained(planed(site, paint.built.draw));
  const front = FORMS[form](site);
  const budget = BUDGETS[weight];
  touch(site, budget * 0.1);
  for (const one of more) gather(site, one);
  const paints = [paint, ...more];
  new Budget(paints, cover.uses, budget).keep();
  const size = sizeOver(paints, cover.uses);
  cover.settle();
  const chimneys = chimneysOf(site);
  let vents: readonly Vec3[] | undefined;
  if (chimneys.length > 0) vents = chimneys;
  else if (site.isDerelict) vents = [];
  return {
    paints,
    ...size,
    sink: 1.2,
    solids: site.solids,
    lamps: site.lamps,
    ...(vents !== undefined && { chimneys: vents }),
    front: { at: [0, 0, front], turn: 0 },
  };
}
