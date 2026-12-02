// Draws the field map on the wait's sheet as a world opens (docs/concepts/design-system.md,
// "The field sheet"). Each stroke shows a step that has already happened: pencil
// hatching for each stage of Jev's work, a vitality wash as each file settles
// (`settling.ts`), area names, building and landmark marks, then the relief,
// spaced out by `pace.ts`. Every change is a canvas revealed by a CSS opacity or
// transform transition, or an SVG path animated by its dash, and canvases are
// painted in idle time a few milliseconds per step, so a busy main thread never
// stalls the sheet.

import { shownVitality } from "@gaia/realize";
import { rand, seedOf } from "@gaia/schema";
import type { Outline } from "@gaia/terrain";
import type { LotPlace } from "@gaia/world";
import type { FilePatch, Settled } from "../../world-service/protocol.ts";
import type { PlantMark } from "../terrain/plant-mark.ts";
import type { BakedPlant, BakedWorld } from "../terrain/world.ts";
import {
  MARGIN,
  drawRivers,
  drawTrails,
  drawingPlants,
  letterName,
  nearestAreas,
  paintRelief,
  riverCourse,
  riverStretches,
  riverStrokes,
  strokeContours,
} from "../immersive/field-map.ts";
import {
  CELL,
  type NameLand,
  canvasMeasure,
  nameLand,
  placeNames,
} from "../immersive/map-names.ts";
import {
  DECKLE_MASK,
  MAP_STYLE,
  dryness,
  healthColor,
  healthWeight,
  landWash,
} from "../immersive/map-styles.ts";
import { markScale, stampBuilding, stampLandmark } from "../immersive/marks.ts";
import {
  borderPath,
  easeRing,
  fadeMask,
  floatWash,
  layWash,
  PAPER,
  rimPoints,
  ringsPath,
  type WashArea,
  type WashSheet,
} from "../immersive/wash.ts";
import { layGround } from "../immersive/wild-ink.ts";
import { angleOf, createCurl } from "../journal/curl.ts";
import { type Pace, type Pacer, flushWindow, pacer } from "./pace.ts";
import {
  type CellBox,
  type SettlingHealth,
  settlingHealth,
} from "./settling.ts";
import type { WaitMark, WaitView } from "./wait.ts";

/**
 * Animation timings in milliseconds, matching wait.css. `penMs` draws one border and `penSpreadMs` staggers all of
 * them. `washMs` fades in a wash. `reliefMs` fades in one area's relief. `turnMs` flips a chosen
 * card. `rivers` and `trails` give each line's start after the world is built, its speed in sheet pixels per
 * millisecond, its duration bounds and the gap between lines. `foldMs` folds the paper away.
 */
const PACE = {
  penMs: 1300,
  penSpreadMs: 2100,
  washMs: 1400,
  reliefMs: 800,
  turnMs: 1000,
  rivers: { startMs: 250, pxPerMs: 0.5, ms: [600, 2000], gapMs: 120 },
  trails: { startMs: 700, pxPerMs: 0.7, ms: [400, 1400], gapMs: 60 },
  foldMs: 1100,
} as const;
/**
 * The `pace.ts` pace for names, file pencil marks, area pencil marks and file washes. A slice of the understanding
 * pass can take 20 s of engine work and produce only a few marks, so each burst is spread over at least 12 s. The
 * sheet then trails the work by about 11 s, in the opening's real order, and never stops changing.
 */
const PACED: Readonly<Record<"name" | "pencil" | "survey" | "wash", Pace>> = {
  name: { everyMs: 1500, spreadMs: [12000, 25000] },
  pencil: { everyMs: 1500, spreadMs: [12000, 25000] },
  survey: { everyMs: 2000, spreadMs: [12000, 25000] },
  wash: { everyMs: 1500, spreadMs: [12000, 25000] },
};
/**
 * The pace for what the page's own work finishes: a building's or landmark's mark as its build is made, an area's
 * relief once the world is built, and a batch of trees as their build is ready to show. A build's trees are drawn in
 * `TREE_BATCHES` batches. This work takes a second on a fast computer and a minute on a slow phone, so each queue
 * starts from `seedMs`, a spread measured on this device.
 */
const MADE: Readonly<Record<"mark" | "relief" | "trees", Pace>> = {
  mark: { everyMs: 600, spreadMs: [800, 8000] },
  relief: { everyMs: 500, spreadMs: [1000, 8000] },
  trees: { everyMs: 120, spreadMs: [800, 12000] },
};
const TREE_BATCHES = 40;
/**
 * The first spread of every queue once the land has arrived: `factor` times as long as the land took to arrive,
 * within `ms`. How long the land takes shows how fast this device does the work that follows.
 */
const SEED = { factor: 3, ms: [1500, 12000] } as const;
/**
 * The sheet's kinds of drawing, in the order their work finishes: Jev's judgments, the builds, the baked land, then
 * the trees ready to show. When one kind's first stroke arrives, the kinds before it draw what they have left quickly.
 */
const SECTIONS = ["judged", "made", "baked", "woods"] as const;
type Section = (typeof SECTIONS)[number];
/**
 * The pencil hatching, one light graphite style per stage of Jev's work, drawn over exactly the cells the wash will
 * paint. Each style has an angle in radians, a line spacing in sheet CSS pixels and an alpha. `width` is the line
 * width, and `ms` is a mark's fade-in time in milliseconds.
 */
export const PENCIL = {
  graphite: "rgb(84, 78, 70)",
  width: 0.55,
  ms: 700,
  styles: {
    asked: { angle: 0.95, every: 7, alpha: 0.2 },
    surveyed: { angle: -0.62, every: 7, alpha: 0.16 },
    links: { angle: 0.22, every: 4.5, alpha: 0.16 },
    quality: { angle: -1.3, every: 4.5, alpha: 0.16 },
    closer: { angle: 1.57, every: 6, alpha: 0.13 },
    chosen: { angle: -0.2, every: 5.5, alpha: 0.14 },
    composed: { angle: 0.6, every: 3.5, alpha: 0.15 },
  },
} as const;
/**
 * The stages the pencil marks. An area is marked `asked` while its looks are asked, and `surveyed` once the folder pass
 * reaches it. A file is marked `links` when its links are read, `quality` when it is read for itself, and `closer` for
 * a closer reading. After the pass, a file or area is marked `chosen` once Jev chooses its forms, and `composed` once
 * its composing requests are answered.
 */
type Settling = "chosen" | "composed";
type AreaMark = "asked" | "surveyed" | Settling;
type FileMark = "links" | "quality" | "closer" | Settling;
type Stroke =
  | { readonly of: "area"; readonly path: string; readonly mark: AreaMark }
  | { readonly of: "file"; readonly path: string; readonly mark: FileMark };

/** How far an area's relief wash reaches past its own ground, and how soft its edge is, in cells. */
const FEATHER = { reach: 2, soft: 0.8 } as const;
/** Paper pixels around a change that are repainted with it: the wash's bleed plus one cell for cell smoothing. */
const AROUND = 40;
/** The longest a run of idle work may take, and how much of an idle slot it leaves free, in milliseconds. */
const STEP_MS = 6;
const SPARE_MS = 2;

const STYLE = MAP_STYLE;
const SVG = "http://www.w3.org/2000/svg";
const wait = (ms: number): Promise<void> =>
  new Promise((r) => window.setTimeout(r, ms));
/** A promise and the function that resolves it. */
function deferred(): {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
} {
  const waiting: (() => void)[] = [];
  const promise = new Promise<void>((r) => waiting.push(r));
  return {
    promise,
    resolve: (): void => {
      for (const r of waiting) r();
    },
  };
}
/** Adds the `shown` class two frames later, so `el`'s CSS transition starts from its hidden state. */
const show = (el: Element): void =>
  void requestAnimationFrame(() =>
    requestAnimationFrame(() => el.classList.add("shown")),
  );

/** Returns a ring of x, z pairs with every other point removed. A ring of fewer than 12 points is returned whole. */
function thin(ring: readonly number[]): number[] {
  if (ring.length < 24) return [...ring];
  const out: number[] = [];
  for (let k = 0; k < ring.length; k += 4) {
    out.push(ring[k] as number, ring[k + 1] as number);
  }
  return out;
}

function nextFileMark(mark: FileMark): FileMark | null {
  if (mark === "links") return "quality";
  if (mark === "quality") return "closer";
  return null;
}

function settledStrokes(by: Settling, s: Settled): Stroke[] {
  return [
    ...s.files.map((path) => ({ of: "file" as const, path, mark: by })),
    ...s.areas.map((path) => ({ of: "area" as const, path, mark: by })),
  ];
}

function growCellBox(
  b: CellBox | null | undefined,
  i: number,
  j: number,
): CellBox {
  if (b === null || b === undefined) return [i, j, i, j];
  return [
    Math.min(b[0], i),
    Math.min(b[1], j),
    Math.max(b[2], i),
    Math.max(b[3], j),
  ];
}

function mergeCellBox(a: CellBox | null, b: CellBox | null): CellBox | null {
  if (b === null) return a;
  if (a === null) return b;
  return [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.max(a[2], b[2]),
    Math.max(a[3], b[3]),
  ];
}

