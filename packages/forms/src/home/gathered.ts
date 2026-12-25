// Homes that gather round one hearth.

import type { Draft } from "./draft.ts";
import type { Span } from "./volumes.ts";

/** Gables crowd together, with the wing's roof running down over a deep porch where a tradition allows it. */
export function gathered(d: Draft): void {
  const { t, m, one, main } = d;
  const k = d.weight - 2;
  const w = d.range(3.35, 3.75) + 0.2 * k;
  const len = d.range(6.4, 7.6) + 0.5 * k;
  const deep = 8 + 0.6 * k;
  const sweepIn = d.sweeps && d.flip(0.75) ? d.range(1, 1.5) : 0;
  const gable = d.across("gable", [-w, w], [0, -deep], main + 0.05, {
    sweepIn,
    hipFront: frontHip(d, 0.3),
    hipBack: d.flip(0.4) ? Math.max(t.hip, 0.4) : t.hip,
  });
  const h = d.climbs ? main - d.range(0.5, 1) : one;
  const wing = wingBeside(d, w, len, h);
  d.stack(wing, 0, m * wing.l * 0.22);
  d.stack(gable, 0, -gable.l * 0.1);
  d.dormer(wing, "front", d.flip() ? 3 : 2, 0.55);
  d.dormer(gable, "in", 1, 0.5);
  d.dormer(wing, "back", 1, 0.5);
  belvedere(d, [w + 1.6, -5.2]);
  if (d.weight >= 3) {
    const second = d.across(
      "second",
      [w + len - 3.7, w + len + 0.1],
      [d.range(-0.9, 0.1), -7.6],
      h + 0.45,
    );
    const rear = d.across(
      "rear",
      [w + 0.6, w + 5],
      [-5, -deep - d.range(2.6, 3.6)],
      Math.max(one, main - t.floor * 0.6),
      { hipFront: 0 },
    );
    d.stack(rear, 0, -rear.l * 0.2);
    d.dormer(second, "out", 1, 0.5);
  }
  if (d.weight < 4) return;
  d.spire([-w - 0.4, -deep + 1.4], d.range(1.7, 2), main + t.floor * 0.95);
  const low = d.along("low", [-w - 6.2, -w + 0.3], [-2.6, -7], one, {
    hipIn: 0,
  });
  d.glass = { u: -w - 4.2, z: -2.6, fall: "front" };
  d.stack(low, 0, -m * 2);
}

/** Whoever hips every roof hips this gable as well. The others do so by chance. */
export function frontHip(d: Draft, share: number): number {
  if (d.t.hip === 1) return 1;
  return d.flip(share) ? d.t.hip : 0;
}

/** A full hip by chance, or else what the tradition likes. */
const hipOr = (d: Draft, share: number): number =>
  d.flip(share) ? 1 : d.t.hip;

/** A square lookout over the roof, on a villa of middle size. */
export function belvedere(d: Draft, at: readonly [number, number]): void {
  if (d.weight === 2 && d.t.cover === "pantile" && d.flip(0.7)) {
    d.square("belvedere", at, 2.7, d.one + d.t.floor * 0.95);
  }
}

/** The wing beside the gable, with the door and its porch. */
function wingBeside(d: Draft, w: number, len: number, h: number): Span {
  const { t, one } = d;
  const isDeep = !t.coping && t.cover !== "pantile" && h === one;
  const long = [w - 0.4, w + len] as const;
  const wing = d.along("wing", long, [-1.7, -7.3], h, {
    pitch: 0.92,
    hipIn: 0,
    ...(isDeep
      ? {
          frontOver: { ov: 2.8, eave: 2.35 },
          hipOut: hipOr(d, 0.5),
        }
      : {}),
  });
  d.doorIn(wing, w + 1.1, -1.7);
  if (!isDeep) {
    d.entry(w + 1.35, -1.7, one, 2.3);
    return wing;
  }
  const hasRoom = d.flip(0.6);
  if (hasRoom) d.roomUnder(wing, { u: w, from: 2.5, to: len });
  d.porchOver([w + 0.12, hasRoom ? w + 2.5 : w + len - 0.1], [-1.7, 0.75], {
    y: 2.35,
    hasRail: !hasRoom && t.porch !== "arcade",
  });
  return wing;
}

/** A long ridge crossed by a tall gable that steps forward, with a deep porch beside it. */
export function crossed(d: Draft): void {
  const { t, m, one, main } = d;
  const k = d.weight - 2;
  const wide = d.range(5.4, 6);
  const right = d.range(7.6, 9.4) + k * 0.6;
  const g0 = d.range(-2.9, -1.8);
  const g1 = g0 + d.range(4.6, 5.4);
  const out = d.range(0.9, 2);
  const h = d.climbs ? main - d.range(0.3, 0.8) : one;
  const left = -d.range(4.2, 5.4);
  const long = d.along("main", [left, right], [0, -wide], h, {
    hipIn: t.hip === 1 ? 1 : hipOr(d, 0.6),
    hipOut: hipOr(d, 0.5),
  });
  const back = -wide - d.range(0, 1.4);
  const top = Math.max(main, h);
  const gable = d.across("gable", [g0, g1], [out, back], top + 0.3, {
    sweepOut: d.sweeps && d.flip(0.4) ? 0.9 : 0,
  });
  d.doorIn(long, g1 + 1.2, 0);
  porchBeside(d, g1, right);
  d.stack(long, 0, m * long.l * (t.coping ? 0.45 : 0.3));
  d.stack(gable, 0, -gable.l * 0.2);
  d.dormer(long, "front", 3, 0.5);
  d.dormer(long, "back", 2, 0.5);
  d.dormer(gable, "out", 1, 0.45);
  // A larger home has its rear wing here.
  if (d.flip() && d.weight < 3) {
    d.lean("outshut", [right * 0.5, -wide], "back", [1.9, 4], one);
  }
  if (d.weight >= 3) behindCrossed(d, { wide, right, g0, g1, h });
  if (d.weight === 4) greatCrossed(d, { wide, right, g0, h });
}

