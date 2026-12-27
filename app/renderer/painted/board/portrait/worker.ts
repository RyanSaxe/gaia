// Renders a live gouache brush study of a single unique world item on its own thread:
// `Alone.picture()` captures that exact item in the world's current light and region
// palette, and Gaia's brush engine (`arrive/hand/plan.ts` + `arrive/brush/sheet.ts`)
// paints it onto primed linen.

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
import { groundOf } from "../../arrive/brush/ground.ts";
import { Notes } from "../../arrive/brush/notes.ts";
import { Sheet } from "../../arrive/brush/sheet.ts";
import { plan } from "../../arrive/hand/plan.ts";
import type { Color, Stroke } from "../../arrive/hand/stroke.ts";
import { STUDY, frameFor, seenFromPortrait } from "./framing.ts";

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
/** Progressive reveal waves and interval (ms) for a lively ~240 ms brushwork finish. */
const WAVES = 8;
const WAVE_MS = 28;
/** Run through the full `refined` stage (capped safely) for crisp gables, windows, beams and foliage. */
const MAX_STUDY_STROKES = 2200;

/** Bilinear lookup inside a local height patch. */
function samplePatch(
  patch: HeightPatch | undefined,
  x: number,
  z: number,
): number {
  if (patch === undefined) return 0;
  const { x0, z0, step, size, heights } = patch;
  const gx = Math.max(0, Math.min(size - 1.001, (x - x0) / step));
  const gz = Math.max(0, Math.min(size - 1.001, (z - z0) / step));
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const at = (i: number, j: number): number => heights[j * size + i] as number;
  const a = at(ix, iz) * (1 - fx) + at(ix + 1, iz) * fx;
  const b = at(ix, iz + 1) * (1 - fx) + at(ix + 1, iz + 1) * fx;
  return a * (1 - fz) + b * fz;
}

/** Collects gouache study strokes cleanly through `refined` for crisp architectural and botanical detail. */
function collectStudyStrokes(
  seen: ReturnType<typeof seenFromPortrait>,
): Stroke[] {
  const strokes: Stroke[] = [];
  for (const step of plan(seen, { canvas: STUDY.canvas, isOver: false })) {
    if (step.is === "reached") {
      if (step.stage === "refined") break;
      continue;
    }
    strokes.push(step.stroke);
    if (strokes.length >= MAX_STUDY_STROKES) break;
  }
  return strokes;
}

class PortraitStudio {
  #alone: Promise<Alone> | undefined;
  #sheetCanvas: OffscreenCanvas | undefined;
  #sheet: Promise<Sheet> | undefined;
  #patch: HeightPatch | undefined;
  #currentId = 0;

  setLand(message: Extract<ToPortraitWorker, { type: "land" }>): void {
    void this.#alone?.then((old) => old.drop());
    this.#alone = Alone.open(contextOf(new OffscreenCanvas(1, 1)), {
      heightAt: (x, z) => samplePatch(this.#patch, x, z),
      dry: message.dry,
      air: message.air,
      countries: message.countries,
      lamps: message.lamps,
    });
  }

  cancel(id: number): void {
    if (this.#currentId === id) this.#currentId = 0;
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

    this.#patch = height;
    const framed = frameFor(lone.thing, stand, STUDY.aspect);
    const { yard: rawYard, ...withoutYard } = lone;
    const yard = this.#fittingYard(rawYard, framed, stand);
    const subject: Lone = yard ? { ...withoutYard, yard } : withoutYard;
    const portrait = await alone.picture(subject, {
      eye: framed.eye,
      upright: framed.upright,
      near: framed.near,
      fine: STUDY.fine,
      width: STUDY.seen.width,
      height: STUDY.seen.height,
      moment: new Day(hour, { isPinned: true }),
      haze: 0.15,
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
    const strokes = collectStudyStrokes(seen);
    if (this.#currentId !== id) return;

    this.#renderStrokes(id, sheet, canvas, strokes, tint, calm);
  }

  /** Keeps a yard only when all its corners stay well in front of the portrait camera. */
  #fittingYard(
    yard: { readonly look: Look } | undefined,
    framed: ReturnType<typeof frameFor>,
    stand: Stand,
  ): { readonly look: Look } | undefined {
    if (yard === undefined) return undefined;
    const { low, high } = yard.look;
    const radius = Math.hypot(
      Math.max(Math.abs(low[0] - stand.at[0]), Math.abs(high[0] - stand.at[0])),
      Math.max(Math.abs(low[2] - stand.at[2]), Math.abs(high[2] - stand.at[2])),
    );
    return radius < framed.distance * 0.72 ? yard : undefined;
  }

  #renderStrokes(
    id: number,
    sheet: Sheet,
    canvas: OffscreenCanvas,
    strokes: readonly Stroke[],
    tint: Color,
    calm: boolean,
  ): void {
    const draw = drawsFrom(SEED);
    const unit = Math.sqrt((STUDY.canvas.height * STUDY.canvas.width) / USUAL);
    sheet.stretch({ canvas: STUDY.canvas, onto: "linen", tint });
    const notes = new Notes();
    const prime = [...groundOf(STUDY.canvas, { unit, tint, draw })];
    prime.forEach((stroke, i) => notes.add(stroke, { begins: i, ends: i + 1 }));
    const offset = prime.length;
    strokes.forEach((stroke, i) =>
      notes.add(stroke, { begins: offset + i, ends: offset + i + 1 }),
    );
    sheet.take(notes);
    // Lay primed linen underwash first.
    if (offset > 0) sheet.lay([0, offset], 0, offset);

    const total = strokes.length;
    if (calm || total === 0) {
      if (total > 0) {
        sheet.lay([offset, offset + total], offset, offset + total);
      }
      sheet.show();
      this.#sendBitmap(id, canvas, true);
      return;
    }

    let laid = 0;
    const step = Math.max(1, Math.ceil(total / WAVES));
    const paintWave = (): void => {
      if (this.#currentId !== id) return;
      const next = Math.min(total, laid + step);
      sheet.lay([offset + laid, offset + next], offset + laid, offset + next);
      laid = next;
      sheet.show();
      const isDone = laid >= total;
      this.#sendBitmap(id, canvas, isDone);
      if (!isDone) setTimeout(paintWave, WAVE_MS);
    };
    paintWave();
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