function* buildWashAreas(
  outlines: readonly Outline[],
  eased: readonly (readonly (readonly number[])[])[],
  reach: number,
): Generator<void, WashArea[]> {
  const toPaper = (v: number): number => ((v + reach) * PAPER) / (reach * 2);
  const washes: WashArea[] = [];
  for (const [i, o] of outlines.entries()) {
    washes.push({
      path: ringsPath(eased[i] ?? [], toPaper),
      depth: o.depth,
      pool: null,
      dry: 0,
    });
    if (i % 4 === 3) yield;
  }
  return washes;
}

function rasterizeOwnerCells(
  owner: Int16Array,
  n: number,
  index: number,
  i0: number,
  j0: number,
  i1: number,
  j1: number,
): HTMLCanvasElement {
  const [cw, ch] = [i1 - i0 + 1, j1 - j0 + 1];
  const cells = document.createElement("canvas");
  cells.width = cw;
  cells.height = ch;
  const cctx = cells.getContext("2d") as CanvasRenderingContext2D;
  const img = cctx.createImageData(cw, ch);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (owner[j * n + i] === index) {
        img.data[((j - j0) * cw + (i - i0)) * 4 + 3] = 255;
      }
    }
  }
  cctx.putImageData(img, 0, 0);
  return cells;
}

function drawHatchingLines(
  t: CanvasRenderingContext2D,
  rw: number,
  rh: number,
  stroke: Stroke,
  perCss: number,
): void {
  const style = PENCIL.styles[stroke.mark];
  const r = rand(seedOf(`pencil:${stroke.mark}:${stroke.path}`));
  const [dx, dz] = [Math.cos(style.angle), Math.sin(style.angle)];
  const every = style.every * perCss;
  const reachPx = Math.hypot(rw, rh);
  t.lineCap = "round";
  t.strokeStyle = PENCIL.graphite;
  t.lineWidth = PENCIL.width * perCss;
  // Lines across the box, each with slightly random alpha and spacing so the hatching looks hand drawn.
  for (
    let o = -reachPx / 2 + r.range(0, every);
    o < reachPx / 2;
    o += every * r.range(0.85, 1.15)
  ) {
    const [cx, cz] = [rw / 2 - dz * o, rh / 2 + dx * o];
    t.globalAlpha = style.alpha * r.range(0.75, 1.15);
    t.beginPath();
    t.moveTo(cx - dx * reachPx, cz - dz * reachPx);
    t.lineTo(cx + dx * reachPx, cz + dz * reachPx);
    t.stroke();
  }
  t.globalAlpha = 1;
}

function* collectCellBoxes(
  n: number,
  of: Int16Array,
  nearest: Int16Array,
  areaCount: number,
): Generator<
  void,
  { readonly boxes: CellBox[]; readonly areas: (CellBox | null)[] }
> {
  const boxes: CellBox[] = [];
  const areas: (CellBox | null)[] = Array.from(
    { length: areaCount },
    () => null,
  );
  for (let c = 0; c < n * n; c++) {
    const [i, j] = [c % n, Math.floor(c / n)];
    const q = of[c] as number;
    if (q >= 0) boxes[q] = growCellBox(boxes[q], i, j);
    const k = nearest[c] as number;
    if (k >= 0) areas[k] = growCellBox(areas[k], i, j);
    if (c % 8192 === 8191) yield;
  }
  return { boxes, areas };
}

function outlineOrder(
  outlines: readonly Outline[],
  eased: readonly (readonly (readonly number[])[])[],
): { readonly o: Outline; readonly i: number; readonly d: number }[] {
  return outlines
    .map((o, i) => {
      let x = 0;
      let z = 0;
      let m = 0;
      for (const ring of eased[i] ?? []) {
        for (let q = 0; q < ring.length; q += 2, m++) {
          [x, z] = [x + (ring[q] as number), z + (ring[q + 1] as number)];
        }
      }
      return {
        o,
        i,
        d: Math.hypot(x / Math.max(1, m), z / Math.max(1, m)),
      };
    })
    .filter((e) => e.o.depth > 0)
    .toSorted((a, b) => a.o.depth - b.o.depth || a.d - b.d);
}

function* buildBorderLines(
  order: readonly { readonly o: Outline; readonly i: number }[],
  borders: readonly string[],
  perPixel: number,
): Generator<void, SVGPathElement[]> {
  const step = Math.min(90, PACE.penSpreadMs / Math.max(1, order.length));
  const lines: SVGPathElement[] = [];
  for (const [q, { o, i }] of order.entries()) {
    const line = document.createElementNS(SVG, "path");
    line.setAttribute("d", borders[i] ?? "");
    line.setAttribute("pathLength", "1");
    line.setAttribute(
      "stroke-width",
      ((o.depth === 1 ? 1.3 : 1) * perPixel).toFixed(2),
    );
    line.style.transitionDuration = `${PACE.penMs}ms`;
    line.style.transitionDelay = `${Math.round(q * step)}ms`;
    lines.push(line);
    if (q % 8 === 7) yield;
  }
  return lines;
}

function* paintHedges(
  hedges: HTMLCanvasElement,
  side: number,
  reach: number,
  rim: string,
  order: readonly { readonly o: Outline; readonly i: number }[],
  borders: readonly string[],
): Generator<void> {
  const hedgeSide = Math.round(side);
  hedges.width = hedges.height = hedgeSide;
  const h = hedges.getContext("2d") as CanvasRenderingContext2D;
  const scale = hedgeSide / (reach * 2);
  h.setTransform(scale, 0, 0, scale, hedgeSide / 2, hedgeSide / 2);
  h.clip(new Path2D(rim));
  h.lineJoin = h.lineCap = "round";
  h.strokeStyle = "rgba(52,80,40,0.16)";
  for (const { o, i } of order) {
    h.lineWidth = (o.depth === 1 ? 3.2 * 1.35 : 3.2) / scale;
    h.stroke(new Path2D(borders[i] ?? ""));
    yield;
  }
}

function* paintUnderCells(l: Land, box: CellBox): Generator<void> {
  const [i0, j0, i1, j1] = box;
  for (let ja = j0; ja <= j1; ja += 32) {
    const jb = Math.min(j1, ja + 31);
    const img = l.under.createImageData(i1 - i0 + 1, jb - ja + 1);
    for (let j = ja; j <= jb; j++) {
      for (let i = i0; i <= i1; i++) {
        const c = j * l.n + i;
        const rgb = healthColor(
          STYLE,
          l.lands[l.nearest[c] as number] ?? [0, 0, 0],
          shownVitality(l.health.vitality(c)),
        );
        img.data.set(
          [rgb[0], rgb[1], rgb[2], Math.round(255 * l.health.paint(c))],
          ((j - ja) * (i1 - i0 + 1) + (i - i0)) * 4,
        );
      }
    }
    l.under.putImageData(img, i0, ja);
    yield;
  }
}

interface AreaBox {
  i0: number;
  j0: number;
  i1: number;
  j1: number;
  x: number;
  z: number;
  m: number;
}

function collectAreaBoxes(
  nearest: Int16Array,
  n: number,
): Map<number, AreaBox> {
  const boxes = new Map<number, AreaBox>();
  for (let c = 0; c < n * n; c++) {
    const a = nearest[c] as number;
    if (a < 0) continue;
    const [i, j] = [c % n, Math.floor(c / n)];
    const b = boxes.get(a);
    if (b === undefined) {
      boxes.set(a, { i0: i, j0: j, i1: i, j1: j, x: i, z: j, m: 1 });
    } else {
      Object.assign(b, {
        i0: Math.min(b.i0, i),
        j0: Math.min(b.j0, j),
        i1: Math.max(b.i1, i),
        j1: Math.max(b.j1, j),
        x: b.x + i,
        z: b.z + j,
        m: b.m + 1,
      });
    }
  }
  return boxes;
}

function dilateCell(
  reached: ImageData,
  cols: number,
  i0: number,
  j0: number,
  i1: number,
  j1: number,
  i: number,
  j: number,
  r: number,
): void {
  for (let dj = -r; dj <= r; dj++) {
    const nj = j + dj;
    if (nj < j0 || nj > j1) continue;
    for (let di = -r; di <= r; di++) {
      const ni = i + di;
      if (ni < i0 || ni > i1 || di * di + dj * dj > r * r) continue;
      reached.data[((nj - j0) * cols + (ni - i0)) * 4 + 3] = 255;
    }
  }
}

function buildAreaMasks(
  nearest: Int16Array,
  n: number,
  a: number,
  i0: number,
  j0: number,
  i1: number,
  j1: number,
): { readonly own: ImageData; readonly reached: ImageData } {
  const [cols, rows] = [i1 - i0 + 1, j1 - j0 + 1];
  const own = new ImageData(cols, rows);
  const reached = new ImageData(cols, rows);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (nearest[j * n + i] !== a) continue;
      own.data[((j - j0) * cols + (i - i0)) * 4 + 3] = 255;
      dilateCell(reached, cols, i0, j0, i1, j1, i, j, FEATHER.reach);
    }
  }
  return { own, reached };
}

