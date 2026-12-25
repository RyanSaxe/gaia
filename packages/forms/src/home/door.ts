import { wobble } from "../beds/chance.ts";
import { type Vec3, drawsFrom } from "@gaia/numbers";
import { discOf, planeOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import type { Joiner } from "./joiner.ts";
import { indoors } from "./sheets.ts";
import type { Site } from "./site.ts";
import { frameAt, within } from "./space.ts";
import { SIDES } from "./volumes.ts";
import type { Wall } from "./walls.ts";

export interface DoorAsked {
  /** Its middle along the wall, and the height of the floor it opens on. */
  readonly x: number;
  readonly sill: number;
  readonly wide?: number;
  readonly tall?: number;
  readonly row?: number;
  /** Whether it is the double door of a barn. */
  readonly isBarn?: boolean;
}
interface Doorway extends Required<DoorAsked> {
  readonly wall: Wall;
}

/** One leaf of a door: its middle and how wide it is. */
interface Leaf {
  readonly cx: number;
  readonly pw: number;
}

/** Builds a door into the frame of its wall. In a ruin only the way through is left. */
export function doorway(site: Site, wall: Wall, asked: DoorAsked): void {
  const { care, like } = site;
  const door: Doorway = {
    wide: 0.98,
    tall: 2.08,
    row: like.door,
    isBarn: false,
    ...asked,
    wall,
  };
  if (site.isBroken(wall.volume)) wayThrough(site, door);
  else if (care.broken > 0.2) nailedUp(site, door);
  else {
    const isOpen = door.isBarn && care.tended > 0.5;
    leaves(site, door, (k) => (isOpen && k > 0 ? 0.9 : 0));
    surround(site, door);
  }
}

const ROOM = { y: 0, isDoor: true, hasOpenSash: false } as const;

function wayThrough({ t, holes }: Site, door: Doorway): void {
  const { wall, x, sill, wide, tall } = door;
  const cut = {
    x0: x - wide / 2,
    x1: x + wide / 2,
    y0: sill - 0.1,
    y1: sill + tall,
    isArched: t.cover === "pantile" || t.coping,
  };
  holes.push({ ...ROOM, wall, x, w: wide + 0.2, h: tall + sill + 0.1, cut });
}

/** Ajar on a dark room, with boards nailed across. */
function nailedUp(site: Site, door: Doorway): void {
  const { wall, x, sill, wide, tall } = door;
  const draw = drawsFrom(site.seed + 61 + Math.trunc(x * 10));
  const joiner = site.joiner(wall.frame);
  const room = planeOf(wide, tall).shifted(x, sill + tall / 2, 0.03);
  joiner.add(indoors(room, wall.frame), R.dark, 0.26);
  leaves(site, door, () => 0.5 + 0.4 * draw());
  for (const y of [0.35, 0.72]) {
    const at: Vec3 = [x + wobble(draw, 0.1), sill + tall * y, 0.16];
    const tone = wobble(draw, 0.1);
    const roll = wobble(draw, 0.5);
    joiner.box(at, [wide + 0.4, 0.17, 0.03], R.timber, tone, roll);
  }
  surround(site, door);
}

const dullOf = ({ care }: Site): number => -0.14 * care.worn;

/** The leaves of a door. `ajar` says how far each stands open, in radians. One of a barn stands wide open, however far that is. */
function leaves(site: Site, door: Doorway, ajar: (k: number) => number): void {
  const { x, wide, isBarn } = door;
  const many = isBarn ? 2 : 1;
  const pw = wide / many;
  for (let k = 0; k < many; k++) {
    const leaf = { cx: many === 1 ? x : x + (k - 0.5) * pw, pw };
    const hung = hang(site, door, leaf, ajar(k), k > 0);
    panel(site, hung, door, leaf, dullOf(site));
  }
}

/** The lintel and the jambs. */
function surround(site: Site, door: Doorway): void {
  const { t, holes } = site;
  const { wall, x, sill, wide, tall, isBarn } = door;
  const joiner = site.joiner(wall.frame);
  const tone = 0.04 + dullOf(site);
  const row = isBarn ? R.timber : t.sash;
  joiner.box(
    [x, sill + tall + 0.07, 0.07],
    [wide + 0.26, 0.14, 0.16],
    t.coat === "stone" ? R.stone : row,
    tone,
  );
  for (const s of SIDES) {
    const at: Vec3 = [x + s * (wide / 2 + 0.05), sill + tall / 2, 0.07];
    joiner.box(at, [0.1, tall, 0.14], row, tone);
  }
  holes.push({ ...ROOM, wall, x, w: wide + 0.5, h: tall + sill + 0.18 });
}

/** The frame a leaf hangs in. Behind the open leaf of a barn it is dim, and not a black hole. */
function hang(
  site: Site,
  { wall, sill, tall, isBarn }: Doorway,
  { cx, pw }: Leaf,
  ajar: number,
  isRight: boolean,
): Joiner {
  if (ajar === 0) return site.joiner(wall.frame);
  const s = isRight ? 1 : -1;
  const hinge = cx + (s * pw) / 2;
  if (isBarn) {
    const room = planeOf(pw, tall).shifted(cx, sill + tall / 2, 0.035);
    site.joiner(wall.frame).add(indoors(room, wall.frame), R.bark, -0.06);
  }
  const turn = s * (isBarn ? 1.9 : -ajar);
  return site.joiner(
    within(
      wall.frame,
      frameAt(hinge, 0, 0.06, turn),
      frameAt(-cx - (s * pw) / 2, 0, 0, 0),
    ),
  );
}

function panel(
  { t }: Site,
  joiner: Joiner,
  door: Doorway,
  { cx, pw }: Leaf,
  dull: number,
): void {
  const { sill, tall, row, isBarn } = door;
  const middle = sill + tall / 2;
  joiner.box([cx, middle, 0.05], [pw, tall, 0.06], row, 0.06 + dull);
  const planks = Math.max(3, Math.round(pw / 0.2));
  for (let i = 1; i < planks; i++) {
    const at: Vec3 = [cx + (i / planks - 0.5) * pw, middle, 0.085];
    joiner.box(at, [0.012, tall * 0.97, 0.01], row, -0.12 + dull);
  }
  if (isBarn) {
    for (const y of [0.12, 0.88]) {
      const size: Vec3 = [pw * 0.94, 0.14, 0.03];
      joiner.box([cx, sill + tall * y, 0.1], size, R.timber, 0.02);
    }
    joiner.bar(
      [cx - pw * 0.42, sill + tall * 0.14, 0.1],
      [cx + pw * 0.42, sill + tall * 0.86, 0.1],
      0.11,
      R.timber,
      0.02,
      0.03,
    );
    return;
  }
  const isArched = t.cover === "pantile" || t.cover === "thatch";
  const light = Math.min(0.54, door.wide * 0.55);
  if (isArched) porthole(joiner, cx, sill + tall * 0.73, light, t.sash);
  else casement(joiner, cx, sill + tall * 0.73, light, t.sash);
  for (const y of [0.2, 0.48]) {
    const size: Vec3 = [door.wide * 0.76, 0.06, 0.02];
    joiner.box([cx - 0.08, sill + tall * y, 0.095], size, R.dark, 0.05);
  }
  const knob: Vec3 = [cx + door.wide * 0.37, sill + tall * 0.49, 0.12];
  joiner.box(knob, [0.05, 0.05, 0.07], R.sun, -0.1);
}

/** A round light in a door. */
function porthole(
  joiner: Joiner,
  cx: number,
  ly: number,
  w: number,
  sash: number,
): void {
  const y = ly + 0.08;
  joiner.add(discOf(w * 0.46, 16).shifted(cx, y, 0.105), R.glass, 0.04);
  const at = (share: number): Vec3 => {
    const a = share * 6.283;
    return [cx + Math.cos(a) * w * 0.48, y + Math.sin(a) * w * 0.48, 0.11];
  };
  for (let i = 0; i < 12; i++) {
    joiner.bar(at(i / 12), at((i + 1.1) / 12), 0.045, sash, 0, 0.03);
  }
  joiner.box([cx, y, 0.12], [0.025, w * 0.92, 0.01], sash);
  joiner.box([cx, y, 0.12], [w * 0.92, 0.025, 0.01], sash);
}

/** A square light in a door. */
function casement(
  joiner: Joiner,
  cx: number,
  y: number,
  w: number,
  sash: number,
): void {
  joiner.box([cx, y, 0.09], [w, 0.66, 0.03], sash, -0.02);
  joiner.box([cx, y, 0.105], [w - 0.08, 0.58, 0.02], R.glass, 0.04);
  joiner.box([cx, y, 0.12], [0.025, 0.58, 0.01], sash);
  joiner.box([cx, y, 0.12], [w - 0.08, 0.025, 0.01], sash);
}
