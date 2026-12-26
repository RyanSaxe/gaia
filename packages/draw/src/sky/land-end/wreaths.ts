// The low cloud along the feet of the mountains: long uneven wreaths with wide gaps
// between them. A painter builds each from round billows with smaller ones on their
// shoulders, all on one low base. Those lower down stand nearer to us, so every bright
// crown is cut out against the shaded foot of the one behind it.

import { type Stream, TAU, lerp } from "@gaia/numbers";

/** One wreath: the way round to its middle, and in radians of sky how high its base lies, how wide it is to each side and how tall. */
export type Wreath = readonly [
  at: number,
  base: number,
  wide: number,
  tall: number,
];
/** A round mass in its wreath's own frame, x from its middle and y from its base. */
export type Billow = readonly [x: number, y: number, r: number, depth: number];
/** A round head of the outline: its middle and half width in shares of the wreath's width, and its height in shares of the wreath's. */
export type Head = readonly [middle: number, wide: number, high: number];

/** How much of the way round they fill. */
const MIST = 0.75;

export function wreathsOf(stream: Stream): Wreath[] {
  const n = Math.round(3 + 4 * MIST);
  const turn = stream.range(0, TAU);
  const all: Wreath[] = [];
  for (let i = 0; i < n; i++) {
    const at = turn + ((i + stream.range(0, 0.6)) / n) * TAU;
    const tall = stream.range(0.055, 0.1);
    all.push([at, stream.range(0.03, 0.055), stream.range(0.14, 0.3), tall]);
    if (stream.next() >= 0.6) continue;
    all.push([
      at + stream.pick([-1, 1]) * stream.range(0.16, 0.3),
      stream.range(0.035, 0.07),
      stream.range(0.07, 0.13),
      tall * stream.range(0.4, 0.75),
    ]);
  }
  return all;
}

/** The outline is a few round heads of unequal height with a dip between them, the leader off to one side. One head alone is a chimney. */
function headsOf(
  d: Stream,
  side: number,
  lead: number,
): readonly [Head, Head, Head] {
  return [
    [lead, d.range(0.4, 0.52), 1],
    [lead - side * d.range(0.5, 0.68), d.range(0.36, 0.5), d.range(0.5, 0.78)],
    [lead + side * d.range(0.38, 0.5), d.range(0.26, 0.36), d.range(0.3, 0.55)],
  ];
}

/** How far the outline lies below the top at a share of the width, 0 to 1. */
const fallAt = (heads: readonly Head[], u: number): number => {
  const rim = Math.min(1, Math.max(0, 1 - Math.abs(u)) / 0.3) ** 0.6;
  const top = heads.reduce(
    (most, [middle, wide, high]) =>
      Math.max(
        most,
        high * Math.max(0, 1 - ((u - middle) / (1.15 * wide)) ** 2) ** 0.8,
      ),
    0.28 * Math.max(0, 1 - u * u),
  );
  return 1 - rim * top;
};

/** Whether a billow lies wholly behind a nearer one, where nobody sees it. */
const isHidden = (a: Billow, all: readonly Billow[]): boolean =>
  all.some(
    (b) =>
      b !== a &&
      b[3] > a[3] &&
      Math.hypot(a[0] - b[0], a[1] - b[1]) + a[2] < b[2],
  );

/** The billows of a wreath and the three heads they are heaped into. */
export function billowsOf(
  [, , wide, tall]: Wreath,
  d: Stream,
): { readonly billows: readonly Billow[]; readonly heads: readonly Head[] } {
  const all: Billow[] = [];
  const side = d.next() < 0.5 ? -1 : 1;
  const unit = Math.min(wide * 0.62, tall);
  const add = (x: number, y: number, r: number): void => {
    if (y <= -0.2 * r || r <= 0.062 * tall) return;
    all.push([x, y, r, (tall - y) * 0.7 + d.range(-0.16, 0.16) * unit]);
  };
  /** Smaller billows sit on the upper shoulders of a larger one, never evenly. */
  const crowned = (x: number, y: number, r: number): void => {
    add(x, y, r);
    const from = d.range(-0.35, 0);
    const to = Math.PI + d.range(0, 0.35);
    for (let i = 0; i < 3; i++) {
      const a = lerp(from, to, (i + d.next()) / 3);
      const own = r * d.range(0.26, 0.6);
      const off = r * d.range(0.55, 0.9);
      add(x + Math.cos(a) * off * 1.1, y + Math.sin(a) * off * 0.85, own);
    }
  };
  const lead = side * d.range(0.12, 0.36);
  const n = Math.max(6, Math.round((wide / unit) * 5));
  const notch = d.range(-0.8, 0.8);
  const heads = headsOf(d, side, lead);
  for (let i = 0; i < n; i++) {
    const u = lerp(-0.92, 0.92, (i + d.next()) / n);
    const fall = fallAt(heads, u);
    const cut = 0.06 * Math.exp(-(((u - notch) / 0.12) ** 2));
    const high =
      tall *
      Math.max(0.16, (1 - fall) * d.range(0.8, 0.9) - cut) *
      d.range(0.82, 1.08);
    const r = unit * lerp(0.23, 0.12, fall) * d.range(0.8, 1.25);
    crowned(u * wide, high - r * 0.6, r);
  }
  // The leader has shoulders, or it would stand on the wreath like a head on a body.
  for (const s of [-1, 1]) {
    crowned(
      (lead + s * d.range(0.13, 0.2)) * wide,
      tall * d.range(0.54, 0.68),
      unit * d.range(0.17, 0.23),
    );
  }
  // Inside the outline billows of every size lie scattered, never in columns, or the cloud would hang in folds like a curtain.
  for (let i = 0; i < n * 3; i++) {
    const u = lerp(-0.85, 0.85, (i * 0.618034 + d.range(0, 0.1)) % 1);
    const high = tall * 0.8 * (1 - fallAt(heads, u));
    crowned(u * wide, high * d.range(0.12, 0.85), unit * d.range(0.07, 0.19));
  }
  for (let i = 0; i < n; i++) {
    const u = lerp(-1, 1, (i + d.next()) / n);
    crowned(
      u * wide * 1.04,
      unit * d.range(0.02, 0.1),
      unit * lerp(0.17, 0.08, Math.abs(u)) * d.range(0.8, 1.2),
    );
  }
  // A great soft body stands behind them all, so nothing shows through the middle of a mass.
  for (let i = 0; i < 11; i++) {
    const u = lerp(-0.8, 0.8, i / 10);
    const high = tall * 0.84 * (1 - fallAt(heads, u));
    const r = Math.min(unit * 0.24, Math.max(high * 0.45, unit * 0.09));
    let y = r * 0.5;
    do {
      all.push([(u + d.range(-0.07, 0.07)) * wide, y, r, -0.3 * tall]);
      y += r * 0.8;
    } while (y < high - r * 1.25);
  }
  return { billows: all.filter((a) => !isHidden(a, all)), heads };
}
