// The form of one cloud: its heads and its frame. Lengths are in widths of the
// cloud, x to the right and y up from its floor.

import { type Draw, between, clamp, drawsOf, lerp, noise } from "./numbers.ts";

/** Left, bottom, right and top of a frame, in widths of the cloud from the middle of its floor. */
export type Frame = readonly [number, number, number, number];

/** One top of a skyline: where it stands, its height as a share of the cloud's, and half its width. */
interface Top {
  readonly x: number;
  readonly h: number;
  readonly w: number;
}

/** What a kind of cloud is made of. */
interface Make {
  /** The cloud's height. */
  readonly tall: number;
  readonly tops: readonly Top[];
  /** How many heads stand inside the skyline. */
  readonly inner: number;
  /** How far the air has torn it. */
  readonly torn: number;
  /** How far the wind leans it over. */
  readonly lean?: number;
  /** How much its floor rises from one end to the other. */
  readonly slope?: number;
  /** A summer cloud: shoulders without horns or loose bits. */
  readonly clean?: true;
}

const top = (x: number, h: number, w: number): Top => ({ x, h, w });

/** One summit off the middle and a long low tail. */
function heap(d: Draw): Make {
  const m = between(d, 0.24, 0.44);
  return {
    tall: between(d, 0.3, 0.42),
    tops: [
      top(m, 1, between(d, 0.17, 0.25)),
      top(
        m + between(d, 0.2, 0.32),
        between(d, 0.45, 0.8),
        between(d, 0.12, 0.2),
      ),
      top(
        m - between(d, 0.15, 0.24),
        between(d, 0.3, 0.62),
        between(d, 0.1, 0.16),
      ),
      top(
        between(d, 0.74, 0.9),
        between(d, 0.18, 0.42),
        between(d, 0.08, 0.16),
      ),
    ],
    inner: 15,
    torn: 0.55,
  };
}

/** Small heads of unequal height side by side on one long flat floor, with a gap or two. */
function street(d: Draw): Make {
  const most = 6 + Math.floor(d() * 4);
  const tops: Top[] = [];
  let x = 0.05;
  for (let i = 0; i < most && x < 0.97; i++) {
    const w = between(d, 0.045, 0.12);
    const high = d() < 0.25 ? between(d, 0.8, 1) : between(d, 0.3, 0.72);
    tops.push(top(x + w * 0.7, high, w));
    x += w * between(d, 1, 1.9) + (d() < 0.2 ? 0.08 : 0);
  }
  return { tall: between(d, 0.13, 0.19), tops, inner: 10, torn: 0.5 };
}

/** A tall head that leans with the wind above its low company. */
function tower(d: Draw): Make {
  const m = between(d, 0.32, 0.5);
  return {
    tall: between(d, 0.62, 0.86),
    lean: between(d, 0.12, 0.34),
    tops: [
      top(m, 1, between(d, 0.12, 0.17)),
      top(
        m + between(d, 0.12, 0.2),
        between(d, 0.5, 0.72),
        between(d, 0.1, 0.15),
      ),
      top(
        m - between(d, 0.14, 0.24),
        between(d, 0.22, 0.42),
        between(d, 0.12, 0.18),
      ),
      top(
        between(d, 0.72, 0.88),
        between(d, 0.14, 0.3),
        between(d, 0.08, 0.16),
      ),
    ],
    inner: 17,
    torn: 0.55,
  };
}

/** Half gone: one good shoulder left, the rest eaten to rags. */
function ragged(d: Draw): Make {
  const m = between(d, 0.22, 0.38);
  return {
    tall: between(d, 0.24, 0.34),
    tops: [
      top(m, 1, between(d, 0.13, 0.2)),
      top(
        m + between(d, 0.18, 0.28),
        between(d, 0.5, 0.75),
        between(d, 0.1, 0.16),
      ),
      top(between(d, 0.62, 0.8), between(d, 0.4, 0.62), between(d, 0.1, 0.17)),
    ],
    inner: 9,
    torn: 1.25,
  };
}

