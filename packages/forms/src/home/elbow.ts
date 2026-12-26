// Homes that grew round a yard.

import type { Draft } from "./draft.ts";
import { belvedere } from "./gathered.ts";

/** The widest a tower in the corner of a yard may be. */
const WIDEST = 1.7;

/** A long house with an arm forward, and in a larger one a second arm. */
export function elbow(d: Draft): void {
  const { t, m, one, main } = d;
  const k = d.weight - 2;
  const l = d.range(4.6, 5.2) + k * 0.7;
  const w = d.range(5.2, 5.8);
  const f = d.range(3, 3.8) + k * 0.6;
  const long = d.along("main", [-l, l], [0, -w], main);
  const wide = w * d.range(0.8, 0.9);
  const from = -l - 0.3;
  const back = -w * 0.5 + 0.3;
  const h = d.climbs && d.flip(0.6) ? main - 0.4 : one;
  const arm = d.across("arm", [from, from + wide], [f, back], h, {
    hipBack: 0,
    sweepIn: d.sweeps && d.flip() ? 0.9 : 0,
  });
  const u0 = from + wide;
  const u1 = secondArm(d, l + 0.4, wide * 0.86, [f * 0.72, back]) ?? l;
  d.doorIn(long, doorBeside(d, wide, u0, u1), 0);
  d.verandaOver([u0 + 0.05, u1 - 0.1], [0, 1.6], {
    y: 2.35,
    lean: Math.min(0.8, one - 2.3),
  });
  d.stack(long, 0, m * long.l * (t.coping ? 0.44 : 0.3));
  d.stack(arm, 0, arm.l * 0.12);
  d.dormer(long, "front", 3, 0.45);
  d.dormer(arm, "out", 1, 0.5);
  d.dormer(long, "back", 2, 0.5);
  d.lean("outshut", [l * 0.35, -w], "back", [1.9, l * 0.8], one);
  belvedere(d, [-l + 1.6, -w * 0.6]);
  if (d.weight >= 3) {
    const radius = d.range(1.45, WIDEST);
    const top = Math.max(main + 1.1, one + t.floor);
    d.spire([from + wide * 0.95, 0.1], radius, top);
  }
  if (d.weight < 4) return;
  d.across("rear", [l * 0.1, l * 0.1 + 4.4], [-w + 1, -w - 4.4], main - 0.3, {
    hipFront: 0,
  });
  const over = main + t.floor * (d.low ? 1.75 : 1.15);
  const lookout = Math.max(over, long.top + 0.7);
  d.square("belvedere", [l * 0.62, -w * 0.55], 3, lookout);
  d.glass = { u: from, z: f * 0.35, fall: "in" };
}

/** The arm at the far end of a larger home. Gives back where it begins. */
function secondArm(
  d: Draft,
  end: number,
  wide: number,
  out: readonly [number, number],
): number | undefined {
  const hasOne = d.weight === 4 || (d.weight === 3 && d.flip(0.4));
  if (!hasOne) return undefined;
  const u = end - wide;
  d.across("arm two", [u, end], out, d.one - 0.1, { hipBack: 0 });
  return u;
}

/** Where the door is between the arms. A large home has a tower in the corner, and the door stands clear of it. */
function doorBeside(d: Draft, wide: number, u0: number, u1: number): number {
  if (d.weight < 3) return u0 + (u1 - u0) * 0.4;
  const clear = u0 - wide * 0.05 + d.girth(WIDEST);
  return Math.max(clear + 0.65, (clear + u1) / 2);
}

/** Three sides of a court, open to the garden, its two arms never quite alike. */
export function court(d: Draft): void {
  const { t, m, one, main } = d;
  const s = d.range(2.2, 2.9) + (d.weight - 2) * 0.5;
  const left = d.range(3.7, 4.3);
  const right = d.range(3.2, 3.8);
  const w = d.range(4.8, 5.4);
  const back = -w * 0.5 + 0.3;
  const hip = t.hip === 1 ? 1 : 0;
  const long = d.along(
    "main",
    [-s - left + 0.6, s + right - 0.6],
    [0, -w],
    main - (d.weight >= 3 ? 0.2 : 0),
    { hipIn: hip, hipOut: hip },
  );
  const arm = d.across(
    "arm",
    [-s - left, -s],
    [d.range(3, 4.6), back],
    d.climbs ? main : one + 0.1,
    { hipBack: 0 },
  );
  d.across("arm two", [s, s + right], [d.range(1.4, 3), back], one - 0.15, {
    hipBack: 0,
  });
  d.doorIn(long, d.range(-0.4, 0.4), 0);
  d.verandaOver([-s + 0.05, s - 0.05], [0, 1.5], {
    y: Math.min(2.35, one - 0.3),
    lean: 0.6,
  });
  d.stack(arm, 0, arm.l * 0.1);
  d.stack(long, 0, m * long.l * 0.2);
  d.dormer(long, "front", 2, 0.45);
  d.dormer(arm, "in", 1, 0.5);
  d.dormer(long, "back", 2, 0.5);
  if (d.weight >= 3) {
    d.spire(
      [s + right - 0.2, -w * 0.7],
      d.range(1.5, 1.8),
      main + t.floor * d.range(0.5, 0.9),
    );
  }
  if (d.weight < 4) return;
  d.across("rear", [-s - 1, -s + 3.6], [-w + 1, -w - 4.6], main - 0.2, {
    hipFront: 0,
  });
  d.glass = { u: -s - left, z: 1, fall: "in" };
}
