// Homes that grew in a line.

import type { Draft } from "./draft.ts";
import type { Span } from "./volumes.ts";

/** One long line, each part lower than the last. */
export function strung(d: Draft): void {
  const { t, m, one, main } = d;
  const k = d.weight - 2;
  const l = d.range(6.8, 7.8) + k * 0.6;
  const w = d.range(5.2, 5.8) + k * 0.3;
  const long = d.along("main", [-l * 0.6, l * 0.4], [0, -w], main);
  const first = tail(d, l * 0.4, w);
  const door = -l * 0.05;
  d.doorIn(long, door, 0);
  d.entry(door, 0, one, 2.4);
  d.stack(long, 0, -m * long.l * (t.coping ? 0.42 : 0.3));
  d.stack(first, 0, m * first.l * 0.25);
  d.dormer(long, "front", 3, 0.5);
  d.dormer(long, "back", 2, 0.5);
  d.dormer(first, "front", 1, 0.5);
  d.lean("outshut", [-l * 0.1, -w], "back", [1.9, l * 0.5], one);
  if (d.weight >= 3) {
    const u = -l * 0.6;
    const out = d.range(1, 1.7);
    d.across("cross", [u - 0.6, u + 3.9], [out, -w - 0.6], main + 0.2);
  }
  if (d.weight < 4) return;
  d.spire([l * 0.4 + 0.2, -w + 0.2], d.range(1.6, 1.85), main + t.floor * 0.9);
  d.glass = { u: -l * 0.6 - 0.6, z: -w * 0.5, fall: "in" };
}

/** The parts that follow the main house, in a line that bends a little. Gives back the first. */
function tail(d: Draft, from: number, wide: number): Span {
  const { one, main, t } = d;
  const bow = d.flip(0.7) ? 1 : -1;
  const many = Math.min(3, d.weight);
  const parts: Span[] = [];
  let [u, z, turn, deep, h] = [from, 0, 0, wide, main];
  for (let i = 0; i < many; i++) {
    const l = d.range(3.2, 4.4);
    const isStorey = i === 0 && h > one + 1;
    deep *= d.range(0.82, 0.9);
    const down = isStorey ? t.floor * d.range(0.75, 0.95) : d.range(0.25, 0.45);
    h = Math.max(1.95, h - down);
    turn += bow * d.range(0.03, 0.12) * (i > 0 ? 1 : 0.4);
    const c = u + (l / 2 - 0.12) * Math.cos(turn);
    const zc = z - deep * 0.5 - 0.3 - (l / 2) * Math.sin(turn);
    const isLast = i === many - 1;
    parts.push(
      d.along(
        `part ${i}`,
        [c - l / 2, c + l / 2],
        [zc + deep / 2, zc - deep / 2],
        h,
        { turn, hipIn: 0, skin: isLast ? "rough" : "wall", isBarn: isLast },
      ),
    );
    u += l * Math.cos(turn) - 0.12;
    z -= l * Math.sin(turn);
  }
  return parts[0] as Span;
}

/** A tall old middle with a lower part let into either end. */
export function backbone(d: Draft): void {
  const { t, m, one, main } = d;
  const k = d.weight - 2;
  const l = d.range(4.2, 5.2) + k * 0.7;
  const w = d.range(5.4, 6);
  const h = d.weight >= 3 ? main : one + (d.low ? 0.35 : 1.1);
  const middle = d.along("main", [-l / 2, l / 2], [0, -w], h, { pitch: 1.05 });
  const right = d.range(3.6, 4.8) + k * 0.5;
  const left = d.range(2.8, 4.2);
  const end = l / 2 + right;
  const beside = d.along("part 0", [l / 2 - 0.1, end], [-0.4, -w + 0.7], one, {
    hipIn: 0,
  });
  const isBarn = d.flip(0.6);
  d.along(
    "part 1",
    [-l / 2 - left, -l / 2 + 0.1],
    [-0.8, -w + 0.4],
    one - 0.3,
    { hipOut: 0, skin: isBarn ? "rough" : "wall", isBarn },
  );
  const door = -l * 0.1;
  d.doorIn(middle, door, 0);
  d.entry(door, 0, one, 2.3);
  d.stack(middle, 0, m * middle.l * (t.coping ? 0.42 : 0.28));
  d.stack(beside, 0, m * beside.l * (t.coping ? 0.4 : 0.2));
  d.dormer(middle, "front", 2, 0.5);
  d.dormer(beside, "front", 2, 0.5);
  d.dormer(middle, "back", 1, 0.5);
  d.lean("outshut", [0.3, -w], "back", [1.8, l * 0.8], one);
  if (d.weight >= 3) {
    const out = d.range(0.6, 1.8);
    d.across("cross", [end - 0.2, end + 3.9], [out, -w - 0.4], main - 0.4);
    d.spire(
      [-l / 2 - 0.1, 0],
      d.range(1.4, 1.7),
      main + t.floor * d.range(0.5, 0.9),
    );
  }
  if (d.weight === 4) {
    d.glass = { u: l / 2 + right * 0.5 - 0.1, z: -0.4, fall: "front" };
  }
}