/** Wide and low, many shoulders behind one another. Its floor lies behind the hills. */
function bank(d: Draw): Make {
  const n = 7 + Math.floor(d() * 3);
  const summit = between(d, 0.3, 0.7);
  return {
    tall: between(d, 0.2, 0.27),
    tops: Array.from({ length: n }, (_, i) => {
      const x = clamp((i + between(d, 0.2, 0.8)) / n, 0.05, 0.95);
      return top(
        x,
        (1 - 0.6 * Math.abs(x - summit)) * between(d, 0.5, 1),
        between(d, 0.08, 0.15),
      );
    }),
    inner: 24,
    torn: 0.35,
  };
}

/** The summer cumulus: one high dome a little off the middle, shoulders that step down from it to both sides, one flat floor. */
function cumulus(d: Draw): Make {
  const m = between(d, 0.4, 0.6);
  const l = between(d, 0.17, 0.23);
  const k = between(d, 0.17, 0.23);
  return {
    tall: between(d, 0.42, 0.54),
    tops: [
      top(m, 1, between(d, 0.19, 0.25)),
      top(m - l, between(d, 0.6, 0.8), between(d, 0.13, 0.17)),
      top(m + k, between(d, 0.5, 0.74), between(d, 0.13, 0.17)),
      top(
        m - l - between(d, 0.12, 0.17),
        between(d, 0.28, 0.46),
        between(d, 0.1, 0.14),
      ),
      top(
        m + k + between(d, 0.12, 0.17),
        between(d, 0.24, 0.42),
        between(d, 0.1, 0.14),
      ),
    ].filter((t) => t.x > 0.06 && t.x < 0.94),
    inner: 26,
    torn: 0.28,
    clean: true,
  };
}

/** The cumulus's smaller company: a dome and a shoulder or two on the same flat floor. */
function hump(d: Draw): Make {
  const m = between(d, 0.34, 0.62);
  const shoulders = 2 + Math.floor(d() * 2);
  return {
    tall: between(d, 0.27, 0.38),
    tops: [
      top(m, 1, between(d, 0.18, 0.25)),
      ...Array.from({ length: shoulders }, (_, i) =>
        top(
          clamp(m + (i % 2 === 1 ? -1 : 1) * between(d, 0.2, 0.34), 0.1, 0.9),
          between(d, 0.38, 0.72),
          between(d, 0.11, 0.17),
        ),
      ),
    ],
    inner: 13,
    torn: 0.42,
    clean: true,
  };
}

/** A far row: a street with less in it. */
function low(d: Draw): Make {
  const count = 3 + Math.floor(d() * 3);
  return {
    tall: between(d, 0.11, 0.18),
    tops: Array.from({ length: count }, (_, i) =>
      top(
        between(d, 0.12, 0.88),
        i === 0 ? 1 : between(d, 0.25, 0.8),
        between(d, 0.07, 0.17),
      ),
    ),
    inner: 8,
    torn: 0.35,
  };
}

/** An evening slab: long and flat-bodied, its upper edge in steps. */
function slab(d: Draw): Make {
  const n = 5 + Math.floor(d() * 4);
  const summit = between(d, 0.2, 0.8);
  return {
    tall: between(d, 0.2, 0.31),
    tops: Array.from({ length: n }, (_, i) => {
      const x = clamp((i + between(d, 0.15, 0.85)) / n, 0.08, 0.92);
      return top(
        x,
        clamp(
          (1 - 1.15 * Math.abs(x - summit)) * between(d, 0.55, 1.15),
          0.22,
          1,
        ),
        between(d, 0.07, 0.15),
      );
    }),
    inner: 20,
    slope: between(d, -0.1, 0.1),
    torn: 0.7,
  };
}

