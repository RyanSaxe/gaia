// Renders a live gouache brush study of a single unique world item on its own thread:
// `Alone.picture()` captures that exact item in the world's current light and region
// palette, and Gaia's brush engine (`arrive/hand/plan.ts` + `arrive/brush/sheet.ts`)
// paints it onto primed linen with smooth 60fps alla-prima tip-to-tail brushwork.

import {
  Alone,
  type CountryMap,
  type DryMap,
  type Lone,
  type StandingLamp,
  contextOf,
} from "@gaia/draw";
import { drawsFrom } from "@gaia/numbers";
import { Day } from "@gaia/palettes";
import type { Blend, Look, Stand } from "@gaia/pieces";
import { moonAt, sunAt } from "@gaia/sky";
import { groundOf } from "../../arrive/brush/ground.ts";
import { Notes } from "../../arrive/brush/notes.ts";
import { Sheet } from "../../arrive/brush/sheet.ts";
import { plan } from "../../arrive/hand/plan.ts";
import {
  type Color,
  STAGES,
  type Stage,
  type Stroke,
} from "../../arrive/hand/stroke.ts";
import {
  STUDY,
  type StagedStroke,
  frameFor,
  isBoxInFront,
  scheduleStudyStrokes,
  seenFromPortrait,
} from "./framing.ts";

/** Local sampled ground heights round one item, so `Alone`'s hidden ground matches the slope. */
export interface HeightPatch {
  readonly x0: number;
  readonly z0: number;
  readonly step: number;
  readonly size: number;
  readonly heights: Float32Array;
}

export type ToPortraitWorker =
  | {
      readonly type: "land";
      readonly dry: DryMap;
      readonly countries: CountryMap;
      readonly lamps: readonly StandingLamp[];
      readonly air: Blend;
    }
  | {
      readonly type: "paint";
      readonly id: number;
      readonly lone: Lone;
      readonly stand: Stand;
      readonly height: HeightPatch;
      readonly colors: Blend;
      readonly hour: number;
      readonly tint: Color;
      readonly calm: boolean;
    }
  | { readonly type: "cancel"; readonly id: number };

export type FromPortraitWorker =
  | {
      readonly type: "frame";
      readonly id: number;
      readonly bitmap: ImageBitmap;
      readonly isDone: boolean;
    }
  | { readonly type: "empty"; readonly id: number }
  | { readonly type: "failed"; readonly id: number; readonly reason: string };

const USUAL = 1984 * 1116;
const SEED = 11;
/** Run through `refined` (capped safely inside `Notes`'s 2600 ring buffer) for crisp gables, windows, beams and foliage. */
const MAX_STUDY_STROKES = 1850;
/** Longest single animation step (seconds) so a frame hiccup never teleports past visible brushwork. */
const MAX_FRAME_STEP_S = 0.045;
/** Maximum horizontal ratio of a yard relative to its subject before omitting peripheral yard sprawl. */
const MAX_YARD_SPAN_RATIO = 1.45;

/** Bilinear lookup inside a local height patch, supporting an optional studio yaw turn around `pivot`. */
function samplePatch(
  patch: HeightPatch | undefined,
  x: number,
  z: number,
  pivot?: readonly [number, number],
  unturn?: readonly [cos: number, sin: number],
): number {
  if (patch === undefined) return 0;
  let wx = x;
  let wz = z;
  if (pivot !== undefined && unturn !== undefined) {
    const dx = x - pivot[0];
    const dz = z - pivot[1];
    wx = pivot[0] + dx * unturn[0] - dz * unturn[1];
    wz = pivot[1] + dx * unturn[1] + dz * unturn[0];
  }
  const { x0, z0, step, size, heights } = patch;
  const gx = Math.max(0, Math.min(size - 1.001, (wx - x0) / step));
  const gz = Math.max(0, Math.min(size - 1.001, (wz - z0) / step));
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const at = (i: number, j: number): number => heights[j * size + i] as number;
  const a = at(ix, iz) * (1 - fx) + at(ix + 1, iz) * fx;
  const b = at(ix, iz + 1) * (1 - fx) + at(ix + 1, iz + 1) * fx;
  return a * (1 - fz) + b * fz;
}

