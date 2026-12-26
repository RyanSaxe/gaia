// Stones people raised on end, from a way mark to a ring or a stone table.

import type { Age, Weight } from "../form.ts";
import { type Stream, TAU, type Vec3, scale, unit } from "@gaia/numbers";
import {
  type Group,
  type Spot,
  anyway,
  crumbs,
  lowestTop,
  polar,
  sunk,
} from "./group.ts";
import { block, boulder, pillar, plate } from "./shapes.ts";
import {
  type Stone,
  chipped,
  cut,
  highest,
  laid,
  middleOf,
  moved,
  split,
  tilted,
  turned,
} from "./stone.ts";

/** Where a stone stands, how it is turned and how far it leans. */
interface Stand {
  readonly at: Spot;
  readonly turn: number;
  readonly lean: number;
}

function raise(r: Stream, size: Vec3, { at, turn, lean }: Stand): Stone {
  const s = turned(pillar(size, r, { taper: r.range(0.05, 0.2) }), turn);
  const axis: Vec3 = [Math.cos(r.range(0, TAU)), 0, Math.sin(r.range(0, TAU))];
  return sunk(tilted(s, axis, lean), at, 0.14);
}

/** The stones people chose to raise: a tall post, a broad blade, a squat block, and one whose head is broken off at a steep slant. `k` is half the height of the tall one, meters. */
function chosen(r: Stream, k: number, stand: Stand): Stone {
  const body = r.pick(["post", "blade", "squat", "slant"] as const);
  const high = k * r.range(0.88, 1.12);
  if (body === "blade") {
    return raise(r, [k * 0.62, high * 0.82, k * 0.16], stand);
  }
  if (body === "squat") {
    return raise(r, [k * 0.44, high * 0.6, k * 0.34], stand);
  }
  const s = raise(r, [k * 0.35, high, k * 0.2], stand);
  if (body === "post") return s;
  const side = r.pick([Math.PI / 2, -Math.PI / 2]);
  const a = stand.turn + side + r.range(-0.4, 0.4);
  return chipped(s, [Math.sin(a) * 1.3, 1, Math.cos(a) * 1.3], k * 0.38);
}

/** A tall stone on its side in the grass, in one piece or two. */
function fallen(
  r: Stream,
  size: Vec3,
  at: Spot,
  turn: number,
): readonly Stone[] {
  const down = tilted(
    pillar(size, r),
    [1, 0, 0],
    Math.PI / 2 + r.range(-0.06, 0.06),
  );
  const s = sunk(turned(down, turn), at, 0.3);
  if (r.next() < 0.5) return [s];
  const way: Vec3 = [Math.sin(turn), r.range(-0.2, 0.2), Math.cos(turn)];
  return split(s, [at[0], 0, at[1]], way, 0.12);
}

const centered = (s: Stone): Stone => moved(s, scale(middleOf(s), -1));

/** What is left of a stone that snapped: the stump, and its head in the grass beside it. */
function snapped(s: Stone, f: Stream): readonly Stone[] {
  const top = highest(s);
  const m = middleOf(s);
  const at: Vec3 = [m[0], top * f.range(0.4, 0.6), m[2]];
  const seam: Vec3 = [f.range(-0.35, 0.35), 1, f.range(-0.35, 0.35)];
  const [low, head] = split(s, at, seam, 0.01);
  const a = f.range(0, TAU);
  const lies = tilted(
    centered(head),
    [Math.cos(a), 0, -Math.sin(a)],
    f.range(1.45, 1.6),
  );
  return [low, sunk(centered(lies), polar(a, top * 0.42), 0.34)];
}

const LEANS: Readonly<Record<Age, number>> = {
  0: 0.03,
  1: 0.05,
  2: 0.11,
  3: 0.2,
  4: 0.28,
};

/** What a standing group is made with. */
interface Site {
  readonly r: Stream;
  readonly age: Age;
  readonly turn: number;
  readonly lean: (f: Stream) => number;
}