/** The longest evening bodies: a slab drawn out into a line. */
function line(d: Draw): Make {
  const drawnOut = slab(d);
  return {
    ...drawnOut,
    tall: between(d, 0.12, 0.17),
    tops: [
      ...drawnOut.tops,
      top(between(d, 0.05, 0.95), between(d, 0.4, 0.9), between(d, 0.05, 0.09)),
    ],
    inner: 22,
    slope: (drawnOut.slope ?? 0) * 0.8,
  };
}

/** Torn low cloud and high scraps, all bays and gaps. It has no heads, only a frame: `volume.ts` makes its body. */
const scud = (): Make => ({ tall: 0.24, tops: [], inner: 0, torn: 1 });

const MAKES = {
  heap,
  street,
  tower,
  ragged,
  bank,
  cumulus,
  hump,
  low,
  slab,
  line,
  scud,
} satisfies Record<string, (d: Draw) => Make>;

/** A cloud with a body. A wisp has none: `cloud.ts` paints it in a few long pulls. */
export type BodyKind = keyof typeof MAKES;

/** A round head, or a smaller one on its edge. */
export interface Puff {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly seed: number;
}

export interface Head extends Puff {
  /** A chance of its own, 0 to 1. */
  readonly own: number;
  readonly kids: readonly Puff[];
}

export interface Shape {
  readonly kind: BodyKind;
  readonly seed: number;
  readonly tall: number;
  /** 1 when the lee side is on the right, else -1. */
  readonly way: 1 | -1;
  readonly slope: number;
  readonly lean: number;
  readonly torn: number;
  readonly clean: boolean;
  readonly frame: Frame;
  readonly heads: readonly Head[];
  /** Loose scraps beside the body. */
  readonly bits: readonly Puff[];
  /** The body's height at x. */
  readonly skyline: (x: number) => number;
}

interface DrawnHead extends Head {
  readonly depth: number;
}

/** The scud's frame is fixed, because no head tells how far it reaches. */
const SCUD_FRAME: Frame = [-0.18, -0.14, 1.18, 0.42];

function skylineOf(make: Make): (x: number) => number {
  const floor = make.clean === true ? 0.05 : 0.12;
  return (x) => {
    let high = floor * Math.sqrt(Math.max(0, Math.sin(Math.PI * clamp(x))));
    for (const t of make.tops) {
      const d = Math.abs(x - t.x) / t.w;
      if (d >= 1.25) continue;
      high = Math.max(
        high,
        t.h * Math.sqrt(Math.max(0, 1 - (d / 1.25) ** 2.2)),
      );
    }
    return high;
  };
}

/** The smaller heads that boil up on the edge of one, the highest first. */
function kidsOf(
  h: Omit<Head, "kids">,
  tall: number,
  seed: number,
  d: Draw,
): Puff[] {
  const busy = noise(h.x * 6.3, (h.y / tall) * 2.1, seed % 991);
  if (busy < 0.4) return [];
  const count = Math.round(lerp(2, 9, (busy - 0.4) / 0.6));
  let angle = Math.PI / 2 + (d() - 0.5) * 2.2 - 0.8 * d();
  const kids = Array.from({ length: count }, () => {
    const r = h.r * lerp(0.16, 0.52, d() ** 1.7);
    angle += (d() < 0.7 ? 1 : -1.6) * between(d, 0.2, 0.55);
    const out = h.r * between(d, 0.72, 1);
    const dx = Math.cos(angle) * out;
    const dy = Math.sin(angle) * out;
    return { dx, dy, r, seed: Math.floor(d() * 1e6) };
  });
  return kids
    .toSorted((p, q) => q.dy - p.dy)
    .map((k) => ({ x: h.x + k.dx, y: h.y + k.dy, r: k.r, seed: k.seed }));
}

type Place = (x: number, y: number) => readonly [number, number];

