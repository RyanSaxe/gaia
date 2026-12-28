// A small real painted linen study pinned onto the left side of the code chalkboard:
// antique brass tack, fine hanging hemp twine, slim oak hanger bar, deckled raw-linen
// border, soft cast drop-shadow onto the slate, gentle natural tilt and corner curl.

import { drawsFrom } from "@gaia/numbers";
import type { Box } from "../page/view.ts";
import { type Context, add, density, place, sheetOf } from "../sheet.ts";
import { STUDY } from "./framing.ts";

/** Minimum board width (CSS px) to reserve a left portrait rail without crowding code. */
const MIN_LEFT_RAIL_WIDTH = 620;
/** Minimum board dimensions (CSS px) to mount a compact top painting on narrow portrait screens. */
const MIN_TOP_WIDTH = 220;
const MIN_TOP_HEIGHT = 280;
/** Extra margin around the hanging card for cast shadows and tilt without clipping. */
const PAD = { left: 10, right: 16, top: 8, bottom: 18 } as const;
/** Rise from top wooden batten up to the brass tack pressed into the slate. */
const HANG_RISE = 20;

export interface PortraitLayout {
  readonly codeBox: Box;
  readonly mountBox?: Box;
}

/** Splits the chalkboard cleanly between an optional hung painting (left rail on wide screens, top center on narrow phones) and the code column. */
export function portraitLayout(box: Box, hasPortrait: boolean): PortraitLayout {
  if (!hasPortrait) return { codeBox: box };
  if (box.width < MIN_LEFT_RAIL_WIDTH) {
    if (box.width < MIN_TOP_WIDTH || box.height < MIN_TOP_HEIGHT) {
      return { codeBox: box };
    }
    const cardWidth = Math.max(88, Math.min(116, Math.round(box.height * 0.2)));
    const artWidth = cardWidth - 16;
    const artHeight = Math.round(artWidth / STUDY.aspect);
    const cardHeight = artHeight + 20;
    const mountWidth = cardWidth + PAD.left + PAD.right;
    const mountHeight = HANG_RISE + cardHeight + PAD.top + PAD.bottom;
    const reserve = Math.min(mountHeight - 6, Math.round(box.height * 0.36));
    const left =
      box.left + Math.max(4, Math.round((box.width - mountWidth) / 2));
    return {
      codeBox: {
        left: box.left,
        top: box.top + reserve,
        width: box.width,
        height: box.height - reserve,
      },
      mountBox: {
        left,
        top: box.top + 2,
        width: Math.min(mountWidth, box.width - 8),
        height: Math.min(mountHeight, reserve + 4),
      },
    };
  }
  const isCompact = box.width < 760;
  const cardWidth = isCompact
    ? 132
    : Math.max(166, Math.min(212, Math.round(box.width * 0.195)));
  const railWidth = cardWidth + (isCompact ? 26 : 38);
  const artWidth = cardWidth - 18;
  const artHeight = Math.round(artWidth / STUDY.aspect);
  const cardHeight = artHeight + 24;
  const mountWidth = cardWidth + PAD.left + PAD.right;
  const mountHeight = HANG_RISE + cardHeight + PAD.top + PAD.bottom;
  const left = box.left + Math.max(4, Math.round((railWidth - mountWidth) / 2));
  const top = box.top + (isCompact ? 12 : 18);
  return {
    codeBox: {
      left: box.left + railWidth,
      top: box.top,
      width: box.width - railWidth,
      height: box.height,
    },
    mountBox: {
      left,
      top,
      width: mountWidth,
      height: Math.min(mountHeight, box.height - 16),
    },
  };
}

/** Deterministic small hash from an entity ID so every item's hand-pinned tilt & deckle stay consistent. */
function seedOf(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0 || 1;
}

interface CardGeometry {
  readonly cx: number;
  readonly tackY: number;
  readonly battenY: number;
  readonly cardW: number;
  readonly cardH: number;
  readonly artX: number;
  readonly artY: number;
  readonly artW: number;
  readonly artH: number;
  readonly tilt: number;
}

