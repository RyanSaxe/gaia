// Ivy in patches that lie as close as they can without crowding, so no wall shows a
// gap or a clot.

import {
  type Vec3,
  add,
  along,
  clamp,
  drawsFrom,
  fbm,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { wobble } from "../beds/chance.ts";
import { cubeOf } from "../cubes.ts";
import { driftAt } from "../home/cover.ts";
import type { Mesh } from "../mesh.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { held } from "../paint/masses.ts";
import { TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { scatter } from "../scatter.ts";
import { Vector3 } from "../three.ts";
import { ASIDE, type PaintsThing, bell, facing, squared } from "./cover.ts";
import type { Site } from "./site.ts";

/** Half a leaf's length in the parts, in meters. */
const LEAF = 0.085;
/** How many leaves a patch has, and how far apart patches lie. Each reaches as far as the middles of its neighbors, so together they cover evenly. */
const LEAVES = 32;
const WIDE = 0.24;
/** The first variants are all ivy. In the 32 after them a quarter of the leaves have turned olive. */
const PLAIN = 64;

const LAYERS = [
  { size: 1.5, tone: -0.12, ao: 0.75, marks: [MARK.ragged] },
  {
    size: 1.1,
    tone: 0,
    ao: 0.95,
    marks: [MARK.ragged, MARK.dab, MARK.leaves, MARK.ragged],
  },
  {
    size: 0.78,
    tone: 0.09,
    ao: 1,
    marks: [MARK.leaves, MARK.ragged, MARK.dab, MARK.birch],
  },
] as const;

type Kind = "edge" | "shade" | "lit";

/** Whether a leaf lies deep, in the body or in the light, by its own chance. */
function layerOf(k: number, kind: Kind): 0 | 1 | 2 {
  if (kind === "edge") return k < 0.76 ? 1 : 2;
  if (k < 0.3) return 0;
  return k < 0.76 || kind === "shade" ? 1 : 2;
}

/** A patch on a wall that faces along z. It is a window on one endless wall of ivy, so its tufts and hollows are those of the whole. */
const patch =
  (kind: Kind): PaintsThing =>
  ({ bags: { leaves } }, draw, variant) => {
    const [left, foot] = [draw() * 700, draw() * 700];
    for (let i = 0; i < LEAVES; i++) {
      const x = bell(draw) * WIDE;
      const y = bell(draw) * WIDE;
      const [u, v] = [left + x, foot + y];
      const size = LEAF * (i % 3 === 2 ? 1.28 : 1);
      const step = 0.72 * size ** 0.45;
      const off = (noise(u * 3 + 9, v * 3) - 0.5) * 1.4;
      const cellAt = (at: number): number =>
        (Math.floor(at / step + off + wobble(draw, 0.5)) + 0.5) * step;
      const cu = cellAt(u);
      const cv = cellAt(v);
      const fine =
        fbm(cu * 2.7, cv * 3.1, 2) + (noise(cu * 31.7, cv * 27.3) - 0.5) * 0.12;
      const hollow = smooth(0.47, 0.4, fine);
      const tuft = smooth(0.53, 0.62, fine);
      const layer = layerOf(draw(), kind);
      const look = LAYERS[layer];
      const s = size * look.size * (0.65 + draw() * 0.7);
      const isOlive = variant >= PLAIN && draw() < 0.25;
      leaves.add({
        p: [
          x,
          y,
          0.13 *
            (layer * 0.45 + draw() * 0.3 - 0.4 * hollow + 0.3 * tuft) *
            (kind === "edge" ? 0.4 : 1),
        ],
        n: normalized([
          wobble(draw, 0.3),
          wobble(draw, 0.3),
          1 + wobble(draw, 0.3),
        ]),
        dir: [0.25 + wobble(draw, 1.8), -1 + wobble(draw, 1.8), draw() - 0.5],
        w: s * 1.2,
        h: (s * 0.92) / 1.2,
        mark: layer === 0 ? look.marks[0] : oneOf<number>(look.marks, draw),
        row: isOlive ? R.moss : TINT,
        tone:
          (look.tone - 0.18 * hollow + 0.08 * tuft) * 0.78 +
          wobble(draw, 0.07) -
          (isOlive ? 0.06 : 0),
        ao: look.ao,
        face: 0.35,
        lift: 0.015 + 0.03 * layer,
        seed: draw(),
        flex: 0.004,
      });
    }
  };

interface Ivy {
  /** Leaves to the square meter, and half the length of one. */
  readonly per: number;
  readonly size: number;
  readonly seed: number;
  /** How much of it there is at a place. It grows where that comes near a half. */
  readonly cover: (p: Vec3) => number;
  readonly row?: number;
  readonly tone?: number;
  /** Meters it stands off the surface. */
  readonly thick: number;
  /** About the share of its leaves that turn olive, in companies. */
  readonly olive?: number;
  readonly contrast?: number;
  readonly clump?: number;
  /** The radius of what it grows on, if that is so thin that a flat patch would stand off it. */
  readonly bend?: number;
}

const IVY = {
  row: R.ivy,
  tone: 0,
  olive: 0.12,
  contrast: 0.85,
  clump: 1.5,
  bend: 9,
} as const;

/** A place for a patch, and the way the surface faces there. */
interface Spot {
  readonly p: Vec3;
  readonly n: Vec3;
}

const STEPS = [-1, 0, 1] as const;
/** The ways to a cube and the twenty-six round it. Spots so near a cube's edge that rounding decides are looked up by place and not by cube, so this can't be `Cubes`. */
const AROUND = STEPS.flatMap((x) =>
  STEPS.flatMap((y) => STEPS.map((z): Vec3 => [x, y, z])),
);

/** Spots all over a surface, none nearer to another than its gap allows, and how many were tried. */
function spotsOn(
  surface: Mesh,
  tries: number,
  gap: number,
  seed: number,
): readonly [spots: readonly Spot[], tried: number] {
  const filed = new Map<number, Vec3[]>();
  const cubeAt = ([x, y, z]: Vec3): number =>
    cubeOf(Math.floor(x / gap), Math.floor(y / gap), Math.floor(z / gap));
  const spots: Spot[] = [];
  let tried = 0;
  scatter(surface, tries, seed, (p, n) => {
    tried++;
    const isCrowded = AROUND.some((way) =>
      filed
        .get(cubeAt(along(p, way, gap)))
        ?.some((o) => squared(o, p) < gap * gap * 0.72),
    );
    if (isCrowded) return;
    const cube = cubeAt(p);
    const had = filed.get(cube);
    if (had === undefined) filed.set(cube, [p]);
    else had.push(p);
    spots.push({ p, n });
  });
  return [spots, tried];
}

/** Leaves over any surface. */
export function ivy(site: Site, surface: Mesh, asked: Ivy): void {
  const how = { ...IVY, ...asked };
  const { per, seed, size, cover, row, tone, thick } = how;
  const { olive, contrast, clump, bend } = how;
  const small = Math.min(1, (bend * 0.7) / WIDE);
  const gap = WIDE * small;
  const tries = 9 / (gap * gap);
  const [spots, tried] = spotsOn(surface, tries, gap, seed);
  const each = (per * tried) / tries / Math.max(1, spots.length) / LEAVES;
  const draw = drawsFrom(seed + 3);
  const grown = (p: Vec3): number => clamp((cover(p) - 0.3) / 0.4);
  const laid: { p: Vec3; full: number; put?: () => void }[] = [];
  for (const { p: at, n } of spots) {
    const turn = facing(n, wobble(draw, 0.7));
    const reach = (x: number, y: number): Vec3 =>
      new Vector3(x, y, 0).applyQuaternion(turn).toArray();
    const x = reach(gap * 0.5, 0);
    const y = reach(0, gap * 0.5);
    const [e, w] = [grown(add(at, x)), grown(along(at, x, -1))];
    const [a, b] = [grown(add(at, y)), grown(along(at, y, -1))];
    // A patch is wider than a leaf and blurs the edge of what grows, so the edge is drawn a little sharper.
    const mean = (2 * grown(at) + e + w + a + b) / 6;
    const share = clamp((mean - 0.5) * 1.3 + 0.5);
    if (share < 0.05) {
      laid.push({ p: at, full: 0 });
      continue;
    }
    // It draws back from corners and doorways, where nothing holds it.
    const p = along(along(at, x, (e - w) * 0.7), y, (a - b) * 0.7);
    const { u, big, tone: drift, moss } = driftAt(p, seed, clump);
    const isEdge = share < 0.62;
    const mossy = smooth(0.45, 0.85, moss);
    const isOlive = draw() < (olive * 2.6 * mossy) / 0.25;
    const kind = isEdge ? "edge" : litBy(big);
    const variant = isOlive
      ? PLAIN + site.cover.next(`olive ${kind}`, 32)
      : site.cover.next(`ivy ${kind}`, PLAIN);
    const put = (): void =>
      site.cover.place(site.paint, `ivy ${kind}`, variant, patch(kind), {
        p: along(p, n, (thick - 0.13) * 0.5),
        turn,
        aside: ASIDE.lies,
        size: small,
        mark: (size / LEAF) * (isEdge ? 0.78 : 0.97),
        full: Math.min(1, each * share),
        rows: row,
        tone:
          tone +
          (drift + (noise(u * 2.4 + seed, p[1] * 2.7) - 0.5) * 0.1) * contrast,
      });
    laid.push({ p, full: share, put });
  }
  const holds = held(laid, gap * 1.5);
  for (const [i, { put }] of laid.entries()) if (holds[i]) put?.();
}

const litBy = (big: number): Kind => (big < 0.5 ? "shade" : "lit");
