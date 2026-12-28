import {
  type Age,
  MARK,
  PER_MARK,
  type Paint,
  Parts,
  type Placed,
  R,
  type Weight,
  crowns,
  cypressRow,
  garden,
  landmark,
  rankOf,
  tree,
} from "@gaia/forms";
import { type Vec3, streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import { SLOW } from "./plants.ts";

type Quat = readonly [number, number, number, number];

interface Segment {
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  readonly bx: number;
  readonly by: number;
  readonly bz: number;
  readonly r: number;
}

interface PendingTwig {
  readonly root: Vec3;
  readonly segs: readonly Segment[];
}

interface LeafSample {
  readonly p: Vec3;
  readonly r: number;
}

interface AttachmentReport {
  readonly count: number;
  readonly floatingTwigs: number;
  readonly maxGap: number;
  readonly p99Gap: number;
}

function toQuat(turn: Placed["turn"]): Quat {
  if (typeof turn === "number") {
    return [0, Math.sin(turn * 0.5), 0, Math.cos(turn * 0.5)];
  }
  const len = Math.hypot(turn[0], turn[1], turn[2], turn[3]) || 1;
  return [turn[0] / len, turn[1] / len, turn[2] / len, turn[3] / len];
}

function spin(v: Vec3, [qx, qy, qz, qw]: Quat): Vec3 {
  const cx = qy * v[2] - qz * v[1] + qw * v[0];
  const cy = qz * v[0] - qx * v[2] + qw * v[1];
  const cz = qx * v[1] - qy * v[0] + qw * v[2];
  return [
    v[0] + 2 * (qy * cz - qz * cy),
    v[1] + 2 * (qz * cx - qx * cz),
    v[2] + 2 * (qx * cy - qy * cx),
  ];
}

function distToSeg(px: number, py: number, pz: number, s: Segment): number {
  const abx = s.bx - s.ax;
  const aby = s.by - s.ay;
  const abz = s.bz - s.az;
  const apx = px - s.ax;
  const apy = py - s.ay;
  const apz = pz - s.az;
  const denom = abx * abx + aby * aby + abz * abz;
  const raw = denom > 1e-12 ? (apx * abx + apy * aby + apz * abz) / denom : 0;
  const t = Math.min(1, Math.max(0, raw));
  return Math.max(
    0,
    Math.hypot(apx - abx * t, apy - aby * t, apz - abz * t) - s.r,
  );
}

class WoodGrid {
  readonly #segs: Segment[] = [];
  readonly #cell = 0.6;
  readonly #map = new Map<string, number[]>();

  add(s: Segment): void {
    const idx = this.#segs.length;
    this.#segs.push(s);
    const pad = s.r + 0.05;
    const x0 = Math.floor((Math.min(s.ax, s.bx) - pad) / this.#cell);
    const x1 = Math.floor((Math.max(s.ax, s.bx) + pad) / this.#cell);
    const y0 = Math.floor((Math.min(s.ay, s.by) - pad) / this.#cell);
    const y1 = Math.floor((Math.max(s.ay, s.by) + pad) / this.#cell);
    const z0 = Math.floor((Math.min(s.az, s.bz) - pad) / this.#cell);
    const z1 = Math.floor((Math.max(s.az, s.bz) + pad) / this.#cell);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          const key = `${x},${y},${z}`;
          const list = this.#map.get(key);
          if (list === undefined) this.#map.set(key, [idx]);
          else list.push(idx);
        }
      }
    }
  }

  #scanCell(
    px: number,
    py: number,
    pz: number,
    key: string,
    best: number,
  ): number {
    const list = this.#map.get(key);
    if (list === undefined) return best;
    let out = best;
    for (const idx of list) {
      const seg = this.#segs[idx];
      if (seg === undefined) continue;
      const d = distToSeg(px, py, pz, seg);
      if (d < out) out = d;
    }
    return out;
  }

  #scanRing(
    p: Vec3,
    c: Vec3,
    ring: number,
    best: number,
  ): { readonly best: number; readonly hit: boolean } {
    let out = best;
    let hit = false;
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        for (let dz = -ring; dz <= ring; dz++) {
          const skip =
            ring > 0 &&
            Math.abs(dx) < ring &&
            Math.abs(dy) < ring &&
            Math.abs(dz) < ring;
          if (skip) continue;
          const key = `${c[0] + dx},${c[1] + dy},${c[2] + dz}`;
          if (this.#map.has(key)) hit = true;
          out = this.#scanCell(p[0], p[1], p[2], key, out);
        }
      }
    }
    return { best: out, hit };
  }

  dist(p: Vec3): number {
    if (this.#segs.length === 0) return Infinity;
    const c: Vec3 = [
      Math.floor(p[0] / this.#cell),
      Math.floor(p[1] / this.#cell),
      Math.floor(p[2] / this.#cell),
    ];
    let best = Infinity;
    for (let ring = 0; ring <= 3; ring++) {
      const res = this.#scanRing(p, c, ring, best);
      best = res.best;
      if (res.hit && best <= ring * this.#cell) return best;
    }
    for (const s of this.#segs) {
      const d = distToSeg(p[0], p[1], p[2], s);
      if (d < best) best = d;
    }
    return best;
  }
}

function ringRadius(
  positions: ArrayLike<number>,
  ring: number,
  sides: number,
  center: Vec3,
): number {
  const base = ring * sides * 3;
  return Math.hypot(
    (positions[base] ?? 0) - center[0],
    (positions[base + 1] ?? 0) - center[1],
    (positions[base + 2] ?? 0) - center[2],
  );
}

function addSweeps(grid: WoodGrid, paint: Paint): void {
  for (const { line, sides, positions } of paint.wood.sweeps) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i];
      const b = line[i + 1];
      if (a === undefined || b === undefined) continue;
      const r0 = ringRadius(positions, i, sides, a);
      const r1 = ringRadius(positions, i + 1, sides, b);
      grid.add({
        ax: a[0],
        ay: a[1],
        az: a[2],
        bx: b[0],
        by: b[1],
        bz: b[2],
        r: Math.max(r0, r1),
      });
    }
  }
}

const num = (arr: ArrayLike<number>, i: number): number => arr[i] ?? 0;

function addTriangles(grid: WoodGrid, pos: readonly number[]): void {
  // Every quad in a skinned branch emits two triangles sharing their diagonal, so
  // one edge per triangle covers every ring and longitudinal rib at 3x lower cost.
  for (let i = 0; i < pos.length; i += 9) {
    const [ax, ay, az] = [num(pos, i), num(pos, i + 1), num(pos, i + 2)];
    const [bx, by, bz] = [num(pos, i + 3), num(pos, i + 4), num(pos, i + 5)];
    grid.add({ ax, ay, az, bx, by, bz, r: 0.015 });
  }
}

function markSegment(
  nums: readonly number[],
  i: number,
  use: Placed,
  q: Quat,
): Segment {
  const ms = use.mark ?? use.size;
  const rp = spin(
    [
      (nums[i] ?? 0) * use.size,
      (nums[i + 1] ?? 0) * use.size,
      (nums[i + 2] ?? 0) * use.size,
    ],
    q,
  );
  const rd = spin([nums[i + 8] ?? 0, nums[i + 9] ?? 0, nums[i + 10] ?? 0], q);
  const w = (nums[i + 3] ?? 0) * ms;
  const h = (nums[i + 7] ?? 0) * ms;
  const cx = use.p[0] + rp[0];
  const cy = use.p[1] + rp[1];
  const cz = use.p[2] + rp[2];
  return {
    ax: cx - rd[0] * w,
    ay: cy - rd[1] * w,
    az: cz - rd[2] * w,
    bx: cx + rd[0] * w,
    by: cy + rd[1] * w,
    bz: cz + rd[2] * w,
    r: h,
  };
}

function isFrondRib(nums: readonly number[], i: number): boolean {
  return (
    nums[i + 12] === MARK.streak &&
    nums[i + 13] === R.deep &&
    (nums[i + 3] ?? 0) > 0.15 &&
    (nums[i + 7] ?? 0) < 0.02
  );
}

function placedTwigSegs(
  use: Placed,
  nums: readonly number[],
  isFrond: boolean,
): Segment[] {
  const q = toQuat(use.turn);
  const full = use.full ?? 1;
  const segs: Segment[] = [];
  for (let i = 0; i < nums.length; i += PER_MARK) {
    if (rankOf(i / PER_MARK) >= full) continue;
    if (isFrond && !isFrondRib(nums, i)) continue;
    segs.push(markSegment(nums, i, use, q));
  }
  return segs;
}

function collectPlacedTwigs(
  paint: Paint,
  parts: Parts,
  out: PendingTwig[],
): void {
  for (const use of paint.placed) {
    const isFrond = use.id.startsWith("fir frond|");
    if (!isFrond && !use.id.startsWith("strand|")) continue;
    const nums = parts.all.get(use.id);
    if (nums === undefined) continue;
    const segs = placedTwigSegs(use, nums, isFrond);
    if (segs.length > 0) out.push({ root: use.p, segs });
  }
}

const isWoodStroke = (nums: readonly number[], i: number): boolean =>
  nums[i + 12] === MARK.streak &&
  (nums[i + 13] === R.bark || nums[i + 13] === R.timber);

function collectThreadTwigs(paint: Paint, out: PendingTwig[]): void {
  const ln = paint.bags.leaves.numbers;
  for (let i = 0; i < ln.length; i += PER_MARK) {
    if (!isWoodStroke(ln, i)) continue;
    const [cx, cy, cz] = [num(ln, i), num(ln, i + 1), num(ln, i + 2)];
    const [w, h] = [num(ln, i + 3), num(ln, i + 7)];
    const [dx, dy, dz] = [num(ln, i + 8), num(ln, i + 9), num(ln, i + 10)];
    const root: Vec3 = [cx - dx * w, cy - dy * w, cz - dz * w];
    out.push({
      root,
      segs: [
        {
          ax: root[0],
          ay: root[1],
          az: root[2],
          bx: cx + dx * w,
          by: cy + dy * w,
          bz: cz + dz * w,
          r: h,
        },
      ],
    });
  }
}

function buildConnectedWood(
  paints: readonly Paint[],
  parts: Parts,
): { readonly grid: WoodGrid; readonly floatingTwigs: number } {
  const grid = new WoodGrid();
  const pending: PendingTwig[] = [];
  for (const paint of paints) {
    addSweeps(grid, paint);
    addTriangles(grid, paint.wood.positions);
    collectPlacedTwigs(paint, parts, pending);
    collectThreadTwigs(paint, pending);
  }
  let rem = pending;
  let changed = true;
  while (changed && rem.length > 0) {
    changed = false;
    const next: PendingTwig[] = [];
    for (const item of rem) {
      const first = item.segs[0];
      const d1 = grid.dist(item.root);
      const d2 =
        first === undefined
          ? Infinity
          : grid.dist([first.bx, first.by, first.bz]);
      if (Math.min(d1, d2) <= 0.14) {
        for (const s of item.segs) grid.add(s);
        changed = true;
      } else {
        next.push(item);
      }
    }
    rem = next;
  }
  return { grid, floatingTwigs: rem.length };
}

const FOLIAGE_PREFIXES = [
  "spray ",
  "body",
  "twig ",
  "fir twig|",
  "fir frond|",
  "fir shade|",
  "withe|",
  "curtain|",
  "fixture/cypress-spray|",
  "landmark spray|",
  "spray|",
] as const;

const isFoliagePart = (id: string): boolean =>
  FOLIAGE_PREFIXES.some((prefix) => id.startsWith(prefix));

function skipBagMark(
  bagName: "canopy" | "far" | "bloom" | "leaves",
  nums: readonly number[],
  i: number,
  minY: number,
): boolean {
  if (bagName === "leaves" && isWoodStroke(nums, i)) return true;
  if (
    (bagName === "leaves" || bagName === "bloom") &&
    num(nums, i + 1) < minY
  ) {
    return true;
  }
  return false;
}

function collectBagLeaves(paint: Paint, minY: number, out: LeafSample[]): void {
  for (const bagName of ["canopy", "far", "bloom", "leaves"] as const) {
    const nums = paint.bags[bagName].numbers;
    for (let i = 0; i < nums.length; i += PER_MARK) {
      if (skipBagMark(bagName, nums, i, minY)) continue;
      out.push({
        p: [num(nums, i), num(nums, i + 1), num(nums, i + 2)],
        r: Math.max(Math.abs(num(nums, i + 3)), Math.abs(num(nums, i + 7))),
      });
    }
  }
}

function addPlacedPartLeaves(
  use: Placed,
  nums: readonly number[],
  out: LeafSample[],
): void {
  const q = toQuat(use.turn);
  const full = use.full ?? 1;
  const ms = use.mark ?? use.size;
  const sag = use.sag ?? 0;
  for (let i = 0; i < nums.length; i += PER_MARK) {
    if (rankOf(i / PER_MARK) >= full) continue;
    const rp = spin(
      [
        num(nums, i) * use.size,
        num(nums, i + 1) * use.size,
        num(nums, i + 2) * use.size,
      ],
      q,
    );
    out.push({
      p: [
        use.p[0] + rp[0],
        use.p[1] + rp[1] - sag * (rp[0] * rp[0] + rp[2] * rp[2]),
        use.p[2] + rp[2],
      ],
      r: Math.max(Math.abs(num(nums, i + 3)), Math.abs(num(nums, i + 7))) * ms,
    });
  }
}

function collectPlacedLeaves(
  paint: Paint,
  parts: Parts,
  out: LeafSample[],
): void {
  for (const use of paint.placed) {
    if (!isFoliagePart(use.id)) continue;
    const nums = parts.all.get(use.id);
    if (nums !== undefined) addPlacedPartLeaves(use, nums, out);
  }
}

function auditFoliage(
  paints: readonly Paint[],
  parts: Parts,
  minY = 0.6,
): AttachmentReport {
  const { grid, floatingTwigs } = buildConnectedWood(paints, parts);
  const leaves: LeafSample[] = [];
  for (const paint of paints) {
    collectBagLeaves(paint, minY, leaves);
    collectPlacedLeaves(paint, parts, leaves);
  }
  const gaps: number[] = [];
  let maxGap = 0;
  for (const leaf of leaves) {
    const gap = Math.max(0, grid.dist(leaf.p) - leaf.r);
    gaps.push(gap);
    if (gap > maxGap) maxGap = gap;
  }
  gaps.sort((a, b) => a - b);
  const p99Gap =
    gaps.length === 0
      ? 0
      : (gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * 0.99))] ?? 0);
  return { count: gaps.length, floatingTwigs, maxGap, p99Gap };
}