function geometryOf(box: Box, seed: number): CardGeometry {
  const draw = drawsFrom(seed);
  const cardW = Math.max(80, box.width - PAD.left - PAD.right);
  const availH = Math.max(96, box.height - PAD.top - PAD.bottom - HANG_RISE);
  const artMarginX = Math.max(7, Math.round(cardW * 0.052));
  const artTop = 10;
  const artBottom = Math.max(10, Math.round(cardW * 0.072));
  const artW = cardW - artMarginX * 2;
  const artH = Math.min(
    Math.round(artW / STUDY.aspect),
    availH - artTop - artBottom,
  );
  const cardH = artH + artTop + artBottom;
  const cx = PAD.left + cardW / 2;
  const tackY = PAD.top + 6;
  const battenY = tackY + HANG_RISE;
  // Subtle organic hand-pinned tilt: ~0.65 to 1.45 deg either way, never robotically zero.
  const sign = draw() < 0.5 ? -1 : 1;
  const tilt = (sign * ((0.65 + draw() * 0.8) * Math.PI)) / 180;
  return {
    cx,
    tackY,
    battenY,
    cardW,
    cardH,
    artX: -cardW / 2 + artMarginX,
    artY: artTop,
    artW,
    artH,
    tilt,
  };
}

/** Traces a subtly organic hand-cut deckled rectangle path. */
function traceDeckledRect(
  g: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  amp = 0.85,
): void {
  const draw = drawsFrom(seed);
  const stepsX = Math.max(8, Math.round(w / 14));
  const stepsY = Math.max(10, Math.round(h / 14));
  const jitter = (): number => (draw() - 0.5) * 2 * amp;
  g.beginPath();
  g.moveTo(x + jitter() * 0.5, y + jitter() * 0.5);
  for (let i = 1; i <= stepsX; i++) {
    g.lineTo(x + (w * i) / stepsX, y + jitter());
  }
  for (let i = 1; i <= stepsY; i++) {
    g.lineTo(x + w + jitter(), y + (h * i) / stepsY);
  }
  for (let i = stepsX - 1; i >= 0; i--) {
    g.lineTo(x + (w * i) / stepsX, y + h + jitter());
  }
  for (let i = stepsY - 1; i >= 1; i--) {
    g.lineTo(x + jitter(), y + (h * i) / stepsY);
  }
  g.closePath();
}

/** Draws fine woven raw-linen texture inside the clipped card shape. */
function drawLinenWeave(
  g: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
): void {
  const draw = drawsFrom(seed + 19);
  g.save();
  g.strokeStyle = "rgba(138, 118, 86, 0.085)";
  g.lineWidth = 0.65;
  for (let gx = x + 2; gx < x + w; gx += 3.5) {
    g.beginPath();
    g.moveTo(gx, y);
    g.lineTo(gx + (draw() - 0.5) * 0.8, y + h);
    g.stroke();
  }
  for (let gy = y + 2; gy < y + h; gy += 3.5) {
    g.beginPath();
    g.moveTo(x, gy);
    g.lineTo(x + w, gy + (draw() - 0.5) * 0.8);
    g.stroke();
  }
  g.restore();
}

