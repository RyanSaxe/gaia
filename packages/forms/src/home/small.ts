// The two smallest homes: a hut, and a cottage of one hearth and one door.

import type { Draft } from "./draft.ts";
import type { Growth } from "./growths.ts";

/** A potting shed, a store, a hut with a porch, a round one or a tall loft. */
export function hut(d: Draft, growth: Growth): void {
  const { t } = d;
  const small = {
    ov: Math.min(0.32, t.ov),
    oz: Math.min(0.3, t.oz),
    thick: t.thick * 0.7,
  };
  const h = d.range(1.95, 2.15);
  HUTS[growth](d, h, small);
  const [main] = d.volumes;
  if (d.flip(0.4) && main !== undefined && !main.round) {
    d.stack(main, main.w * 0.24, -main.l * 0.25, true);
  }
}

type Hut = (
  d: Draft,
  h: number,
  small: { readonly ov: number; readonly oz: number; readonly thick: number },
) => void;

const potting: Hut = (d, h, small) => {
  const w = d.range(2.4, 2.9);
  const l = d.range(2.6, 3.1);
  const main = d.across("main", [-w / 2, w / 2], [l / 2, -l / 2], h, {
    ...small,
    hipBack: 0,
    hipFront: Math.min(d.t.hip, 0.42),
  });
  const deep = d.range(1.1, 1.5);
  d.lean("store", [w / 2 - 0.05, -0.15], "out", [deep, l * 0.8], h + 0.05, {
    ...small,
    skin: "posts",
  });
  d.doorIn(main, -w * 0.12, l / 2);
};

const store: Hut = (d, h, small) => {
  const l = d.range(3.4, 4.2);
  const main = d.along("main", [-l / 2, l / 2], [1.15, -1.15], h, small);
  d.along("bay", [l / 2 - 0.1, l / 2 + 1.5], [1.05, -1.05], h - 0.2, {
    ...small,
    skin: "posts",
    hipIn: 0,
  });
  d.doorIn(main, -l * 0.16, 1.15);
};

const porched: Hut = (d, h, small) => {
  const w = d.range(2.5, 2.9);
  const l = d.range(2.3, 2.7);
  const z = l / 2 - 0.7;
  const main = d.across("main", [-w / 2, w / 2], [z, -l / 2 - 0.7], h, {
    ...small,
    hipFront: 0,
  });
  d.doorIn(main, 0, z);
  d.porchOver([-w / 2 + 0.05, w / 2 - 0.05], [z, l / 2 + 0.55], {
    y: h - 0.05,
    gable: d.t.pitch * (w / 2) * 0.86,
    isSmall: true,
  });
};

const tall: Hut = (d, h, small) => {
  const { t } = d;
  if (!d.buildsSquare && d.flip(0.55)) {
    const radius = d.range(1.35, 1.6);
    const main = d.tower("main", [0, 0], radius, h + 0.1, { spread: 1.32 });
    d.doorIn(main, 0, radius);
    return;
  }
  const w = d.range(2.2, 2.5);
  const main = d.across("main", [-w / 2, w / 2], [w / 2, -w / 2], h + 1.75, {
    ...small,
    pitch: Math.max(1, 1.05 / t.pitch),
    hipFront: 0,
  });
  d.doorIn(main, 0, w / 2);
  d.hasLoft = true;
};

const HUTS: Readonly<Record<Growth, Hut>> = {
  gathered: potting,
  strung: store,
  elbow: porched,
  climbed: tall,
};

type Cottage = (d: Draft, w: number, l: number) => void;

/** One hearth, one door and a second small part. */
export function cottage(d: Draft, growth: Growth): void {
  const w = d.range(4.1, 4.7);
  const l = d.range(5, 6);
  COTTAGES[growth](d, w, l);
}

const upright: Cottage = (d, w, l) => {
  const { one } = d;
  const h = one + (d.low ? 0.5 : 1.5);
  const main = d.across("main", [-w * 0.42, w * 0.42], [0, -l * 0.86], h, {
    sweepOut: d.flip() ? 0.9 : 0,
  });
  d.doorIn(main, w * 0.14, 0);
  d.entry(w * 0.14, 0, one, 1.9);
  d.lean("outshut", [-w * 0.42, -l * 0.5], "in", [1.6, l * 0.55], one, {
    skin: "rough",
  });
  d.stack(main, 0, -main.l * 0.3);
  d.dormer(main, "out", 1, 0.55);
};

const withGable: Cottage = (d, w, l) => {
  const { one } = d;
  const main = d.along("main", [-l / 2, l / 2], [0, -w], one);
  const out = d.range(0.8, 1.3);
  d.across(
    "cross",
    [-l / 2 + 0.1, -l / 2 + 2.95],
    [out, -w * 0.5 + 0.3],
    one - 0.05,
    { hipBack: 0 },
  );
  // Clear of the eave of the gable beside it.
  const door = l / 2 - 1.05;
  d.doorIn(main, door, 0);
  d.entry(door, 0, one, 1.75);
  d.stack(main, 0, d.m * l * 0.3);
  d.dormer(main, "front", 1, 0.55);
};

const withBarn: Cottage = (d, w, l) => {
  const { one } = d;
  const main = d.along("main", [-l * 0.55, l * 0.45], [0, -w], one + 0.1);
  d.along(
    "part",
    [l * 0.45 - 0.1, l * 0.45 + d.range(2.4, 3.2)],
    [-0.35, -w + 0.5],
    one - 0.45,
    { hipIn: 0, skin: "rough", isBarn: true },
  );
  d.doorIn(main, 0.2, 0);
  d.entry(0.2, 0, one, 1.9);
  d.stack(main, 0, -d.m * l * 0.32);
  d.dormer(main, "front", 2, 0.55);
};

const withArm: Cottage = (d, w, l) => {
  const { one } = d;
  const main = d.along("main", [-l / 2, l / 2], [0, -w], one, {
    backOver: { ov: 0.9 },
  });
  const out = d.range(2, 2.6);
  const arm = d.across(
    "arm",
    [l / 2 - 3, l / 2 + 0.2],
    [out, -w * 0.5 + 0.3],
    one - 0.2,
    { hipBack: 0 },
  );
  d.doorIn(main, -0.6, 0);
  d.verandaOver([-l / 2 + 0.2, l / 2 - 3], [0, 1.35], {
    y: Math.min(2.3, one - 0.3),
    lean: 0.6,
  });
  d.stack(arm, 0, -arm.l * 0.2);
};

const COTTAGES: Readonly<Record<Growth, Cottage>> = {
  gathered: withGable,
  strung: withBarn,
  elbow: withArm,
  climbed: upright,
};