/** The divided land, in the form the sheet paints it. */
interface Land {
  readonly reach: number;
  /** How much wider than deep the land is (`LandOutline`). */
  readonly aspect?: number;
  /** `device` is the canvases' side in device pixels, and `k` is device pixels per paper pixel. */
  readonly device: number;
  readonly k: number;
  readonly n: number;
  /** Each area's path, in the order every raster here indexes areas, and its land's color at full vitality. */
  readonly paths: readonly string[];
  readonly lands: readonly (readonly [number, number, number])[];
  readonly nearest: Int16Array;
  /** Each area's wash. Its pigment pools at its rim once its own ground's vitality is known. */
  readonly washes: WashArea[];
  readonly fade: HTMLCanvasElement;
  readonly health: SettlingHealth;
  /** One pixel per cell, in the cell's color, with alpha set to its settled paint. */
  readonly under: CanvasRenderingContext2D;
  /** Each area's name element by path, lettered at its place and hidden until shown. Null until names are placed. */
  names: ReadonlyMap<string, HTMLElement> | null;
}

export function createMapWait(veil: HTMLElement, aspect: number): WaitView {
  veil.innerHTML = /* html */ `
    <div class="wait-paper"></div>
    <div class="wait-sheet">
      <div class="wait-body">
        <div class="wait-square">
          <canvas class="wait-ground"></canvas>
          <div class="wait-layers"></div>
          <canvas class="wait-hedges"></canvas>
          <svg class="wait-ink" xmlns="${SVG}"></svg>
          <div class="wait-marks"></div>
          <div class="wait-names"></div>
        </div>
      </div>
    </div>
    <div class="wait-lantern"></div>`;
  const sheetEl = veil.querySelector(".wait-sheet") as HTMLElement;
  sheetEl.style.setProperty("--deckle", DECKLE_MASK);
  // The sheet opens in the land's aspect, and `divide` sets it again, so the paper keeps its shape as it fills.
  sheetEl.style.setProperty("--aspect", Math.max(1, aspect).toFixed(4));
  const ground = veil.querySelector(".wait-ground") as HTMLCanvasElement;
  const layers = veil.querySelector(".wait-layers") as HTMLElement;
  const hedges = veil.querySelector(".wait-hedges") as HTMLCanvasElement;
  const ink = veil.querySelector(".wait-ink") as SVGSVGElement;
  const marksEl = veil.querySelector(".wait-marks") as HTMLElement;
  const namesEl = veil.querySelector(".wait-names") as HTMLElement;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const side =
    sheetEl.clientWidth ||
    Math.min(window.innerWidth * 0.94, window.innerHeight * 0.9, 980);
  const device = Math.max(1, Math.round(side * dpr));
  /** A CSS position `v` pixels into the sheet, as a percentage so it survives a resize, plus `off` pixels. */
  const placed = (v: number, off: number): string =>
    `calc(${((v / side) * 100).toFixed(3)}% + ${off.toFixed(1)}px)`;

  // ---------- idle work: one queue of generator steps, run a few milliseconds of idle time at a time ----------
  const jobs: Generator<void>[] = [];
  let idleHandle = 0;
  /** Set when the paper folds. After that, `work` drops new jobs and no more marks appear. */
  let folded = false;
  const work = (job: Generator<void>): void => {
    if (folded) return;
    jobs.push(job);
    schedule();
  };
  function schedule(): void {
    if (idleHandle !== 0 || jobs.length === 0) return;
    idleHandle =
      typeof window.requestIdleCallback === "function"
        ? window.requestIdleCallback(run, { timeout: 250 })
        : window.setTimeout(() => run(), 16);
  }
  function run(deadline?: IdleDeadline): void {
    idleHandle = 0;
    const t0 = performance.now();
    const budget = Math.min(
      STEP_MS,
      (deadline?.timeRemaining() ?? STEP_MS) - SPARE_MS,
    );
    do {
      const job = jobs[0];
      if (job === undefined) break;
      if (job.next().done === true) jobs.shift();
    } while (performance.now() - t0 < budget);
    schedule();
  }

  // The sheet's paper, anchored as the field map's is, is laid once the land's scale is known. `paper` keeps a clean
  // copy to paint each change on.
  const paper = document.createElement("canvas");
  paper.width = paper.height = device;
  ground.width = ground.height = device;
  const groundCtx = ground.getContext("2d") as CanvasRenderingContext2D;
  const layPaper = (reach: number): void => {
    layGround(
      paper.getContext("2d") as CanvasRenderingContext2D,
      STYLE,
      device / 2,
      device / 2,
      device / (2 * reach),
      device,
      device,
    );
    groundCtx.drawImage(paper, 0, 0);
  };
  // Until the land arrives, the paper is laid at a reach of 560 m, the scale of Gaia's own land.
  layPaper(560);

  // ---------- a card chosen on the start page ----------
  /** The chosen card's face, shown on the sheet until the land is divided. */
  let chosen: HTMLCanvasElement | null = null;
  function choose(cardFace: HTMLImageElement | HTMLCanvasElement): void {
    chosen?.remove();
    const el = document.createElement("canvas");
    el.width =
      cardFace instanceof HTMLImageElement
        ? cardFace.naturalWidth
        : cardFace.width;
    el.height =
      cardFace instanceof HTMLImageElement
        ? cardFace.naturalHeight
        : cardFace.height;
    (el.getContext("2d") as CanvasRenderingContext2D).drawImage(cardFace, 0, 0);
    el.className = "wait-chosen";
    // The sheet takes the card's aspect first, so the card rises into a sheet of the same shape.
    const cardAspect = el.width / Math.max(1, el.height);
    sheetEl.style.setProperty("--aspect", Math.max(1, cardAspect).toFixed(4));
    // The face spans the width of the sheet's square and the depth of the land plus its margin, centered vertically.
    el.style.top = `${((1 - 1 / Math.max(1, cardAspect)) * 50).toFixed(3)}%`;
    el.style.height = `${(100 / Math.max(1, cardAspect)).toFixed(3)}%`;
    ground.after(el);
    chosen = el;
  }
  /**
   * Flips the chosen card in place, with `front` on one side and the sheet's bare paper on the other, using the journal's
   * page curl (`curl.ts`). The sheet stays hidden under it until the flip ends.
   */
  function turnOver(front: HTMLCanvasElement): Promise<void> {
    const veilBox = veil.getBoundingClientRect();
    const box = sheetEl.getBoundingClientRect();
    const [w, h] = [box.width, box.height];
    const pageOf = (canvas: HTMLCanvasElement): HTMLElement => {
      const page = document.createElement("div");
      page.className = "wait-turn-page";
      page.style.height = `${h}px`;
      canvas.style.cssText =
        "position:absolute;left:0;top:0;width:100%;height:100%;";
      page.append(canvas);
      return page;
    };
    const stage = document.createElement("div");
    stage.className = "wait-turn";
    stage.style.cssText = `left:${box.left - veilBox.left}px;top:${box.top - veilBox.top}px;width:${w}px;height:${h}px;`;
    stage.style.setProperty("--deckle", DECKLE_MASK);
    // The sheet's shadow under the card, scaled to the card's projected width as it turns.
    const shadow = document.createElement("i");
    shadow.className = "wait-turn-shadow";
    const card = document.createElement("div");
    card.className = "wait-turn-card";
    stage.append(shadow, card);
    veil.append(stage);
    const nowhere = {
      right: document.createElement("i"),
      left: document.createElement("i"),
    };
    const curl = createCurl(
      card,
      pageOf(front),
      pageOf(face()),
      w,
      h,
      true,
      nowhere,
    );
    // A hidden element's CSS rotation, eased like the journal's page turns, sets the card's angle. The curl strips and
    // the card's position follow it.
    const leaf = document.createElement("div");
    leaf.className = "wait-turn-leaf";
    stage.append(leaf);
    const c = w / 2;
    let frame = 0;
    const stepTurn = (): void => {
      const deg = angleOf(leaf);
      curl.at(deg, true);
      // The curl hinges at the card's edge, so this translation carries the card across as it turns, and it flips about
      // its center.
      const r = (deg * Math.PI) / 180;
      card.style.transform = `translateX(${(c * (1 - Math.cos(r))).toFixed(1)}px) translateZ(${(c * Math.sin(r)).toFixed(1)}px)`;
      // Shrinks the shadow slightly while the card is tilted, so the shadow's edge never shows past the card's edges.
      const within = 1 - 0.12 * Math.abs(Math.sin(r));
      shadow.style.transform = `scale(${(Math.abs(Math.cos(r)) * within).toFixed(3)}, ${within.toFixed(3)})`;
      frame = requestAnimationFrame(stepTurn);
    };
    front.remove();
    sheetEl.style.visibility = "hidden";
    stepTurn();
    void leaf.offsetWidth;
    leaf.style.transition = `transform ${PACE.turnMs}ms cubic-bezier(.45, .05, .3, 1)`;
    leaf.style.transform = "rotateY(-180deg)";
    return wait(PACE.turnMs + 40).then(() => {
      cancelAnimationFrame(frame);
      sheetEl.style.visibility = "";
      stage.remove();
    });
  }
  /** Returns the sheet's paper as currently painted, cropped to the sheet's aspect from the middle of its square. */
  function face(): HTMLCanvasElement {
    const shape = Math.max(
      1,
      Number.parseFloat(sheetEl.style.getPropertyValue("--aspect")) || 1,
    );
    const h = Math.max(1, Math.round(device / shape));
    const c = document.createElement("canvas");
    c.width = device;
    c.height = h;
    (c.getContext("2d") as CanvasRenderingContext2D).drawImage(
      ground,
      0,
      (device - h) / 2,
      device,
      h,
      0,
      0,
      device,
      h,
    );
    return c;
  }

  let land: Land | null = null;
  /** Names, marks and relief that arrived before the land was ready. */
  const namesWaiting = new Set<string>();
  const marksWaiting: WaitMark[] = [];
  let bakedWaiting: BakedWorld | null = null;
  /** Layers fading in that are not yet copied into the sheet below. */
  let showing = 0;
  /** Resolves once `divide` finishes, which ends with placing every name. */
  let ready: Promise<void> = Promise.resolve();

  // ---------- pacing: strokes drawn one after another (`pace.ts`) ----------
  const names = pacer<string>(PACED.name);
  const fileMarks = pacer<Stroke>(PACED.pencil);
  const areaMarks = pacer<Stroke>(PACED.survey);
  const washesDue = pacer<readonly [string, number]>(PACED.wash);
  const thingMarks = pacer<WaitMark>(MADE.mark);
  const reliefLayers = pacer<HTMLCanvasElement>(MADE.relief);
  const treeBatches = pacer<readonly BakedPlant[]>(MADE.trees);
  /** The queues of Jev's judgments, which the relief is painted over once they are all drawn. */
  const pacers: readonly Pacer<unknown>[] = [
    names,
    fileMarks,
    areaMarks,
    washesDue,
  ];
  const queues: Readonly<Record<Section, readonly Pacer<unknown>[]>> = {
    judged: pacers,
    made: [thingMarks],
    baked: [reliefLayers],
    woods: [treeBatches],
  };
  const created = performance.now();
  /** Fades in one area's relief. Set when the relief begins, which is before any layer is queued. */
  let layRelief: ((layer: HTMLCanvasElement) => void) | null = null;
  /** Queues one area's relief as soon as it is cut. */
  const queueRelief = (layer: HTMLCanvasElement): void => {
    reliefLayers.add([layer], performance.now());
    pace();
  };
  /** The spread Jev's queues take once everything is judged, set when the land arrives. */
  let judgedSeedMs: number = SEED.ms[1];
  /** When each section's first stroke arrived, and the last section to have one. */
  const began: Partial<Record<Section, number>> = {};
  let section = 0;
  /** Starts `to` at its first stroke. Each section before it then draws what it has left quickly, the longer it ran the less abruptly. */
  function enter(to: Section): void {
    const now = performance.now();
    began[to] ??= now;
    const at = SECTIONS.indexOf(to);
    if (at <= section) return;
    for (const earlier of SECTIONS.slice(0, at)) {
      const within = flushWindow(now - (began[earlier] ?? now));
      for (const q of queues[earlier]) q.flush(now, within);
    }
    section = at;
  }
  /** Draws what is due of the page's own finished work: marks, relief and trees. */
  function drawMade(now: number): void {
    for (const thing of thingMarks.due(now)) drawThingMark(thing);
    for (const layer of reliefLayers.due(now)) layRelief?.(layer);
    for (const batch of treeBatches.due(now)) drawTrees(batch);
  }
  let ticking = 0;
  /** Draws every stroke that is due and sets a timer for the next one. */
  function tick(): void {
    ticking = 0;
    const now = performance.now();
    for (const path of names.due(now)) letterNow(path);
    for (const stroke of [...areaMarks.due(now), ...fileMarks.due(now)]) {
      drawMark(stroke);
    }
    const due = washesDue.due(now);
    if (due.length > 0) settle(Object.fromEntries(due));
    drawMade(now);
    if (pacers.every((q) => q.size === 0)) {
      for (const resolve of paced.splice(0)) resolve();
    }
    const next = Math.min(
      ...Object.values(queues).flatMap((qs) =>
        qs.map((q) => q.next() ?? Infinity),
      ),
    );
    if (Number.isFinite(next)) {
      ticking = window.setTimeout(tick, Math.max(16, next - now));
    }
  }
  /** Restarts the timer after new strokes are queued. */
  const pace = (): void => {
    if (folded) return;
    window.clearTimeout(ticking);
    ticking = window.setTimeout(tick, 0);
  };
  const paced: (() => void)[] = [];
  /** Resolves once every queued stroke has been drawn. */
  const allPaced = (): Promise<void> =>
    pacers.every((q) => q.size === 0)
      ? Promise.resolve()
      : new Promise((resolve) => paced.push(resolve));

  // ---------- pencil marks: Jev's progress through the code ----------
  /**
   * Pencil marks are kept on their own sheet-sized canvas, `pencil`, so each wash can repaint them under its paint. Each
   * mark shades exactly the cells its area's or file's wash will paint, out to the paper's edge. A wash removes the
   * pencil in proportion to how much it paints.
   */
  const pencil = document.createElement("canvas");
  pencil.width = pencil.height = device;
  const pencilCtx = pencil.getContext("2d") as CanvasRenderingContext2D;
  /** Each file's index by path, each cell's file or -1, and each file's and area's cell box. A cell's file is the one in its area whose vitality weighs most there. */
  let fileIndex = new Map<string, number>();
  let fileOf: Int16Array | null = null;
  let fileBox: CellBox[] = [];
  let areaBox: (CellBox | null)[] = [];
  /** Each file read so far: its last mark, and the slice of the pass it was last read in. */
  const reading = new Map<string, { mark: FileMark; slice: number }>();
  const sketched = new Set<string>();
  const surveyed = new Set<string>();
  let slices = 0;
  /** Marks that are due but not drawn yet, because the land or idle time is not available yet. */
  const marksDue: Stroke[] = [];
  let drawingMarks = false;

  /** Queues the `asked` mark for each area with a request in flight, once per area. */
  function asked(areas: readonly string[]): void {
    const now = performance.now();
    areaMarks.add(
      areas
        .filter((a) => !sketched.has(a) && (sketched.add(a), true))
        .map((path) => ({ of: "area" as const, path, mark: "asked" as const })),
      now,
    );
    pace();
  }

  /**
   * Queues marks for the files and areas one understanding slice read. A file's first reading is marked `links`, a later
   * one `quality`, and the next `closer`. A slice rereads what the slice before it held, so a reading counts as new only
   * two or more slices after the file's last one. An area is marked `surveyed` once the folder pass reaches it.
   */
  function read(files: readonly string[], areas: readonly string[]): void {
    slices++;
    const now = performance.now();
    const marks: Stroke[] = [];
    for (const path of files) {
      const r = reading.get(path);
      if (r === undefined) {
        reading.set(path, { mark: "links", slice: slices });
        marks.push({ of: "file", path, mark: "links" });
        continue;
      }
      const next = nextFileMark(r.mark);
      if (next !== null && slices - r.slice >= 2) {
        r.mark = next;
        marks.push({ of: "file", path, mark: next });
      }
      r.slice = slices;
    }
    fileMarks.add(marks, now);
    areaMarks.add(
      areas
        .filter((a) => !surveyed.has(a) && (surveyed.add(a), true))
        .map((path) => ({
          of: "area" as const,
          path,
          mark: "surveyed" as const,
        })),
      now,
    );
    pace();
  }

  /**
   * Queues one more mark over each file and area whose forms Jev chose or whose composing it finished after the pass,
   * so the sheet keeps changing until the world is built.
   */
  function markComposed(chosenSettled: Settled, composed: Settled): void {
    const now = performance.now();
    const strokes = [
      ...settledStrokes("chosen", chosenSettled),
      ...settledStrokes("composed", composed),
    ];
    fileMarks.add(
      strokes.filter((x) => x.of === "file"),
      now,
    );
    areaMarks.add(
      strokes.filter((x) => x.of === "area"),
      now,
    );
    pace();
  }

  /** Queues a due mark to draw in idle time once the land exists. */
  function drawMark(stroke: Stroke): void {
    marksDue.push(stroke);
    drawMarksDue();
  }
  function drawMarksDue(): void {
    const l = land;
    if (
      l === null ||
      fileOf === null ||
      drawingMarks ||
      marksDue.length === 0
    ) {
      return;
    }
    drawingMarks = true;
    laying++;
    work(
      (function* (): Generator<void> {
        for (
          let stroke = marksDue.shift();
          stroke !== undefined;
          stroke = marksDue.shift()
        ) {
          yield* shade(l, stroke);
          yield;
        }
        drawingMarks = false;
        laying--;
        washedIfDone();
      })(),
    );
  }

  /** Device pixels a cell of the land takes on the sheet. */
  const cellPx = (l: Land): number => (CELL * l.device) / (l.reach * 2);

  /**
   * Draws one mark: the stage's graphite hatching over exactly the area's or file's cells, softened at the edge like the
   * cells. It goes into `pencil` for later washes and fades in over the sheet, except where a wash already lies.
   */
  function resolveStrokeTarget(
    l: Land,
    stroke: Stroke,
  ): {
    readonly index: number;
    readonly box: CellBox;
    readonly owner: Int16Array;
  } | null {
    if (fileOf === null) return null;
    if (stroke.of === "area") {
      const index = l.paths.indexOf(stroke.path);
      const box = index < 0 ? null : areaBox[index];
      if (box === null || box === undefined) return null;
      return { index, box, owner: l.nearest };
    }
    const index = fileIndex.get(stroke.path) ?? -1;
    const box = index < 0 ? undefined : fileBox[index];
    if (box === undefined) return null;
    return { index, box, owner: fileOf };
  }

  function* shade(l: Land, stroke: Stroke): Generator<void> {
    const target = resolveStrokeTarget(l, stroke);
    if (target === null) return;
    const { index, box, owner } = target;
    // The cells, one pixel each, with a one-cell margin so the softened edge is complete.
    const [i0, j0] = [Math.max(0, box[0] - 1), Math.max(0, box[1] - 1)];
    const [i1, j1] = [
      Math.min(l.n - 1, box[2] + 1),
      Math.min(l.n - 1, box[3] + 1),
    ];
    const [cw, ch] = [i1 - i0 + 1, j1 - j0 + 1];
    const cells = rasterizeOwnerCells(owner, l.n, index, i0, j0, i1, j1);
    yield;
    // The hatching, in the device pixels the cells cover.
    const px = cellPx(l);
    const rx = Math.floor(i0 * px);
    const ry = Math.floor(j0 * px);
    const rw = Math.min(l.device, Math.ceil((i1 + 1) * px)) - rx;
    const rh = Math.min(l.device, Math.ceil((j1 + 1) * px)) - ry;
    if (rw <= 0 || rh <= 0) return;
    const tex = document.createElement("canvas");
    tex.width = rw;
    tex.height = rh;
    const t = tex.getContext("2d") as CanvasRenderingContext2D;
    drawHatchingLines(t, rw, rh, stroke, l.device / side);
    // Clips the hatching to its own cells, softened at their edge as a cell's wash is.
    t.globalCompositeOperation = "destination-in";
    t.imageSmoothingEnabled = true;
    t.imageSmoothingQuality = "high";
    t.drawImage(
      cells,
      0,
      0,
      cw,
      ch,
      i0 * px - rx,
      j0 * px - ry,
      cw * px,
      ch * px,
    );
    // Clips it to the paper's ragged square edge with the wash's mask, so it never stops short at a rounded rim.
    const f = l.fade.width / l.device;
    t.drawImage(l.fade, rx * f, ry * f, rw * f, rh * f, 0, 0, rw, rh);
    yield;
    pencilCtx.drawImage(tex, rx, ry);
    // Fades in over the sheet, minus where a wash already lies, then is copied into the sheet below.
    t.globalCompositeOperation = "destination-out";
    t.drawImage(
      l.under.canvas,
      i0,
      j0,
      cw,
      ch,
      i0 * px - rx,
      j0 * px - ry,
      cw * px,
      ch * px,
    );
    tex.className = "wait-layer";
    tex.style.left = `${(rx / l.device) * 100}%`;
    tex.style.top = `${(ry / l.device) * 100}%`;
    tex.style.width = `${(rw / l.device) * 100}%`;
    tex.style.height = `${(rh / l.device) * 100}%`;
    tex.style.transitionDuration = `${PENCIL.ms}ms`;
    layers.append(tex);
    showing++;
    show(tex);
    window.setTimeout(() => {
      groundCtx.drawImage(tex, rx, ry);
      tex.remove();
      showing--;
      washedIfDone();
    }, PENCIL.ms + 150);
  }

  /** Computes each cell's file, the one in the cell's area whose vitality weighs most there, and each file's and area's cell box. */
  function* fileCells(l: Land, patches: readonly FilePatch[]): Generator<void> {
    const n = l.n;
    const of = new Int16Array(n * n).fill(-1);
    const best = new Float32Array(n * n);
    const center = (i: number): number => -l.reach + (i + 0.5) * CELL;
    for (const [q, p] of patches.entries()) {
      const k = l.paths.indexOf(p.area);
      const f = { x: p.x, z: p.z, reach: p.radius, size: p.radius * p.radius };
      const r = p.radius + STYLE.spread * 4;
      const [i0, i1] = [
        Math.max(0, Math.floor((p.x - r + l.reach) / CELL)),
        Math.min(n - 1, Math.floor((p.x + r + l.reach) / CELL)),
      ];
      const [j0, j1] = [
        Math.max(0, Math.floor((p.z - r + l.reach) / CELL)),
        Math.min(n - 1, Math.floor((p.z + r + l.reach) / CELL)),
      ];
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const c = j * n + i;
          if (l.nearest[c] !== k) continue;
          const w = healthWeight(f, center(i), center(j), STYLE.spread);
          if (w > (best[c] as number)) [best[c], of[c]] = [w, q];
        }
      }
      if (q % 24 === 23) yield;
    }
    const { boxes, areas } = yield* collectCellBoxes(
      n,
      of,
      l.nearest,
      l.paths.length,
    );
    fileIndex = new Map(patches.map((p, q) => [p.path, q]));
    fileBox = boxes;
    areaBox = areas;
    fileOf = of;
  }

  // ---------- the land is divided ----------
  function divide(
    size: number,
    landAspect: number | undefined,
    outlines: readonly Outline[],
    patches: readonly FilePatch[],
    lots: readonly LotPlace[],
  ): void {
    const reach = size / 2 + MARGIN;
    if (began.judged === undefined) {
      began.judged = performance.now();
      const seedMs = Math.max(
        SEED.ms[0],
        Math.min(SEED.ms[1], (began.judged - created) * SEED.factor),
      );
      for (const q of [thingMarks, reliefLayers, treeBatches]) q.expect(seedMs);
      // Jev's queues keep their own long spread until everything is judged (`baking`), since Jev answers slowly.
      judgedSeedMs = seedMs;
    }
    // The sheet opened in the expected land aspect. A land with a different aspect reshapes it.
    const shape = Math.max(1, reach / (size / 2 / (landAspect ?? 1) + MARGIN));
    sheetEl.style.setProperty("--aspect", shape.toFixed(4));
    // A chosen card flips over to the bare paper the map is drawn on, and then `divide` runs again.
    if (chosen !== null) {
      const front = chosen;
      chosen = null;
      layPaper(reach);
      void turnOver(front).then(() =>
        divide(size, landAspect, outlines, patches, lots),
      );
      return;
    }
    layPaper(reach);
    ink.setAttribute(
      "viewBox",
      `${-reach} ${-reach} ${reach * 2} ${reach * 2}`,
    );
    let rim = "";
    rimPoints(
      { size, ...(landAspect === undefined ? {} : { aspect: landAspect }) },
      3,
    ).forEach(
      ([x, z], q) =>
        (rim += `${q === 0 ? "M" : "L"}${x.toFixed(1)} ${z.toFixed(1)}`),
    );
    rim += "Z";
    ink.innerHTML = `<defs><clipPath id="wait-land"><path d="${rim}"/></clipPath></defs><g clip-path="url(#wait-land)"></g>`;
    const pens = ink.lastElementChild as SVGGElement;
    const perPixel = (reach * 2) / side;

    ready = new Promise((resolve) =>
      work(
        (function* (): Generator<void> {
          // The outlines follow the lattice they were traced on, one point per meter. `easeRing` smooths them and `thin`
          // keeps every other point, which is still finer than a sheet pixel.
          const eased: (readonly (readonly number[])[])[] = [];
          // Each area's border as the field map draws it, never along the land's own edge.
          const borders: string[] = [];
          const edge = {
            size,
            ...(landAspect === undefined ? {} : { aspect: landAspect }),
          };
          for (const [i, o] of outlines.entries()) {
            eased.push(o.rings.map((r) => thin(easeRing(r))));
            borders.push(borderPath(o.rings, edge));
            if (i % 4 === 3) yield;
          }
          // Borders are drawn shallowest area first, then from the center outward, clipped to the land as the field map's
          // hedgerows are.
          const order = outlineOrder(outlines, eased);
          const lines = yield* buildBorderLines(order, borders, perPixel);
          pens.append(...lines);
          show(sheetEl);
          yield;

          // Each cell's area from the traced outlines (`nameLand`, which the field map also uses for its names), and outside
          // the areas the nearest one, as the field map samples the land.
          const named = yield* nameLand(
            outlines,
            size,
            reach,
            lots,
            landAspect,
          );
          const { at, n } = named;
          const nearest = nearestAreas(at, n);
          yield;
          const fade = yield* fadeMask(STYLE, landAspect ?? 1);
          const paths = outlines.map((o) => o.path);
          const health = yield* settlingHealth(
            { n, cell: CELL, reach, nearest, areas: paths },
            patches.map((p) => ({
              path: p.path,
              area: p.area,
              x: p.x,
              z: p.z,
              reach: p.radius,
              size: p.radius * p.radius,
            })),
            STYLE.spread,
          );
          const washes = yield* buildWashAreas(outlines, eased, reach);
          const under = document.createElement("canvas");
          under.width = under.height = n;
          // Washes in the vitality received so far, while the hedgerows and names are prepared.
          land = {
            reach,
            ...(landAspect === undefined ? {} : { aspect: landAspect }),
            device,
            k: device / PAPER,
            n,
            paths,
            lands: paths.map((p) => landWash(STYLE, p)),
            nearest,
            washes,
            fade,
            health,
            under: under.getContext("2d") as CanvasRenderingContext2D,
            names: null,
          };
          settle({});
          yield;
          // Computes each cell's file for the pencil, then draws the marks that arrived before it.
          yield* fileCells(land, patches);
          drawMarksDue();
          yield;

          // The hedgerow under each border is a soft green band that fades in with the pen lines. It is soft enough to paint
          // at the sheet's CSS pixel size, one border per step.
          yield* paintHedges(hedges, side, reach, rim, order, borders);
          show(hedges);
          yield;

          // Places every name once, as the field map places them on a sheet of this size, so a name lettered later never
          // moves an earlier one.
          land.names = yield* letterNames(named);
          names.add(
            [...land.names.keys()].filter((p) => namesWaiting.has(p)),
            performance.now(),
          );
          namesWaiting.clear();
          for (const thing of marksWaiting.splice(0)) mark(thing);
          pace();
          if (bakedWaiting !== null) relief(bakedWaiting);
          resolve();
        })(),
      ),
    );
  }

  /**
   * Letters each area's name on its own hidden canvas at the place `placeNames` gives it, the same place as on the field
   * map. Every name is placed, none overlaps another, and each avoids the marks to come and the compass corner.
   */
  function* letterNames(
    named: NameLand,
  ): Generator<void, Map<string, HTMLElement>> {
    const out = new Map<string, HTMLElement>();
    const placing = yield* placeNames(
      named,
      side,
      canvasMeasure(
        document
          .createElement("canvas")
          .getContext("2d") as CanvasRenderingContext2D,
      ),
    );
    const zoom = side / (named.reach * 2);
    // On a sheet smaller than the names were placed for, the names shrink, as on the field map.
    const shrink = Math.min(1, zoom / placing.scale);
    for (const p of placing.places) {
      // The name is lettered level on its canvas, and its wrapper rotates it to run along the area.
      const pad = 6;
      const w = p.halfW * 2 + pad * 2;
      const h = p.top + 12 + pad * 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(w * dpr);
      canvas.height = Math.ceil(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const c = canvas.getContext("2d") as CanvasRenderingContext2D;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      letterName(
        c,
        { ...p.label, angle: 0 },
        w / 2,
        p.top + pad,
        p.size,
        STYLE,
      );
      const el = document.createElement("div");
      el.className = "wait-name";
      el.style.left = placed((p.x + named.reach) * zoom, -w / 2);
      el.style.top = placed((p.z + named.reach) * zoom, -p.top - pad);
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      el.style.transformOrigin = `${w / 2}px ${p.top + pad}px`;
      el.style.transform = `rotate(${p.label.angle.toFixed(4)}rad)${shrink < 1 ? ` scale(${shrink.toFixed(4)})` : ""}`;
      const slide = document.createElement("div");
      slide.className = "wait-reveal";
      slide.append(canvas);
      el.append(slide);
      out.set(p.label.area.path, el);
      yield;
    }
    return out;
  }

  // ---------- each file's vitality, as it settles ----------
  /** Vitality received and not yet applied to the cells. */
  const healthIn: Record<string, number> = {};
  /** Whether a job is consuming `healthIn`, and how many jobs are still drawing marks or washes. */
  let settling = false;
  let laying = 0;
  function settle(vitality: Readonly<Record<string, number>>): void {
    Object.assign(healthIn, vitality);
    if (land === null || settling) return;
    settling = true;
    laying++;
    work(settleIn(land));
  }

  /** Applies received vitality to the cells, 12 files per step, then paints the cells it touched. */
  function* settleIn(l: Land): Generator<void> {
    let cells: CellBox | null = null;
    const grounds: string[] = [];
    for (;;) {
      const files = Object.entries(healthIn).slice(0, 12);
      if (files.length === 0) break;
      for (const [path] of files) delete healthIn[path];
      const settled = l.health.settle(Object.fromEntries(files));
      cells = mergeCellBox(cells, settled.cells);
      for (const path of settled.grounds) {
        grounds.push(path);
        const i = l.paths.indexOf(path);
        const g = l.health.ground(path);
        if (i < 0 || g === undefined) continue;
        const shown = shownVitality(g);
        l.washes[i] = {
          ...(l.washes[i] as WashArea),
          pool: healthColor(
            STYLE,
            l.lands[i] as [number, number, number],
            shown,
          ),
          dry: dryness(shown),
        };
      }
      yield;
    }
    // Vitality that arrives from here on starts another job.
    settling = false;
    if (cells !== null) {
      // Writes the touched cells' colors and settled paint, 32 rows per step.
      yield* paintUnderCells(l, cells);
      yield* paintLayer(l, cells);
    }
    for (const path of grounds) {
      washedAreas.add(path);
      if (namesHeld.delete(path)) letterNow(path);
    }
    laying--;
    washedIfDone();
  }

  /** Resolves once every change requested so far has been painted and faded in. */
  const washed: (() => void)[] = [];
  const quiet = (): boolean =>
    showing === 0 && laying === 0 && Object.keys(healthIn).length === 0;
  const allWashed = (): Promise<void> =>
    quiet()
      ? Promise.resolve()
      : new Promise((resolve) => washed.push(resolve));
  const washedIfDone = (): void => {
    if (quiet()) for (const resolve of washed.splice(0)) resolve();
  };

  /**
   * Paints one change as an opaque layer of paper and wash over the region it touches, as the field map paints them.
   * The layer fades in over the sheet and is then copied into the sheet below.
   */
  function* paintLayer(l: Land, cells: CellBox): Generator<void> {
    const scale = PAPER / (l.reach * 2);
    const x0 = Math.max(0, cells[0] * CELL * scale - AROUND);
    const y0 = Math.max(0, cells[1] * CELL * scale - AROUND);
    const x1 = Math.min(PAPER, (cells[2] + 1) * CELL * scale + AROUND);
    const y1 = Math.min(PAPER, (cells[3] + 1) * CELL * scale + AROUND);
    const rx = Math.floor(x0 * l.k);
    const ry = Math.floor(y0 * l.k);
    const rw = Math.min(l.device, Math.ceil(x1 * l.k)) - rx;
    const rh = Math.min(l.device, Math.ceil(y1 * l.k)) - ry;
    // The wash is laid a little wider than the layer, so its bleed at the layer's edge matches what lies beside it.
    const bleed = Math.ceil(STYLE.bleedPx * l.k * 3);
    const scratch = document.createElement("canvas");
    scratch.width = rw + bleed * 2;
    scratch.height = rh + bleed * 2;
    const s = scratch.getContext("2d") as CanvasRenderingContext2D;
    s.setTransform(l.k, 0, 0, l.k, bleed - rx, bleed - ry);
    // Snapshots the areas' rims as this change starts. An area that settles during painting gets its own layer later.
    const sheet: WashSheet = {
      reach: l.reach,
      half: l.reach - MARGIN,
      ...(l.aspect === undefined ? {} : { aspect: l.aspect }),
      n: l.n,
      cell: CELL,
      nearest: l.nearest,
      areas: [...l.washes],
      fade: l.fade,
    };
    yield* layWash(s, l.under.canvas, sheet, STYLE, [
      x0 - bleed / l.k,
      y0 - bleed / l.k,
      x1 + bleed / l.k,
      y1 + bleed / l.k,
    ]);
    const layer = document.createElement("canvas");
    layer.width = rw;
    layer.height = rh;
    const c = layer.getContext("2d") as CanvasRenderingContext2D;
    c.drawImage(paper, rx, ry, rw, rh, 0, 0, rw, rh);
    // Keeps the pencil where the wash does not paint, and removes it in proportion to the wash's paint.
    const graphite = document.createElement("canvas");
    graphite.width = rw;
    graphite.height = rh;
    const g = graphite.getContext("2d") as CanvasRenderingContext2D;
    g.drawImage(pencil, rx, ry, rw, rh, 0, 0, rw, rh);
    g.globalCompositeOperation = "destination-out";
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    const px = cellPx(l);
    g.drawImage(
      l.under.canvas,
      rx / px,
      ry / px,
      rw / px,
      rh / px,
      0,
      0,
      rw,
      rh,
    );
    c.drawImage(graphite, 0, 0);
    yield* floatWash(c, scratch, -bleed, -bleed, STYLE, l.k);
    layer.className = "wait-layer";
    layer.style.left = `${(rx / l.device) * 100}%`;
    layer.style.top = `${(ry / l.device) * 100}%`;
    layer.style.width = `${(rw / l.device) * 100}%`;
    layer.style.height = `${(rh / l.device) * 100}%`;
    layers.append(layer);
    showing++;
    show(layer);
    window.setTimeout(() => {
      groundCtx.drawImage(layer, rx, ry);
      layer.remove();
      showing--;
      washedIfDone();
    }, PACE.washMs + 150);
  }

  // ---------- names, as each area settles ----------
  /** The names asked for so far, areas whose wash has landed, and names waiting for their area's wash. */
  const lettering = new Set<string>();
  const washedAreas = new Set<string>();
  const namesHeld = new Set<string>();
  let allAreasWashed = false;
  /** Queues an area's name once its last answer is in, at the names' pace. */
  function letter(path: string): void {
    if (lettering.has(path)) return;
    lettering.add(path);
    names.add([path], performance.now());
    pace();
  }
  function letterNow(path: string): void {
    if (land?.names === null || land?.names === undefined) {
      namesWaiting.add(path);
      return;
    }
    if (!allAreasWashed && !washedAreas.has(path)) {
      namesHeld.add(path);
      return;
    }
    const el = land.names.get(path);
    if (el === undefined || el.dataset.due !== undefined) return;
    el.dataset.due = "";
    namesEl.append(el);
    show(el);
  }

  // ---------- marks, as each building's and landmark's build is made ----------
  /** Queues a made thing's mark. Marks wait for the land, which gives the sheet its scale. */
  function mark(thing: WaitMark): void {
    if (land === null) {
      marksWaiting.push(thing);
      return;
    }
    enter("made");
    thingMarks.add([thing], performance.now());
    pace();
  }

  /** Draws one thing's mark, which slides up from its base once it is drawn. */
  function drawThingMark(m: WaitMark): void {
    const l = land;
    if (l === null) return;
    const zoom = side / (l.reach * 2);
    const s = markScale(zoom, 1);
    const vitality = shownVitality(m.vitality);
    work(
      (function* (): Generator<void> {
        // Draws the mark on its own canvas around its base point, sized for the tallest mark the map draws, then crops it.
        const fx = 90 * s;
        const fy = 125 * s;
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(180 * s * dpr);
        canvas.height = Math.ceil(170 * s * dpr);
        const c = canvas.getContext("2d") as CanvasRenderingContext2D;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        const [bx0, by0, bx1, by1] =
          m.as === "building"
            ? stampBuilding(c, fx, fy, s, m, vitality, m.name)
            : stampLandmark(c, fx, fy, s, m, vitality, m.name);
        const cx = Math.max(0, Math.floor(bx0 * dpr));
        const cy = Math.max(0, Math.floor(by0 * dpr));
        const crop = document.createElement("canvas");
        crop.width = Math.max(
          1,
          Math.min(canvas.width, Math.ceil(bx1 * dpr)) - cx,
        );
        crop.height = Math.max(
          1,
          Math.min(canvas.height, Math.ceil(by1 * dpr)) - cy,
        );
        (crop.getContext("2d") as CanvasRenderingContext2D).drawImage(
          canvas,
          cx,
          cy,
          crop.width,
          crop.height,
          0,
          0,
          crop.width,
          crop.height,
        );
        crop.style.width = `${crop.width / dpr}px`;
        crop.style.height = `${crop.height / dpr}px`;
        const el = document.createElement("div");
        el.className = "wait-mark";
        el.style.left = placed((m.x + l.reach) * zoom, cx / dpr - fx);
        el.style.top = placed((m.z + l.reach) * zoom, cy / dpr - fy);
        el.style.width = crop.style.width;
        el.style.height = crop.style.height;
        const slide = document.createElement("div");
        slide.className = "wait-reveal";
        slide.append(crop);
        el.append(slide);
        marksEl.append(el);
        show(el);
        yield;
      })(),
    );
  }

  // ---------- the relief, once the world is built ----------
  function relief(baked: BakedWorld): void {
    const l = land;
    if (l === null) {
      bakedWaiting = baked;
      return;
    }
    enter("baked");
    pace();
    void (async (): Promise<void> => {
      const zoom = side / (l.reach * 2);
      const sx = (x: number): number => (x + l.reach) * zoom;
      // Starts the pen lines for rivers and trails at once, while the relief is painted off screen.
      const pens = penLines(l, baked, zoom);
      const pensDone = wait(pens.ms);
      layers.append(pens.svg);
      show(pens.svg);
      // The trees are drawn over the relief and the pen lines, on a layer of their own that stays until the paper folds.
      const trees = document.createElement("canvas");
      trees.width = trees.height = l.device;
      trees.className = "wait-layer";
      trees.style.inset = "0";
      trees.style.width = trees.style.height = "100%";
      const treesCtx = trees.getContext("2d") as CanvasRenderingContext2D;
      treesCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      layers.append(trees);
      show(trees);
      wooded = { baked, ctx: treesCtx, at: sx, zoom };
      for (const builds of woodsWaiting.splice(0)) woods(builds);
      // Waits for every stroke and wash, so the relief is painted over the final washes.
      await allPaced();
      await allWashed();
      allAreasWashed = true;
      for (const path of namesHeld) letterNow(path);
      namesHeld.clear();
      const sheetOf = (from: CanvasImageSource): CanvasRenderingContext2D => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = l.device;
        const c = canvas.getContext("2d") as CanvasRenderingContext2D;
        c.drawImage(from, 0, 0);
        return c;
      };
      // Fades in the relief over each area's own ground, from the center outward and under the pen lines. Each area's
      // layer is queued as soon as it is cut and fades in at the relief's pace.
      const washes: HTMLCanvasElement[] = [];
      let cut = false;
      const laid = deferred();
      layRelief = (layer): void => {
        washes.push(layer);
        layer.style.transitionDuration = `${PACE.reliefMs}ms`;
        layers.insertBefore(layer, pens.svg);
        show(layer);
        if (cut && reliefLayers.size === 0) laid.resolve();
      };
      const whole = await new Promise<HTMLCanvasElement>((resolve) =>
        work(
          (function* (): Generator<void> {
            // `lands` holds what fades in over the areas: hills, ponds, contours and the understory. `fullSheet` is the relief
            // as the field map draws it under its trees, rivers and trails included, which replaces the layers once they are
            // all in.
            const lands = sheetOf(ground);
            const contours = yield* paintRelief(
              lands,
              baked.terrain,
              STYLE,
              l.reach,
              l.device,
            );
            const fullSheet = sheetOf(lands.canvas);
            fullSheet.setTransform(dpr, 0, 0, dpr, 0, 0);
            drawRivers(fullSheet, baked.terrain.streams, sx, sx, zoom);
            yield;
            for (const c of [lands, fullSheet]) {
              c.setTransform(
                dpr * zoom,
                0,
                0,
                dpr * zoom,
                dpr * (side / 2),
                dpr * (side / 2),
              );
              strokeContours(c, contours, zoom, STYLE);
              c.setTransform(dpr, 0, 0, dpr, 0, 0);
              yield;
            }
            drawTrails(fullSheet, baked.ways, sx, sx, zoom, 1, STYLE);
            for (const c of [lands, fullSheet]) {
              yield* drawingPlants(
                c,
                { trees: [], understory: baked.understory },
                sx,
                sx,
                zoom,
                1,
                () => true,
                STEP_MS,
              );
            }
            yield;
            yield* reliefWashes(l, lands.canvas, queueRelief);
            cut = true;
            if (reliefLayers.size === 0) laid.resolve();
            resolve(fullSheet.canvas);
          })(),
        ),
      );
      await Promise.all([
        laid.promise.then(() => wait(PACE.reliefMs)),
        pensDone,
      ]);
      // Copies the field map's full drawing into the sheet in the same frame that removes the layers. It differs from them
      // only where a line crosses the understory.
      groundCtx.drawImage(whole, 0, 0);
      for (const layer of [...washes, pens.svg]) layer.remove();
    })();
  }

  // ---------- the trees, as each build is ready to show ----------
  /** The built world and the layer its trees are drawn on, once the relief has begun. */
  let wooded: {
    readonly baked: BakedWorld;
    readonly ctx: CanvasRenderingContext2D;
    readonly at: (v: number) => number;
    readonly zoom: number;
  } | null = null;
  const woodsWaiting: (readonly PlantMark[])[] = [];
  /**
   * Queues every tree of `builds`, in batches that each scatter over the whole land, so a kind of tree appears across
   * the sheet at once rather than sweeping down it.
   */
  function woods(builds: readonly PlantMark[]): void {
    if (wooded === null) {
      woodsWaiting.push(builds);
      return;
    }
    const of = new Set(builds);
    const trees = wooded.baked.trees.filter((t) => of.has(t.build));
    if (trees.length === 0) return;
    enter("woods");
    const batches: BakedPlant[][] = Array.from(
      { length: Math.min(TREE_BATCHES, trees.length) },
      () => [],
    );
    trees.forEach((t, k) => batches[k % batches.length]?.push(t));
    treeBatches.add(batches, performance.now());
    pace();
  }

  function drawTrees(batch: readonly BakedPlant[]): void {
    const w = wooded;
    if (w === null) return;
    work(
      drawingPlants(
        w.ctx,
        { trees: batch, understory: [] },
        w.at,
        w.at,
        w.zoom,
        1,
        () => true,
        STEP_MS,
      ),
    );
  }

  /**
   * Cuts the relief into one layer per area's own ground, feathered a little past it so neighboring layers overlap
   * softly. Hands each layer to `lay` as it is cut, nearest the center first.
   * Every pixel is fully inside one area's layer, so once all are in, the sheet shows the relief exactly.
   */
  function* reliefWashes(
    l: Land,
    from: HTMLCanvasElement,
    lay: (layer: HTMLCanvasElement) => void,
  ): Generator<void> {
    const { n, nearest } = l;
    const px = cellPx(l);
    const boxes = collectAreaBoxes(nearest, n);
    yield;
    const pad = Math.ceil(FEATHER.reach + FEATHER.soft * 3);
    const order = [...boxes].toSorted(
      ([, a], [, b]) =>
        Math.hypot(a.x / a.m - n / 2, a.z / a.m - n / 2) -
        Math.hypot(b.x / b.m - n / 2, b.z / b.m - n / 2),
    );
    for (const [a, b] of order) {
      const [i0, j0, i1, j1] = [
        Math.max(0, b.i0 - pad),
        Math.max(0, b.j0 - pad),
        Math.min(n - 1, b.i1 + pad),
        Math.min(n - 1, b.j1 + pad),
      ];
      const [cols, rows] = [i1 - i0 + 1, j1 - j0 + 1];
      // The area's own cells, and the same cells grown by `FEATHER.reach`, one pixel per cell.
      const { own, reached } = buildAreaMasks(nearest, n, a, i0, j0, i1, j1);
      // Blurs the grown cells into a feather at one pixel per cell, where a blur is cheap, and keeps the own cells sharp.
      const [cells, soft] = [
        document.createElement("canvas"),
        document.createElement("canvas"),
      ];
      cells.width = soft.width = cols;
      cells.height = soft.height = rows;
      (cells.getContext("2d") as CanvasRenderingContext2D).putImageData(
        reached,
        0,
        0,
      );
      const sc = soft.getContext("2d") as CanvasRenderingContext2D;
      sc.filter = `blur(${FEATHER.soft}px)`;
      sc.drawImage(cells, 0, 0);
      (cells.getContext("2d") as CanvasRenderingContext2D).putImageData(
        own,
        0,
        0,
      );
      // Aligns the layer to whole sheet pixels so it lands exactly. It draws the smooth feather, the sharp own cells over
      // it, then the relief clipped to both.
      const [x0, y0] = [Math.floor(i0 * px), Math.floor(j0 * px)];
      const [x1, y1] = [
        Math.min(l.device, Math.ceil((i1 + 1) * px)),
        Math.min(l.device, Math.ceil((j1 + 1) * px)),
      ];
      const layer = document.createElement("canvas");
      layer.width = x1 - x0;
      layer.height = y1 - y0;
      const c = layer.getContext("2d") as CanvasRenderingContext2D;
      const [ox, oy, w, h] = [i0 * px - x0, j0 * px - y0, cols * px, rows * px];
      c.drawImage(soft, ox, oy, w, h);
      c.imageSmoothingEnabled = false;
      c.drawImage(cells, ox, oy, w, h);
      c.globalCompositeOperation = "source-in";
      c.drawImage(
        from,
        x0,
        y0,
        layer.width,
        layer.height,
        0,
        0,
        layer.width,
        layer.height,
      );
      layer.className = "wait-layer";
      layer.style.left = `${(x0 / l.device) * 100}%`;
      layer.style.top = `${(y0 / l.device) * 100}%`;
      layer.style.width = `${(layer.width / l.device) * 100}%`;
      layer.style.height = `${(layer.height / l.device) * 100}%`;
      lay(layer);
      yield;
    }
  }

  /**
   * Builds the pen lines over the relief. Each river draws from source to mouth in the field map's wash, edge and water
   * strokes, longest first. Each trail then draws along its course in dots. Returns the SVG and the total duration.
   */
  function penLines(
    l: Land,
    baked: BakedWorld,
    zoom: number,
  ): { readonly svg: SVGSVGElement; readonly ms: number } {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("class", "wait-pens");
    svg.setAttribute(
      "viewBox",
      `${-l.reach} ${-l.reach} ${l.reach * 2} ${l.reach * 2}`,
    );
    /** Returns how long the pen takes over a line, from its length on the sheet, within `timing.ms`. */
    const timed = (
      points: readonly (readonly [number, number])[],
      timing: {
        readonly pxPerMs: number;
        readonly ms: readonly [number, number];
      },
    ): number => {
      let length = 0;
      for (let k = 1; k < points.length; k++) {
        length += Math.hypot(
          (points[k] as [number, number])[0] -
            (points[k - 1] as [number, number])[0],
          (points[k] as [number, number])[1] -
            (points[k - 1] as [number, number])[1],
        );
      }
      return Math.max(
        timing.ms[0],
        Math.min(timing.ms[1], (length * zoom) / timing.pxPerMs),
      );
    };
    const pen = (
      d: string,
      stroke: string,
      width: number,
      ms: number,
      delay: number,
      extra = "",
    ): string =>
      `<path class="pen" d="${d}" pathLength="1" stroke="${stroke}" stroke-width="${(width / zoom).toFixed(2)}" style="transition-duration:${Math.round(ms)}ms;transition-delay:${Math.round(delay)}ms"${extra}/>`;
    let end = 0;
    let html = "";
    // Rivers match `drawRivers`: the same course in the same stretches, with every river's wash first, then the edges,
    // then the water. Each river animates stretch by stretch.
    const streams = [...baked.terrain.streams]
      .filter((s) => s.stations.length > 1)
      .toSorted((a, b) => b.stations.length - a.stations.length);
    const riverLayers: string[] = ["", "", ""];
    streams.forEach((stream, q) => {
      const st = stream.stations;
      const ms = timed(
        st.map((s) => [s.x, s.z] as const),
        PACE.rivers,
      );
      const delay = PACE.rivers.startMs + q * PACE.rivers.gapMs;
      end = Math.max(end, delay + ms);
      const lengthOf = (part: typeof st): number =>
        part.reduce(
          (sum, s, k) =>
            k === 0
              ? 0
              : sum +
                Math.hypot(
                  s.x - (part[k - 1] as (typeof part)[number]).x,
                  s.z - (part[k - 1] as (typeof part)[number]).z,
                ),
          0,
        );
      const total = lengthOf(st) || 1;
      let done = 0;
      for (const stretch of riverStretches(st, zoom)) {
        const share = lengthOf(stretch.stations) / total;
        const d = riverCourse(stretch.stations, (x, z) => [x, z]);
        riverStrokes(stretch.width).forEach(
          (stroke, layer) =>
            (riverLayers[layer] += pen(
              d,
              stroke.color,
              stroke.width,
              ms * share,
              delay + ms * done,
            )),
        );
        done += share;
      }
    });
    html += riverLayers.join("");
    // Trails are dotted as `drawTrails` dots them, and revealed through a mask that a pen line draws along each.
    const stride = Math.max(2, Math.round(3 / zoom)) * 2;
    let dots = "";
    let reveal = "";
    baked.ways.forEach((trail, q) => {
      const p = trail.points;
      const points: [number, number][] = [];
      for (let k = 0; k < p.length; k += stride) {
        points.push([p[k] as number, p[k + 1] as number]);
      }
      if (points.length < 2) return;
      const d = points
        .map(
          ([x, z], k) =>
            `${k === 0 ? "M" : "L"}${x.toFixed(2)} ${z.toFixed(2)}`,
        )
        .join("");
      const width = 1.9 + trail.style.width * 0.35;
      const ms = timed(points, PACE.trails);
      const delay = PACE.trails.startMs + q * PACE.trails.gapMs;
      end = Math.max(end, delay + ms);
      dots += `<path d="${d}" fill="none" stroke="${STYLE.trail}" stroke-width="${(width / zoom).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${(0.1 / zoom).toFixed(2)} ${(5.5 / zoom).toFixed(2)}"/>`;
      reveal += pen(d, "#fff", width * 4, ms, delay);
    });
    const box = `x="${-l.reach}" y="${-l.reach}" width="${l.reach * 2}" height="${l.reach * 2}"`;
    svg.innerHTML = `<defs><mask id="wait-trails" maskUnits="userSpaceOnUse" ${box}>${reveal}</mask></defs>${html}<g mask="url(#wait-trails)">${dots}</g>`;
    return { svg, ms: end };
  }

  return {
    opening(o): void {
      if (o.stage === "land") {
        divide(o.size, o.aspect, o.areas, o.patches, o.lots);
      } else if (o.stage === "health") {
        washesDue.add(Object.entries(o.vitality), performance.now());
        pace();
      } else if (o.stage === "asking") {
        asked(o.asking);
        for (const path of o.settled) letter(path);
      } else if (o.stage === "understood") read(o.files, o.areas);
      else if (o.stage === "composed") markComposed(o.chosen, o.composed);
    },
    baking(health): void {
      // Everything is judged. Jev's long pauses are over, so what is left is spread over this device's own pace, and
      // speeds up when the first build is made.
      const now = performance.now();
      for (const q of pacers) q.expect(judgedSeedMs);
      washesDue.add(Object.entries(health), now);
      pace();
      // Every area is settled now, so every name not yet lettered is queued, the largest area's first.
      void ready.then(() => {
        for (const path of land?.names?.keys() ?? []) letter(path);
        pace();
      });
    },
    chosen: choose,
    face,
    mark,
    baked: relief,
    woods,
    night(n): void {
      veil.style.setProperty("--night", n.toFixed(2));
    },
    async lift(): Promise<void> {
      // The paper folds as soon as the world is ready to show. Unfinished drawing is dropped, so the wait never paints
      // under the world.
      folded = true;
      jobs.length = 0;
      window.clearTimeout(ticking);
      sheetEl.classList.add("folding");
      veil.classList.add("lifted");
      await wait(PACE.foldMs);
      // Removes the wait's elements, so nothing keeps animating or holding canvases.
      veil.replaceChildren();
    },
    sheet: () => sheetEl.getBoundingClientRect(),
  };
}