function drawTackAndTwine(g: Context, geo: CardGeometry): void {
  const { cx, tackY, battenY, cardW, tilt } = geo;
  const eyeInset = Math.min(24, cardW * 0.16);
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const eyelet = (localX: number): readonly [number, number] => [
    cx + localX * cos,
    battenY + localX * sin,
  ];
  const left = eyelet(-cardW / 2 + eyeInset);
  const right = eyelet(cardW / 2 - eyeInset);

  // Soft cast shadow of the hanging twine onto the dark chalkboard.
  g.save();
  g.strokeStyle = "rgba(4, 10, 12, 0.45)";
  g.lineWidth = 2.2;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(left[0] + 2.5, left[1] + 3.5);
  g.quadraticCurveTo(
    (left[0] + cx) / 2 + 2.5,
    (left[1] + tackY) / 2 + 5,
    cx + 2.5,
    tackY + 4,
  );
  g.quadraticCurveTo(
    (right[0] + cx) / 2 + 2.5,
    (right[1] + tackY) / 2 + 5,
    right[0] + 2.5,
    right[1] + 3.5,
  );
  g.stroke();

  // Warm braided hemp twine.
  g.strokeStyle = "#c7b28a";
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(left[0], left[1]);
  g.quadraticCurveTo(
    (left[0] + cx) / 2,
    (left[1] + tackY) / 2 + 1.4,
    cx,
    tackY + 1,
  );
  g.quadraticCurveTo(
    (right[0] + cx) / 2,
    (right[1] + tackY) / 2 + 1.4,
    right[0],
    right[1],
  );
  g.stroke();
  g.strokeStyle = "rgba(244, 232, 204, 0.55)";
  g.lineWidth = 0.55;
  g.stroke();

  // Antique domed brass studio tack pressed into the slate.
  g.fillStyle = "rgba(3, 8, 9, 0.58)";
  g.beginPath();
  g.ellipse(cx + 1.8, tackY + 2.8, 5, 4.3, 0.25, 0, Math.PI * 2);
  g.fill();
  const brass = g.createRadialGradient(
    cx - 1.5,
    tackY - 1.5,
    0.5,
    cx,
    tackY,
    4.8,
  );
  brass.addColorStop(0, "#f6e5ad");
  brass.addColorStop(0.42, "#cc9b4d");
  brass.addColorStop(0.85, "#825b27");
  brass.addColorStop(1, "#523714");
  g.fillStyle = brass;
  g.beginPath();
  g.arc(cx, tackY, 4.6, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(42, 26, 9, 0.65)";
  g.lineWidth = 0.6;
  g.stroke();
  g.restore();
}

function drawOakBatten(g: Context, geo: CardGeometry): void {
  const { cardW } = geo;
  const barW = cardW + 6;
  const barH = 8.5;
  const left = -barW / 2;
  const top = -3.5;

  // Soft cast shadow from the wooden hanger onto the upper linen.
  const shadow = g.createLinearGradient(0, top + barH, 0, top + barH + 5);
  shadow.addColorStop(0, "rgba(18, 16, 12, 0.36)");
  shadow.addColorStop(1, "rgba(18, 16, 12, 0)");
  g.fillStyle = shadow;
  g.fillRect(-cardW / 2 + 1, top + barH - 0.5, cardW - 2, 5.5);

  // Warm hand-finished oak timber matching Gaia's wooden easel.
  const wood = g.createLinearGradient(0, top, 0, top + barH);
  wood.addColorStop(0, "#ddc088");
  wood.addColorStop(0.28, "#be955e");
  wood.addColorStop(0.78, "#936c41");
  wood.addColorStop(1, "#6c4e2d");
  g.fillStyle = wood;
  g.beginPath();
  g.roundRect(left, top, barW, barH, 2.2);
  g.fill();
  g.strokeStyle = "rgba(64, 42, 20, 0.55)";
  g.lineWidth = 0.7;
  g.stroke();

  // Subtle horizontal wood grain & upper bevel highlight.
  g.strokeStyle = "rgba(255, 244, 218, 0.35)";
  g.lineWidth = 0.7;
  g.beginPath();
  g.moveTo(left + 2, top + 1.1);
  g.lineTo(left + barW - 2, top + 1.1);
  g.stroke();

  // Two small brass eyelets securing the twine and linen.
  const eyeInset = Math.min(24, cardW * 0.16);
  for (const x of [-cardW / 2 + eyeInset, cardW / 2 - eyeInset]) {
    const pin = g.createRadialGradient(
      x - 0.6,
      top + 3.4,
      0.2,
      x,
      top + 4.2,
      2.2,
    );
    pin.addColorStop(0, "#f5e3aa");
    pin.addColorStop(0.65, "#b7863d");
    pin.addColorStop(1, "#5c3e16");
    g.fillStyle = pin;
    g.beginPath();
    g.arc(x, top + 4.2, 2.1, 0, Math.PI * 2);
    g.fill();
  }
}

/** Static card base (tack, twine, shadow, deckled raw linen, matched warm primed opening, bevel). */
function drawStaticBase(g: Context, geo: CardGeometry, seed: number): void {
  drawTackAndTwine(g, geo);
  g.save();
  g.translate(geo.cx, geo.battenY);
  g.rotate(geo.tilt);

  const { cardW, cardH, artX, artY, artW, artH } = geo;
  const left = -cardW / 2;

  // Soft directional drop shadow onto the dark slate, deeper at the bottom-right corner curl.
  g.save();
  g.shadowColor = "rgba(3, 9, 10, 0.56)";
  g.shadowBlur = 11;
  g.shadowOffsetX = 3.5;
  g.shadowOffsetY = 6.5;
  traceDeckledRect(g, left, 0, cardW, cardH, seed);
  g.fillStyle = "#e8dec8";
  g.fill();
  g.restore();

  // Deckled warm raw-linen card surface.
  g.save();
  traceDeckledRect(g, left, 0, cardW, cardH, seed);
  const linen = g.createLinearGradient(left, 0, left + cardW, cardH);
  linen.addColorStop(0, "#f1e8d6");
  linen.addColorStop(0.55, "#e6dac2");
  linen.addColorStop(1, "#d8cab0");
  g.fillStyle = linen;
  g.fill();
  g.clip();
  drawLinenWeave(g, left, 0, cardW, cardH, seed);

  // Bare warm primed linen ground closely matched to `Sheet`'s primed linen so Frame 0 transitions seamlessly.
  g.save();
  traceDeckledRect(g, artX, artY, artW, artH, seed + 41, 1.15);
  g.clip();
  const wash = g.createLinearGradient(artX, artY, artX, artY + artH);
  wash.addColorStop(0, "#eee7d8");
  wash.addColorStop(0.65, "#e8dfc9");
  wash.addColorStop(1, "#dfd5bc");
  g.fillStyle = wash;
  g.fillRect(artX, artY, artW, artH);
  drawLinenWeave(g, artX, artY, artW, artH, seed + 73);
  g.restore();

  // Gentle paper bevel edges.
  traceDeckledRect(g, left + 0.5, 0.5, cardW - 1, cardH - 1, seed);
  g.strokeStyle = "rgba(104, 84, 56, 0.34)";
  g.lineWidth = 0.9;
  g.stroke();
  g.restore();
  g.restore();
}

/** Static foreground overlay (subtle corner curl sheen + oak hanger bar & upper shadow). */
function drawStaticOverlay(g: Context, geo: CardGeometry): void {
  g.save();
  g.translate(geo.cx, geo.battenY);
  g.rotate(geo.tilt);
  const { cardW, cardH } = geo;
  const left = -cardW / 2;
  const curl = g.createRadialGradient(
    left + cardW - 6,
    cardH - 6,
    2,
    left + cardW - 4,
    cardH - 4,
    28,
  );
  curl.addColorStop(0, "rgba(255, 250, 236, 0.24)");
  curl.addColorStop(0.55, "rgba(116, 94, 62, 0.06)");
  curl.addColorStop(1, "rgba(116, 94, 62, 0)");
  g.fillStyle = curl;
  g.fillRect(left + cardW - 34, cardH - 34, 36, 36);
  drawOakBatten(g, geo);
  g.restore();
}

export interface HungOrder {
  readonly id: string;
  readonly box: Box;
  readonly onGo: () => void;
}

/** A real hung linen painting on the code board, compositing 60fps brush frames over cached card chrome. */
export class HungPortrait {
  readonly element: HTMLElement;
  readonly #box: Box;
  readonly #canvas: HTMLCanvasElement;
  readonly #g: Context;
  readonly #baseCanvas: HTMLCanvasElement;
  readonly #topCanvas: HTMLCanvasElement;
  readonly #seed: number;
  readonly #geo: CardGeometry;
  #isReady = false;

  constructor(parent: Element, { id, box, onGo }: HungOrder) {
    this.#box = box;
    this.#seed = seedOf(id);
    this.#geo = geometryOf(box, this.#seed);
    this.element = add(parent, "div", "board-portrait");
    place(this.element, box);
    this.element.dataset["portraitState"] = "painting";
    this.element.setAttribute("role", "button");
    this.element.setAttribute("aria-label", "Visit this place in the world");
    this.element.addEventListener("click", onGo);

    const dpr = density();
    const { canvas, g } = sheetOf(box.width, box.height, dpr);
    this.#canvas = canvas;
    this.#g = g;
    this.element.append(canvas);

    // Pre-render static card chrome once so 60fps brushstroke updates cost only 3 GPU blits.
    const base = sheetOf(box.width, box.height, dpr);
    drawStaticBase(base.g, this.#geo, this.#seed);
    this.#baseCanvas = base.canvas;

    const top = sheetOf(box.width, box.height, dpr);
    drawStaticOverlay(top.g, this.#geo);
    this.#topCanvas = top.canvas;

    this.#composite(undefined);
  }

  /** Whether the finished gouache study has landed on the linen. */
  get isDone(): boolean {
    return this.#isReady;
  }

  /** Updates the linen canvas with the latest frame from Gaia's brush worker. */
  show(picture: ImageBitmap, isDone: boolean): void {
    this.#isReady = isDone;
    if (isDone) this.element.dataset["portraitState"] = "done";
    this.#composite(picture);
  }

  /** Draws this hung painting onto a board capture (for the small board leaning in the grass). */
  drawOn(g: Context): void {
    const { left, top, width, height } = this.#box;
    g.drawImage(this.#canvas, left, top, width, height);
  }

  remove(): void {
    this.element.remove();
  }

  #composite(picture: ImageBitmap | undefined): void {
    const g = this.#g;
    const { width, height } = this.#box;
    g.clearRect(0, 0, width, height);
    g.drawImage(this.#baseCanvas, 0, 0, width, height);
    if (picture !== undefined) {
      const { cx, battenY, tilt, artX, artY, artW, artH } = this.#geo;
      g.save();
      g.translate(cx, battenY);
      g.rotate(tilt);
      traceDeckledRect(g, artX, artY, artW, artH, this.#seed + 41, 1.15);
      g.clip();
      g.imageSmoothingQuality = "high";
      g.drawImage(picture, artX, artY, artW, artH);
      g.restore();
    }
    g.drawImage(this.#topCanvas, 0, 0, width, height);
  }
}