function bitsOf(tall: number, place: Place, d: Draw): Puff[] {
  const bits: Puff[] = [];
  const groups = 1 + Math.floor(d() * 3);
  for (let i = 0; i < groups; i++) {
    const x = d() < 0.7 ? 0.92 + 0.22 * d() : -0.1 * d();
    const y = tall * between(d, 0.05, 0.5) * d();
    const wide = tall * between(d, 0.04, 0.1);
    for (let k = 0; k < 4; k++) {
      const [X, Y] = place(
        x + wide * between(d, -2.2, 2.2),
        y + wide * between(d, -0.5, 0.6),
      );
      bits.push({
        x: X,
        y: Y,
        r: wide * between(d, 0.4, 1),
        seed: Math.floor(d() * 1e6),
      });
    }
  }
  return bits;
}

function frameOf(reach: readonly Puff[], tall: number): Frame {
  const pad = 0.1;
  return [
    Math.min(...reach.map((p) => p.x - p.r * 1.4)) - pad,
    Math.min(-0.16, Math.min(...reach.map((p) => p.y - p.r)) - 0.06),
    Math.max(...reach.map((p) => p.x + p.r * 1.4)) + pad,
    Math.max(tall * 1.22, ...reach.map((p) => p.y + p.r * 1.4)) +
      tall * 0.05 +
      pad * 0.6,
  ];
}

/** Returns the form of a cloud. It keeps the form for its whole life, and age only takes strokes away. */
export function shapeOf(seed: number, kind: BodyKind): Shape {
  const d = drawsOf(seed);
  const make = MAKES[kind](d);
  const { tall } = make;
  const way = d() < 0.5 ? 1 : -1;
  const flip = (x: number): number => (way > 0 ? x : 1 - x);
  const lean = (make.lean ?? 0) * way;
  const slope = make.slope ?? 0;
  const sky = skylineOf(make);
  const place: Place = (x, y) => [
    flip(x) + lean * (Math.max(0, y) / tall) ** 1.3 * tall,
    y + slope * (flip(x) - 0.5),
  ];

  const standing: (Omit<DrawnHead, "kids"> & { readonly quiet: boolean })[] =
    [];
  for (let x = 0.03; x < 0.98;) {
    const e = sky(x) * tall;
    const r = clamp(e * between(d, 0.28, 0.5), tall * 0.05, tall * 0.32);
    const [X, Y] = place(x, Math.max(r * 0.3, e - r * between(d, 0.85, 1.05)));
    const depth = -e * 2 + d() * 0.1 * tall;
    const own = d();
    const headSeed = Math.floor(d() * 1e6);
    standing.push({
      x: X,
      y: Y,
      r,
      depth,
      quiet: false,
      own,
      seed: headSeed,
    });
    x += r * between(d, 0.6, 1.25);
  }
  for (let i = 0; i < make.inner; i++) {
    const x = between(d, 0.06, 0.94);
    const e = sky(x) * tall;
    const y = e * lerp(0.66, 0.08, d() ** 0.8);
    const r = clamp(e * between(d, 0.2, 0.42), tall * 0.05, tall * 0.3);
    const depth = -y * 2 + d() * 0.1 * tall;
    const quiet = d() < 0.45;
    const [X, Y] = place(x, y);
    const own = d();
    const headSeed = Math.floor(d() * 1e6);
    standing.push({ x: X, y: Y, r, depth, quiet, own, seed: headSeed });
  }
  const heads: Head[] = standing
    .map((h) => ({ ...h, kids: h.quiet ? [] : kidsOf(h, tall, seed, d) }))
    .toSorted((a, b) => a.depth - b.depth);
  const bits = make.clean === true ? [] : bitsOf(tall, place, d);
  const floorAt = (h: Head): number => slope * (h.x - 0.5);
  return {
    kind,
    seed,
    tall,
    way,
    slope,
    lean,
    torn: make.torn,
    clean: make.clean === true,
    frame: kind === "scud" ? SCUD_FRAME : frameOf([...heads, ...bits], tall),
    heads: heads.map((h) => ({
      ...h,
      kids: h.kids.filter((k) => k.y > floorAt(h) + k.r * 0.2),
    })),
    bits,
    skyline: (x) => sky(clamp(flip(x))) * tall,
  };
}
