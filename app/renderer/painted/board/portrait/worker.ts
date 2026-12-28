// Renders a live gouache brush study of a single unique world item on its own thread:
// `Alone.picture()` captures that exact item in the world's current light and region
// palette, and Gaia's shared brush engine (`arrive/hand/plan.ts`, `arrive/brush/rhythm.ts`,
// `arrive/brush/sheet.ts`) streams strokes incrementally onto primed linen at 60 fps.

import {
  Alone,
  type CountryMap,
  type DryMap,
  type Lone,
  type StandingLamp,
  contextOf,
} from "@gaia/draw";
import { clamp, drawsFrom } from "@gaia/numbers";
import { Day } from "@gaia/palettes";
import type { Blend, Look, Stand } from "@gaia/pieces";
import { moonAt, sunAt } from "@gaia/sky";
import { Notes } from "../../arrive/brush/notes.ts";
import { PORTRAIT_PACES, Rhythm } from "../../arrive/brush/rhythm.ts";
import { Sheet } from "../../arrive/brush/sheet.ts";
import { plan } from "../../arrive/hand/plan.ts";
import type { Color, Step } from "../../arrive/hand/stroke.ts";
import {
  STUDY,
  frameFor,
  isBoxInFront,
  sampleDry,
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

export type LandMessage = {
  readonly type: "land";
  readonly dry: DryMap;
  readonly countries: CountryMap;
  readonly lamps: readonly StandingLamp[];
  readonly air: Blend;
};

export type PaintMessage = {
  readonly type: "paint";
  readonly id: number;
  readonly lone: Lone;
  readonly stand: Stand;
  readonly height: HeightPatch;
  readonly colors: Blend;
  readonly hour: number;
  readonly tint: Color;
  readonly calm: boolean;
};

export type ToPortraitWorker =
  | LandMessage
  | PaintMessage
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

const SEED = 11;
/** First graphite strokes planned immediately after `Alone.picture()` (~15 ms) so sketching starts right away. */
const PREPLAN_STROKES = 32;
/** Max milliseconds spent advancing `plan()` during a single rAF animation tick. */
const THINK_BUDGET_MS = 7;
/** Seconds the planner tries to stay ahead of the brush clock during streaming. */
const AHEAD_S = 0.6;
/** Longest single animation step (seconds) so a frame hiccup never teleports past visible brushwork. */
const MAX_FRAME_STEP_S = 0.045;
/** Maximum horizontal ratio of a yard relative to its subject before omitting peripheral yard sprawl. */
const MAX_YARD_SPAN_RATIO = 1.85;
/** Maximum backlit yaw nudge (radians) so a building never spins away from its real front facade. */
const MAX_BACKLIT_YAW_RAD = 0.65;

const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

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

/** Incremental portrait painting session backed by `plan(seen, { style: "portrait" })` + `Rhythm` + `Notes`. */
class PortraitSession {
  readonly #sheet: Sheet;
  readonly #steps: Iterator<Step>;
  readonly #rhythm: Rhythm;
  readonly #notes = new Notes();
  #isPlanned = false;
  #clock = 0;

  constructor(
    sheet: Sheet,
    seen: ReturnType<typeof seenFromPortrait>,
    tint: Color,
  ) {
    this.#sheet = sheet;
    this.#rhythm = new Rhythm(
      STUDY.canvas.width,
      false,
      drawsFrom(SEED),
      PORTRAIT_PACES,
    );
    this.#steps = plan(seen, {
      canvas: STUDY.canvas,
      isOver: false,
      style: "portrait",
    });
    sheet.stretch({ canvas: STUDY.canvas, onto: "linen", tint });
  }

  /** Finishes planning and lays every stroke in one pass for `prefers-reduced-motion`. */
  paintAll(): void {
    while (!this.#isPlanned) this.#advanceOne();
    this.#sheet.take(this.#notes);
    if (this.#notes.count > 0) {
      const end = this.#finalEnd();
      this.#sheet.lay([0, this.#notes.count], 0, end + 1e-3);
    }
    this.#sheet.show();
  }

  /** Pre-plans only the opening graphite lines so the first frame lands within ~100 ms. */
  preplan(): void {
    while (!this.#isPlanned && this.#notes.count < PREPLAN_STROKES) {
      this.#advanceOne();
    }
    this.#sheet.take(this.#notes);
  }

  /** Advances planning within `THINK_BUDGET_MS` and lays strokes for `dt` seconds. Returns `true` when done. */
  step(dt: number): boolean {
    if (!this.#isPlanned && this.#rhythm.time - this.#clock < AHEAD_S) {
      this.#think(THINK_BUDGET_MS);
    }
    const ceiling = this.#isPlanned ? this.#finalEnd() : this.#rhythm.time;
    const nextClock = Math.min(ceiling, this.#clock + dt);
    if (nextClock > this.#clock && this.#notes.count > 0) {
      const range = this.#notes.between(
        this.#clock,
        nextClock,
        this.#notes.count,
      );
      this.#sheet.lay(range, this.#clock, nextClock);
      this.#clock = nextClock;
    }
    this.#sheet.show();
    return this.#isPlanned && this.#clock >= this.#finalEnd() - 1e-5;
  }

  #think(budgetMs: number): void {
    const before = this.#notes.count;
    const until = performance.now() + budgetMs;
    while (!this.#isPlanned && performance.now() < until) {
      this.#advanceOne();
    }
    if (this.#notes.count > before) this.#sheet.take(this.#notes);
  }

  #advanceOne(): void {
    const next = this.#steps.next();
    if (next.done === true) {
      this.#isPlanned = true;
      return;
    }
    if (next.value.is === "reached") {
      this.#rhythm.reach(next.value.stage);
      return;
    }
    const { stroke } = next.value;
    this.#notes.add(stroke, this.#rhythm.place(stroke));
  }

  #finalEnd(): number {
    return this.#notes.count > 0
      ? this.#notes.ends(this.#notes.count - 1)
      : this.#rhythm.time;
  }
}