/** Small stones packed round the foot of a great one. */
const packers = (
  { r }: Site,
  count: number,
  [x, z]: Spot,
  d: number,
  k: number,
): Stone[] =>
  Array.from({ length: count }, (_, i) => {
    const f = r.fork(`packer ${x} ${i}`);
    const a = f.range(0, TAU);
    const s = boulder([k, k * 0.7, k * 0.8], f, { round: 0.1, chips: 2 });
    return sunk(s, [x + Math.sin(a) * d, z + Math.cos(a) * d], 0.42);
  });

function wayMark(site: Site): readonly Stone[] {
  const { r, age, turn, lean } = site;
  const f = r.fork("mark");
  const size: Vec3 = [0.19, f.range(0.36, 0.52), 0.13];
  const s = raise(f, size, { at: [0, 0], turn, lean: lean(f) });
  const count = age > 2 ? 5 : 3;
  return [
    ...(age === 4 ? snapped(s, f) : [s]),
    ...packers(site, count, [0, 0], 0.27, 0.11),
  ];
}

function alone(site: Site): readonly Stone[] {
  const { r, age, turn, lean } = site;
  const f = r.fork("stone");
  const s = chosen(f, 0.82, { at: [0, 0], turn, lean: lean(f) * 1.2 });
  const out = [
    ...(age === 4 ? snapped(s, f) : [s]),
    ...packers(site, 5, [0, 0], 0.44, 0.17),
  ];
  if (f.next() >= 0.6) return out;
  const at = polar(turn + f.pick([1.5, -1.5]), 0.7);
  const small = raise(r.fork("small"), [0.17, 0.34, 0.14], {
    at,
    turn,
    lean: 0.1,
  });
  return [...out, small];
}

function pair(site: Site): readonly Stone[] {
  const { r, age, turn, lean } = site;
  const f = r.fork("stone");
  const out = [
    chosen(f, 1.42, { at: [0, 0], turn, lean: lean(f) }),
    ...packers(site, 5, [0, 0], 0.72, 0.22),
  ];
  const isAlone = age < 3 && f.next() < 0.4;
  const at = polar(turn + f.pick([1.4, -1.4]), 1.15);
  if (isAlone) return out;
  const two = r.fork("two");
  if (age > 2) {
    return [...out, ...fallen(two, [0.26, 0.75, 0.2], at, turn + 0.5)];
  }
  const k = f.range(0.6, 0.95);
  const stand = { at, turn: turn + 0.3, lean: lean(f) };
  return [...out, chosen(two, k, stand)];
}

/** Four in a row like people waiting. */
const row = (site: Site): readonly Stone[] =>
  [1.1, 1.65, 1.35, 0.8].flatMap((tall, i) => {
    const { r, age, turn, lean } = site;
    const f = r.fork(`row ${i}`);
    const at: Spot = [
      (i - 1.5) * 1.25 + f.range(-0.12, 0.12),
      f.range(-0.25, 0.25),
    ];
    const h = tall * f.range(0.9, 1.15);
    const isDown = (age === 4 && i === 1) || (age === 3 && i === 3);
    const stand = (): Stand => ({
      at,
      turn: turn * 0.5 + f.range(-0.2, 0.2),
      lean: lean(f),
    });
    const stones = isDown
      ? fallen(f, [0.4, h, 0.28], [at[0], 0.7], f.range(-0.5, 0.5))
      : [chosen(f, h, stand())];
    return [...stones, ...packers(site, 2, at, 0.6, 0.2)];
  });

/** A gate of two stones with a third lying over them. */
function gate(site: Site): readonly Stone[] {
  const { r, age, lean } = site;
  const f = r.fork("gate");
  const leg = (k: -1 | 1): Stone =>
    raise(r.fork(`leg ${k}`), [0.45, 1.5, 0.36], {
      at: [k * 0.95, 0],
      turn: 0,
      lean: lean(r.fork(`lean ${k}`)) * 0.35,
    });
  const legs = [leg(-1), leg(1)] as const;
  const top = lowestTop(legs) - 0.12;
  const bed = unit([f.range(-0.03, 0.03), 1, 0]);
  const [left, right] = legs.map((s) => cut(s, { n: bed, d: top })) as [
    Stone,
    Stone,
  ];
  const beam = block([1.65, 0.36, 0.46], f, { chips: 12, rough: 0.16 });
  const stands =
    age === 4
      ? [
          left,
          tilted(right, [0.4, 0, 1], -0.22, [0.95, 0, 0]),
          sunk(tilted(turned(beam, 0.7), [0, 0, 1], 0.24), [0.35, 0.85], 0.15),
        ]
      : [left, right, laid(beam, bed, top)];
  return [
    ...stands,
    ...packers(site, 4, [-0.95, 0], 0.62, 0.22),
    ...packers(site, 4, [0.95, 0], 0.62, 0.22),
  ];
}