const SPECIES = [
  "oak",
  "lime",
  "beech",
  "maple",
  "blossom",
  "birch",
  "fir",
  "cedar",
  "pine",
  "poplar",
  "willow",
  "thorn",
  "elder",
] as const;

const FLAT_GROUND = {
  height: (): number => 0,
  normal: (): Vec3 => [0, 1, 0],
  tone: (): number => -0.1,
  onPath: (): number => 0,
};

const isLandmarkTreePaint = (paint: Paint): boolean =>
  paint.wood.positions.length > 0 &&
  (paint.bags.canopy.count > 0 ||
    paint.placed.some((u) => u.id.startsWith("landmark spray")));

describe("tree foliage-to-branch attachment", () => {
  it.each(SPECIES)(
    "keeps every leaf mark and twig attached to connected wood across ages 0..4: %s",
    (species) => {
      for (const weight of [0, 2] as const satisfies readonly Weight[]) {
        for (const age of [0, 1, 2, 3, 4] as const satisfies readonly Age[]) {
          const parts = new Parts();
          const form = tree(
            {
              species,
              stance: "spreading",
              foot: "clear",
              weight,
              age,
              rand: streamOf(`attach-${species}-${weight}-${age}`),
            },
            parts,
          );
          const report = auditFoliage(form.paints, parts, 0.8);
          expect(report.floatingTwigs).toBe(0);
          expect(report.maxGap).toBeLessThanOrEqual(0.36);
          expect(report.p99Gap).toBeLessThanOrEqual(0.24);
        }
      }
    },
    SLOW,
  );

  it(
    "keeps all crownTree and crowns.birches foliage attached to wood geometry",
    () => {
      for (const kind of ["oak", "lime", "poplar"] as const) {
        const parts = new Parts();
        const paint = crowns.crownTree(
          11,
          FLAT_GROUND,
          { x: 0, z: 0, kind, scale: 1, leaves: 3500 },
          parts,
        );
        const report = auditFoliage([paint], parts, 0.5);
        expect(report.count).toBeGreaterThan(500);
        expect(report.floatingTwigs).toBe(0);
        expect(report.maxGap).toBeLessThanOrEqual(0.36);
        expect(report.p99Gap).toBeLessThanOrEqual(0.25);
      }
      for (const isFar of [false, true] as const) {
        const parts = new Parts();
        const paint = crowns.birches(
          11,
          FLAT_GROUND,
          { x: 0, z: 0, h: 10, stems: 3, leaves: 2500, isFar },
          parts,
        );
        const report = auditFoliage([paint], parts, 0.5);
        expect(report.count).toBeGreaterThan(500);
        expect(report.floatingTwigs).toBe(0);
        expect(report.maxGap).toBeLessThanOrEqual(0.36);
        expect(report.p99Gap).toBeLessThanOrEqual(0.25);
      }
    },
    SLOW,
  );

  it(
    "keeps garden apple tree leaves, blossoms and fruit attached across ages 0..4",
    () => {
      for (const age of [0, 1, 2, 3, 4] as const satisfies readonly Age[]) {
        const parts = new Parts();
        const form = garden(
          { thing: "apple", age, rand: streamOf(`attach-apple-${age}`) },
          parts,
        );
        const report = auditFoliage(form.paints, parts, 1.0);
        expect(report.count).toBeGreaterThan(200);
        expect(report.floatingTwigs).toBe(0);
        expect(report.maxGap).toBeLessThanOrEqual(0.28);
        expect(report.p99Gap).toBeLessThanOrEqual(0.2);
      }
    },
    SLOW,
  );

  it(
    "keeps cypress row needle sprays attached to trunk and branchlets across ages 0..4",
    () => {
      for (const age of [0, 1, 2, 3, 4] as const satisfies readonly Age[]) {
        const parts = new Parts();
        const form = cypressRow(
          { weight: 2, age, rand: streamOf(`attach-cypress-${age}`) },
          parts,
        );
        const report = auditFoliage(form.paints, parts, 0.4);
        expect(report.count).toBeGreaterThan(500);
        expect(report.floatingTwigs).toBe(0);
        expect(report.maxGap).toBeLessThanOrEqual(0.12);
      }
    },
    SLOW,
  );

  it(
    "keeps landmark tree sprays attached to branches without pruning away twigs",
    () => {
      for (const age of [0, 2, 4] as const satisfies readonly Age[]) {
        const parts = new Parts();
        const form = landmark(
          {
            form: "tree",
            stone: "honey",
            roof: "slate",
            build: "stout",
            weight: 1,
            age,
            rand: streamOf(`attach-landmark-tree-${age}`),
          },
          parts,
        );
        const treePaints = form.paints.slice(2).filter(isLandmarkTreePaint);
        expect(treePaints.length).toBeGreaterThan(0);
        const report = auditFoliage(treePaints, parts, 0.8);
        expect(report.count).toBeGreaterThan(5000);
        expect(report.floatingTwigs).toBe(0);
        expect(report.maxGap).toBeLessThanOrEqual(0.38);
        expect(report.p99Gap).toBeLessThanOrEqual(0.26);
      }
    },
    SLOW,
  );
});