class PortraitStudio {
  #land: LandMessage | undefined;
  #aloneCanvas: OffscreenCanvas | undefined;
  #alone: Promise<Alone> | undefined;
  #sheetCanvas: OffscreenCanvas | undefined;
  #sheet: Promise<Sheet> | undefined;
  #patch: HeightPatch | undefined;
  #patchPivot: readonly [number, number] | undefined;
  #patchUnturn: readonly [number, number] | undefined;
  #currentId = 0;
  #rafHandle: number | undefined;
  #pendingOrder: PaintMessage | undefined;
  #isDraining = false;

  setLand(message: LandMessage): void {
    this.#land = message;
    void this.#alone?.then((old) => old.drop());
    this.#alone = undefined;
    this.#aloneCanvas = undefined;
    void this.#readyAlone();
  }

  cancel(id: number): void {
    if (this.#pendingOrder?.id === id) this.#pendingOrder = undefined;
    if (this.#currentId === id) {
      this.#currentId = 0;
      this.#stopAnimation();
    }
  }

  requestPaint(order: PaintMessage): void {
    this.#stopAnimation();
    this.#currentId = order.id;
    this.#pendingOrder = order;
    if (!this.#isDraining) void this.#drain();
  }

  async #drain(): Promise<void> {
    this.#isDraining = true;
    try {
      while (this.#pendingOrder !== undefined) {
        const order = this.#pendingOrder;
        this.#pendingOrder = undefined;
        await this.#runOrder(order);
      }
    } finally {
      this.#isDraining = false;
    }
  }

  async #runOrder(order: PaintMessage): Promise<void> {
    try {
      await this.#paint(order);
    } catch (error: unknown) {
      if (this.#currentId !== order.id) return;
      const reason = error instanceof Error ? error.message : String(error);
      this.#post({ type: "failed", id: order.id, reason });
    }
  }

  #stopAnimation(): void {
    if (this.#rafHandle !== undefined) {
      cancelFrame(this.#rafHandle);
      this.#rafHandle = undefined;
    }
  }

  #readyAlone(): Promise<Alone> | undefined {
    const land = this.#land;
    if (land === undefined) return undefined;
    if (this.#alone === undefined || this.#aloneCanvas === undefined) {
      const canvas = new OffscreenCanvas(1, 1);
      canvas.addEventListener("webglcontextlost", () => {
        this.#alone = undefined;
        this.#aloneCanvas = undefined;
      });
      this.#aloneCanvas = canvas;
      this.#alone = Alone.open(contextOf(canvas), {
        heightAt: (x, z) =>
          samplePatch(this.#patch, x, z, this.#patchPivot, this.#patchUnturn),
        dry: land.dry,
        air: land.air,
        countries: land.countries,
        lamps: land.lamps,
      });
    }
    return this.#alone;
  }

  async #readySheet(): Promise<{
    readonly sheet: Sheet;
    readonly canvas: OffscreenCanvas;
  }> {
    if (this.#sheet === undefined || this.#sheetCanvas === undefined) {
      const canvas = new OffscreenCanvas(
        STUDY.output.width,
        STUDY.output.height,
      );
      this.#sheetCanvas = canvas;
      this.#sheet = Sheet.open(canvas, () => {
        this.#sheet = undefined;
        this.#sheetCanvas = undefined;
      });
    }
    const sheet = await this.#sheet;
    sheet.size = { ...STUDY.output, density: 1 };
    return { sheet, canvas: this.#sheetCanvas };
  }

  async #paint(order: PaintMessage): Promise<void> {
    const { id, lone, stand, height, colors, hour, tint, calm } = order;
    if (this.#currentId !== id) return;
    const aloneReady = this.#readyAlone();
    if (aloneReady === undefined) {
      this.#post({ type: "empty", id });
      return;
    }
    const [alone, { sheet, canvas }] = await Promise.all([
      aloneReady,
      this.#readySheet(),
    ]);
    if (this.#currentId !== id) return;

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

    const dryness = sampleDry(this.#land?.dry, stand.at[0], stand.at[2]);
    const seen = seenFromPortrait(portrait, STUDY.seen, {
      kind: lone.thing.kind,
      hour,
      colors,
      distance: framed.distance,
      horizon: framed.horizon,
      dryness,
    });
    if (this.#currentId !== id) return;

    const session = new PortraitSession(sheet, seen, tint);
    this.#deliverSession(id, session, canvas, calm);
  }

  #deliverSession(
    id: number,
    session: PortraitSession,
    canvas: OffscreenCanvas,
    calm: boolean,
  ): void {
    if (calm) {
      session.paintAll();
      if (this.#currentId !== id) return;
      this.#sendBitmap(id, canvas, true);
      return;
    }
    session.preplan();
    if (this.#currentId !== id) return;
    this.#streamSession(id, session, canvas);
  }

  #streamSession(
    id: number,
    session: PortraitSession,
    canvas: OffscreenCanvas,
  ): void {
    let lastNow = performance.now();
    const tick = (now: number): void => {
      this.#rafHandle = undefined;
      if (this.#currentId !== id) return;
      const dt = Math.max(
        1 / 120,
        Math.min(MAX_FRAME_STEP_S, (now - lastNow) / 1000),
      );
      lastNow = now;
      const isDone = session.step(dt);
      if (this.#currentId !== id) return;
      this.#sendBitmap(id, canvas, isDone);
      if (!isDone) {
        this.#rafHandle = nextFrame(tick);
      }
    };
    // Land the first opening graphite strokes immediately without waiting a full frame.
    tick(lastNow + 16);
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

    // Gently nudge strongly backlit standalone items toward warm 3/4 sunlight without ever turning past the front facade.
    const flat = Math.hypot(keyDir[0], keyDir[2]) || 1;
    const sunDot =
      (Math.sin(stand.yaw) * keyDir[0] + Math.cos(stand.yaw) * keyDir[2]) /
      flat;
    if (keyDir[1] <= 0.05 || sunDot >= 0.15) {
      return { subject: { ...withoutYard, stand }, framed: baseFramed };
    }
    const desiredYaw = Math.atan2(keyDir[0], keyDir[2]) - 0.52;
    const delta = clamp(
      wrapAngle(desiredYaw - stand.yaw),
      -MAX_BACKLIT_YAW_RAD,
      MAX_BACKLIT_YAW_RAD,
    );
    const targetFrontYaw = stand.yaw + delta;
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
    if (!isBoxInFront(yard.look, framed, 0.45)) return undefined;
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
  studio.requestPaint(data);
});
