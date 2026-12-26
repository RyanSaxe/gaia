// Homes that grew upward.

import type { Draft } from "./draft.ts";

/** Tall and narrow, with rooms hung on its sides. */
export function climbed(d: Draft): void {
  const { t, m, one } = d;
  const w = d.range(2.45, 2.75) + 0.12 * (d.weight - 2);
  const l = d.range(6.2, 7);
  const up = heightOf(d);
  const tall = d.across("main", [-w, w], [0, -l], up, {
    hipFront: t.hip === 1 ? 1 : 0,
  });
  const kitchen = d.along(
    "side",
    [w - 0.2, w + d.range(4.8, 5.8)],
    [-1.1, -6],
    d.climbs ? d.two - 0.6 : one,
    { hipIn: 0 },
  );
  d.doorIn(kitchen, w + 1.35, -1.1);
  d.entry(w + 1.35, -1.1, one, 2.2);
  d.stack(tall, w * 0.3, -l * 0.25);
  d.stack(kitchen, 0, m * kitchen.l * 0.3);
  d.dormer(kitchen, "front", 2, 0.5);
  d.dormer(tall, "out", 1, 0.5);
  d.dormer(tall, "in", 1, 0.45);
  d.lean("outshut", [-w, -l * 0.55], "in", [1.7, l * 0.7], one, {
    skin: d.weight > 2 ? "wall" : "rough",
  });
  if (d.weight >= 3) {
    if (d.buildsSquare) {
      d.square("tower", [-w - 0.2, -0.9], 2.4, up + 1.3);
    } else {
      const radius = d.range(1.05, 1.25);
      d.tower("turret", [-w, 0.05], radius, up + 0.5, { from: one - 0.1 });
    }
    const back = [-l + 0.4, -l - 3] as const;
    d.across("back", [-w * 0.8, w * 1.25], back, up - t.floor * 0.9, {
      hipFront: 0,
    });
  }
  if (d.weight < 4) return;
  d.spire([w + 5.4, -5.2], d.range(1.75, 2), d.two + t.floor * 0.55);
  d.along("barn", [w + 5.6, w + 10.4], [-1.8, -6.2], one - 0.1, {
    hipIn: 0,
    skin: "rough",
    isBarn: true,
  });
  d.glass = { u: -w - 1.7, z: -l * 0.55, fall: "in" };
}

function heightOf(d: Draft): number {
  if (d.low) return d.one + 1.5;
  if (d.weight === 4) return d.two + d.t.floor;
  return d.two + (d.weight === 3 ? 0.7 : 0.2);
}

/** A square old tower house with everything later leaning on it. */
export function keepHouse(d: Draft): void {
  const { t, m, one, weight } = d;
  const w = d.range(2.4, 2.8);
  const storeys = [1.05, 1.05, 1.05, 1.6, 2.1][weight] as number;
  const up = d.low ? one + 1.7 : one + t.floor * storeys;
  const back = -2 * w - d.range(0, 0.8);
  const old = d.across(
    "main",
    [-w, w],
    [0, back],
    up,
    t.pitch > 0.9 && d.flip()
      ? { hipFront: 0, hipBack: 0 }
      : {
          hipFront: 1,
          hipBack: 1,
          run: w * 0.8,
          pitch: Math.max(1, 1 / t.pitch),
        },
  );
  const side = d.across(
    "side",
    [w - 0.3, w + d.range(3.6, 4.4)],
    [d.range(0.6, 1.8), -d.range(5, 6.4)],
    d.climbs ? d.two - 0.4 : one,
  );
  d.doorIn(old, -w * 0.32, 0);
  d.entry(-w * 0.32, 0, one, 2);
  const deep = d.range(1.6, 2.2);
  d.lean("outshut", [-w, -w * 1.1], "in", [deep, w * 1.7], one);
  d.lean("scullery", [w * 0.1, -old.l], "back", [1.8, w * 1.7], one, {
    skin: weight > 2 ? "wall" : "rough",
  });
  d.stack(old, m * w * 0.45, -old.l * 0.2);
  d.stack(side, 0, -side.l * 0.25);
  d.dormer(side, "out", 1, 0.5);
  if (weight >= 3) {
    d.spire([w + 4.2, -5], d.range(1.4, 1.7), d.two + t.floor * 0.4);
    d.along("low", [-w - 5.4, -w - 1.4], [-0.9, -5.4], one, { hipIn: 0 });
  }
  if (weight < 4) return;
  d.across("back", [-w * 0.4, w + 3], [-old.l + 0.5, -old.l - 4.4], d.two, {
    hipFront: 0,
  });
  d.glass = { u: -w - 3.4, z: -0.9, fall: "front" };
}