/** Collects gouache study strokes tagged by painter stage through `refined`. */
function collectStudyStrokes(
  seen: ReturnType<typeof seenFromPortrait>,
): StagedStroke[] {
  const strokes: StagedStroke[] = [];
  let stage: Stage = "sketched";
  for (const step of plan(seen, { canvas: STUDY.canvas, isOver: false })) {
    if (step.is === "reached") {
      if (step.stage === "refined") break;
      stage = STAGES[STAGES.indexOf(step.stage) + 1] ?? "refined";
      continue;
    }
    strokes.push({ stroke: step.stroke, stage });
    if (strokes.length >= MAX_STUDY_STROKES) break;
  }
  return strokes;
}

/** Schedules the next animation tick at ~60fps inside a dedicated worker. */
function nextFrame(callback: (now: number) => void): number {
  if (typeof requestAnimationFrame === "function") {
    return requestAnimationFrame(callback);
  }
  return setTimeout(() => callback(performance.now()), 16) as unknown as number;
}

function cancelFrame(handle: number): void {
  if (typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(handle);
  } else {
    clearTimeout(handle);
  }
}

class PortraitStudio {
  #alone: Promise<Alone> | undefined;
  #sheetCanvas: OffscreenCanvas | undefined;
  #sheet: Promise<Sheet> | undefined;
  #patch: HeightPatch | undefined;
  #patchPivot: readonly [number, number] | undefined;
  #patchUnturn: readonly [number, number] | undefined;
  #currentId = 0;
  #rafHandle: number | undefined;