/** The porch in the corner beside the gable, which ends at `u`. */
function porchBeside(d: Draft, u: number, right: number): void {
  if (!d.flip(0.55)) {
    d.entry(u + 1.4, 0, d.one, 2.3);
    return;
  }
  const end = Math.min(right - 0.2, u + d.range(3.2, 5));
  d.verandaOver([u + 0.1, end], [0, 1.6], {
    y: Math.min(2.35, d.one - 0.3),
    lean: 0.6,
    hasRail: d.t.porch === "veranda" || d.flip(),
  });
}

interface Crossing {
  readonly wide: number;
  readonly right: number;
  readonly g0: number;
  readonly h: number;
}

function behindCrossed(
  d: Draft,
  { wide, right, g0, g1, h }: Crossing & { readonly g1: number },
): void {
  const { t, one, main } = d;
  d.across(
    "rear",
    [g1 + 0.6, g1 + 4.8],
    [-wide * 0.5, -wide - d.range(2.6, 3.8)],
    one,
    { hipFront: 0 },
  );
  d.along(
    "part 1",
    [right - 0.1, right + d.range(3, 4.2)],
    [-0.5, -wide + 0.6],
    Math.max(one - 0.2, h - t.floor * 0.8),
    { hipIn: 0 },
  );
  const radius = d.range(1.35, 1.6);
  const over = d.range(0.8, 1.6);
  const more = d.weight === 4 ? t.floor * 0.5 : 0;
  d.spire([g0 - 0.2, 0.1], radius, Math.max(main, h) + over + more);
}

function greatCrossed(d: Draft, { wide, right, g0, h }: Crossing): void {
  const second = d.across(
    "second",
    [right - 3.4, right + 0.6],
    [d.range(0.6, 1.8), -wide - 0.6],
    h + 0.3,
  );
  d.dormer(second, "out", 1, 0.5);
  d.across(
    "rear two",
    [g0 - 1, g0 + 3.6],
    [-wide, -wide - d.range(3.4, 5)],
    d.main - 0.3,
    { hipFront: 0 },
  );
  d.glass = { u: -4.6, z: -wide * 0.5, fall: "in" };
}

/** Two gables side by side, a big sister and a small one, with the door in the fold between them. */
export function twins(d: Draft): void {
  const { t, one, main } = d;
  const k = d.weight - 2;
  const a1 = d.range(2.9, 3.4) + 0.15 * k;
  const b1 = d.range(2, 2.5) + 0.1 * k;
  const gap = d.range(1.7, 2.4);
  const step = d.range(-1.6, 1.4);
  const big = d.across(
    "gable",
    [-a1, a1],
    [0, -d.range(6.8, 8.2)],
    main + 0.1,
    {
      sweepIn: d.sweeps && d.flip() ? d.range(0.9, 1.4) : 0,
    },
  );
  const end = a1 + gap + 2 * b1;
  const small = d.across(
    "second",
    [a1 + gap, end],
    [step, -d.range(5.6, 7)],
    d.climbs ? main - t.floor * d.range(0.3, 0.9) : one,
  );
  const fold = d.along(
    "wing",
    [a1 - 0.4, a1 + gap + b1],
    [-1.5, -5.7],
    Math.min(big.h, small.h) - 0.05,
    { hipIn: 0, hipOut: 0, pitch: 0.9 },
  );
  d.doorIn(fold, a1 + gap / 2, -1.5);
  d.porchOver([a1 + 0.05, a1 + gap - 0.05], [-1.5, Math.max(0, step) + 0.35], {
    y: Math.min(2.3, one - 0.35),
    lean: 0.62,
  });
  d.stack(big, 0, -big.l * 0.15);
  d.stack(small, 0, -small.l * 0.28);
  d.dormer(big, "in", 2, 0.5);
  d.dormer(small, "out", 1, 0.5);
  d.dormer(fold, "back", 1, 0.5);
  if (d.weight >= 3) {
    const part = d.along(
      "part 1",
      [end - 0.2, end + d.range(3.4, 4.6)],
      [step - 1.2, step - 5.6],
      one,
      { hipIn: 0 },
    );
    d.dormer(part, "front", 1, 0.5);
    d.spire(
      [-a1 - 0.1, -d.range(3, 5.5)],
      d.range(1.5, 1.8),
      main + t.floor * d.range(0.6, 1),
    );
  }
  if (d.weight < 4) return;
  d.across("rear", [-1, 4], [-5, -11], main - 0.4, { hipFront: 0 });
  d.glass = { u: end + 4.2, z: step - 3.4, fall: "out" };
}