/** How likely a stone of a ring has fallen, by age. */
const DOWN: Readonly<Record<Age, number>> = {
  0: 0,
  1: 0,
  2: 0.12,
  3: 0.28,
  4: 0.5,
};

/** A ring about an altar, with one stone greater than the others. */
function ring(site: Site): readonly Stone[] {
  const { r, age, lean } = site;
  const n = r.pick([7, 8, 9]);
  const skew = r.range(0, TAU);
  const stones = Array.from({ length: n }, (_, i): readonly Stone[] => {
    const f = r.fork(`ring ${i}`);
    const a = skew + ((i + f.range(-0.16, 0.16)) / n) * TAU;
    const at = polar(a, 3.2 * f.range(0.94, 1.04));
    if (i === 0) {
      const stand = { at, turn: a, lean: lean(f) };
      return [raise(f, [0.62, 1.75, 0.38], stand)];
    }
    const h = f.range(0.75, 1.4);
    if (f.next() >= DOWN[age]) {
      return [chosen(f, h, { at, turn: a, lean: lean(f) })];
    }
    return fallen(f, [0.4, h, 0.28], polar(a, 3), a + f.range(-0.5, 0.5));
  }).flat();
  const altar = plate([0.95, 0.2, 0.6], r.fork("altar"));
  return [
    ...stones,
    sunk(turned(altar, r.range(0, 3)), [0, 0], 0.1),
    ...packers(site, 4, [0.2, 0], 1.3, 0.2),
  ];
}

/** A stone table: three to five uprights and one enormous cap. */
function table(site: Site): readonly Stone[] {
  const { r, age, lean } = site;
  const n = r.pick([3, 4, 5]);
  const skew = r.range(0, TAU);
  const low = r.range(1.5, 1.8);
  const bed = unit([r.range(-0.09, 0.09), 1, r.range(-0.09, 0.09)]);
  const legs = Array.from({ length: n }, (_, i) => {
    const f = r.fork(`leg ${i}`);
    const a = skew + ((i + f.range(-0.12, 0.12)) / n) * TAU;
    const stand = { at: polar(a, 1.4), turn: a, lean: lean(f) * 0.4 };
    return cut(raise(f, [0.52, 1.35, 0.32], stand), { n: bed, d: low });
  });
  const f = r.fork("cap");
  const cap = plate([2.55, 0.36, 1.95], f, { sides: 8, chips: 10 });
  const slid = (): Stone =>
    moved(tilted(moved(cap, [0.5, 0, 0.3]), [0.3, 0, 1], -0.36), [0, 0.95, 0]);
  return [
    ...legs,
    age === 4 ? slid() : laid(anyway(cap, f), bed, low),
    ...[0, 1, 2].flatMap((i) =>
      packers(site, 3, polar(i * 2.1, 2.2), 0.8, 0.26),
    ),
  ];
}

function raisedAt(w: Weight, site: Site): readonly Stone[] {
  if (w === 0) return wayMark(site);
  if (w === 1) return alone(site);
  if (w === 2) return pair(site);
  const isFirst = site.r.next() < 0.5;
  if (w === 3) return isFirst ? row(site) : gate(site);
  return isFirst ? ring(site) : table(site);
}

export function standing(w: Weight, age: Age, r: Stream): Group {
  const site: Site = {
    r,
    age,
    turn: r.range(-0.6, 0.6),
    lean: (f) => f.range(-1, 1) * LEANS[age],
  };
  const small = (): Stone[] =>
    crumbs(r, w, 0.8 + w * 0.5, 1 + w * 0.7, 0.08 + 0.04 * w);
  return { stones: [...raisedAt(w, site), ...small()], moss: 0.7, ivy: 0.8 };
}