  setLand(message: Extract<ToPortraitWorker, { type: "land" }>): void {
    void this.#alone?.then((old) => old.drop());
    this.#alone = Alone.open(contextOf(new OffscreenCanvas(1, 1)), {
      heightAt: (x, z) =>
        samplePatch(this.#patch, x, z, this.#patchPivot, this.#patchUnturn),
      dry: message.dry,
      air: message.air,
      countries: message.countries,
      lamps: message.lamps,
    });
  }

  cancel(id: number): void {
    if (this.#currentId === id) {
      this.#currentId = 0;
      this.#stopAnimation();
    }
  }

  #stopAnimation(): void {
    if (this.#rafHandle !== undefined) {
      cancelFrame(this.#rafHandle);
      this.#rafHandle = undefined;
    }
  }

  async #readySheet(): Promise<{
    readonly sheet: Sheet;
    readonly canvas: OffscreenCanvas;
  }> {
    if (this.#sheet === undefined || this.#sheetCanvas === undefined) {
      const canvas = new OffscreenCanvas(
        STUDY.canvas.width,
        STUDY.canvas.height,
      );
      this.#sheetCanvas = canvas;
      this.#sheet = Sheet.open(canvas, () => {
        this.#sheet = undefined;
        this.#sheetCanvas = undefined;
      });
    }
    const sheet = await this.#sheet;
    sheet.size = { ...STUDY.canvas, density: 1 };
    return { sheet, canvas: this.#sheetCanvas };
  }

  async paint(
    order: Extract<ToPortraitWorker, { type: "paint" }>,
  ): Promise<void> {
    const { id, lone, stand, height, colors, hour, tint, calm } = order;
    this.#stopAnimation();
    this.#currentId = id;
    if (this.#alone === undefined) {
      this.#post({ type: "empty", id });
      return;
    }
    const [alone, { sheet, canvas }] = await Promise.all([
      this.#alone,
      this.#readySheet(),
    ]);
    if (this.#currentId !== id) return;

    // Immediately show the genuine woven primed-linen underwash so there is zero placeholder-to-canvas pop.
    const unit = Math.sqrt((STUDY.canvas.height * STUDY.canvas.width) / USUAL);
    const draw = drawsFrom(SEED);
    const prime = [...groundOf(STUDY.canvas, { unit, tint, draw })];
    if (!calm) {
      this.#layPrimeOnly(sheet, prime, tint);
      this.#sendBitmap(id, canvas, false);
    }

    const { subject, framed } = this.#prepareSubject(lone, stand, height, hour);
    const portrait = await alone.picture(subject, {
      eye: framed.eye,
      upright: framed.upright,
      near: framed.near,
      fine: STUDY.fine,
      width: STUDY.seen.width,
      height: STUDY.seen.height,
      moment: new Day(hour, { isPinned: true }),
      haze: 0.1,
      air: colors,
    });
    if (this.#currentId !== id) return;
    if (portrait === undefined) {
      this.#post({ type: "empty", id });
      return;
    }

    const seen = seenFromPortrait(portrait, STUDY.seen, {
      kind: lone.thing.kind,
      hour,
      colors,
      distance: framed.distance,
      horizon: framed.horizon,
    });
    const staged = collectStudyStrokes(seen);
    if (this.#currentId !== id) return;

    this.#renderStrokes(id, sheet, canvas, prime, staged, tint, calm);
  }

  /** Computes terrain-safe, sun-lit framing and optional compact yard attachment for `Alone`. */
  #prepareSubject(
    lone: Lone,
    stand: Stand,
    height: HeightPatch,
    hour: number,
  ): { readonly subject: Lone; readonly framed: ReturnType<typeof frameFor> } {
    const sun = sunAt(hour);
    const keyDir = sun[1] > 0.02 ? sun : moonAt(hour);
    const { yard: rawYard, ...withoutYard } = lone;

    this.#patch = height;
    this.#patchPivot = undefined;
    this.#patchUnturn = undefined;
    const baseFramed = frameFor(lone.thing, stand, STUDY.aspect, {
      heightAt: (x, z) => samplePatch(height, x, z),
      sunDir: keyDir,
    });
    const yard = this.#fittingYard(rawYard, lone.thing.look, baseFramed, stand);
    if (yard !== undefined) {
      return { subject: { ...withoutYard, stand, yard }, framed: baseFramed };
    }

    // Rotate strongly backlit standalone items toward warm 3/4 sunlight while counter-rotating terrain heights.
    const flat = Math.hypot(keyDir[0], keyDir[2]) || 1;
    const sunDot =
      (Math.sin(stand.yaw) * keyDir[0] + Math.cos(stand.yaw) * keyDir[2]) /
      flat;
    if (keyDir[1] <= 0.05 || sunDot >= 0.15) {
      return { subject: { ...withoutYard, stand }, framed: baseFramed };
    }
    const targetFrontYaw = Math.atan2(keyDir[0], keyDir[2]) - 0.52;
    const delta = targetFrontYaw - stand.yaw;
    const [cos, sin] = [Math.cos(delta), Math.sin(delta)];
    const litStand: Stand = {
      ...stand,
      yaw: targetFrontYaw,
      lean: [
        stand.lean[0] * cos + stand.lean[1] * sin,
        -stand.lean[0] * sin + stand.lean[1] * cos,
      ],
    };
    this.#patchPivot = [stand.at[0], stand.at[2]];
    this.#patchUnturn = [cos, sin];
    const litFramed = frameFor(lone.thing, litStand, STUDY.aspect, {
      heightAt: (x, z) =>
        samplePatch(height, x, z, this.#patchPivot, this.#patchUnturn),
      sunDir: keyDir,
    });
    return { subject: { ...withoutYard, stand: litStand }, framed: litFramed };
  }

  /** Keeps a yard only when all 8 of its corners clear the camera and it does not dwarf the hero subject. */
  #fittingYard(
    yard: { readonly look: Look } | undefined,
    thingLook: Pick<Look, "low" | "high">,
    framed: ReturnType<typeof frameFor>,
    stand: Stand,
  ): { readonly look: Look } | undefined {
    if (yard === undefined) return undefined;
    if (!isBoxInFront(yard.look, framed, 0.55)) return undefined;
    const subjectSpan = Math.max(
      1.5,
      Math.hypot(
        (thingLook.high[0] - thingLook.low[0]) * stand.scale,
        (thingLook.high[2] - thingLook.low[2]) * stand.scale,
      ),
    );
    const yardSpan = Math.hypot(
      yard.look.high[0] - yard.look.low[0],
      yard.look.high[2] - yard.look.low[2],
    );
    return yardSpan <= subjectSpan * MAX_YARD_SPAN_RATIO ? yard : undefined;
  }

  #layPrimeOnly(sheet: Sheet, prime: readonly Stroke[], tint: Color): void {
    sheet.stretch({ canvas: STUDY.canvas, onto: "linen", tint });
    if (prime.length > 0) {
      const notes = new Notes();
      prime.forEach((stroke, i) =>
        notes.add(stroke, { begins: i, ends: i + 1 }),
      );
      sheet.take(notes);
      sheet.lay([0, prime.length], 0, prime.length);
    }
    sheet.show();
  }

  #renderStrokes(
    id: number,
    sheet: Sheet,
    canvas: OffscreenCanvas,
    prime: readonly Stroke[],
    staged: readonly StagedStroke[],
    tint: Color,
    calm: boolean,
  ): void {
    sheet.stretch({ canvas: STUDY.canvas, onto: "linen", tint });
    const notes = new Notes();
    // Place primed linen wash in negative pre-roll time [-1, -0.01] so the live clock begins cleanly at 0.
    const primeCount = prime.length;
    prime.forEach((stroke, i) => {
      const t0 = -1 + (i / Math.max(1, primeCount)) * 0.85;
      const t1 = t0 + 0.08;
      notes.add(stroke, { begins: t0, ends: t1 });
    });

    const { timed, duration } = scheduleStudyStrokes(staged);
    for (const item of timed) {
      notes.add(item.stroke, { begins: item.begins, ends: item.ends });
    }
    sheet.take(notes);

    // Lay primed linen underwash first.
    if (primeCount > 0) sheet.lay([0, primeCount], -1.01, 0);

    if (calm || timed.length === 0 || duration <= 0) {
      if (timed.length > 0) {
        sheet.lay([primeCount, notes.count], 0, duration + 1e-3);
      }
      sheet.show();
      this.#sendBitmap(id, canvas, true);
      return;
    }

    let laidClock = 0;
    let lastNow = performance.now();
    const tick = (now: number): void => {
      this.#rafHandle = undefined;
      if (this.#currentId !== id) return;
      const dt = Math.max(
        1 / 120,
        Math.min(MAX_FRAME_STEP_S, (now - lastNow) / 1000),
      );
      lastNow = now;
      const nextClock = Math.min(duration, laidClock + dt);
      const [first, end] = notes.between(laidClock, nextClock, notes.count);
      const clampedFirst = Math.max(primeCount, first);
      if (end > clampedFirst) {
        sheet.lay([clampedFirst, end], laidClock, nextClock);
      }
      laidClock = nextClock;
      sheet.show();
      const isDone = laidClock >= duration - 1e-5;
      this.#sendBitmap(id, canvas, isDone);
      if (!isDone) {
        this.#rafHandle = nextFrame(tick);
      }
    };
    // Kick off the first gentle brushstrokes immediately without waiting a full frame.
    tick(lastNow + 16);
  }

  #sendBitmap(id: number, canvas: OffscreenCanvas, isDone: boolean): void {
    const bitmap = canvas.transferToImageBitmap();
    this.#post({ type: "frame", id, bitmap, isDone }, [bitmap]);
  }

  #post(message: FromPortraitWorker, transfer: Transferable[] = []): void {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage takes no target origin.
    self.postMessage(message, { transfer });
  }
}

const studio = new PortraitStudio();
self.addEventListener("message", ({ data }: MessageEvent<ToPortraitWorker>) => {
  if (data.type === "land") {
    studio.setLand(data);
    return;
  }
  if (data.type === "cancel") {
    studio.cancel(data.id);
    return;
  }
  studio.paint(data).catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error);
    const failed: FromPortraitWorker = { type: "failed", id: data.id, reason };
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage takes no target origin.
    self.postMessage(failed);
  });
});
