// Hand-painted vermilion footpath dashes from the traveller to a tapped map spot,
// ending in a two-stroke vermilion X. Pure oil/gouache pigment on the canvas: no glow.

/** Height in pixels of the trail overlay canvas. */
const HEIGHT = 540;

export type MapSpot = readonly [u: number, v: number];

/** Deterministic jitter in [-1, 1] so each brushstroke feels hand-painted. */
function jitter(index: number, seed: number): number {
  const s = Math.sin((index + 1) * 12.9898 + seed * 78.233) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

/** Paints a progressive vermilion footpath from `from` (if visible) to `to`, ending in a vermilion X. */
export function paintTrail(
  form: number,
  to: MapSpot,
  from: MapSpot | undefined,
  progress: number,
): OffscreenCanvas {
  const width = Math.max(1, Math.round(HEIGHT * form));
  const height = HEIGHT;
  const canvas = new OffscreenCanvas(width, height);
  const c = canvas.getContext("2d");
  if (c === null) throw new Error("A canvas gave nothing to paint on.");

  const tx = to[0] * width;
  const ty = to[1] * height;
  const clamped = Math.max(0, Math.min(1, progress));

  c.lineCap = "round";
  c.lineJoin = "round";

  let hasPath = false;
  if (from !== undefined) {
    const sx = from[0] * width;
    const sy = from[1] * height;
    const dx = tx - sx;
    const dy = ty - sy;
    const dist = Math.hypot(dx, dy);

    if (dist > 36) {
      hasPath = true;
      const midX = (sx + tx) / 2;
      const midY = (sy + ty) / 2;
      const nx = -dy / dist;
      const ny = dx / dist;
      const sign = ny > 0.15 ? -1 : 1;
      const bend = Math.min(64, Math.max(18, dist * 0.15)) * sign;
      const ctrlX = midX + nx * bend;
      const ctrlY = midY + ny * bend;

      const evalQuad = (t: number): readonly [number, number] => {
        const u = 1 - t;
        return [
          u * u * sx + 2 * u * t * ctrlX + t * t * tx,
          u * u * sy + 2 * u * t * ctrlY + t * t * ty,
        ];
      };

      const usable = Math.max(0, dist - 42);
      const count = Math.max(2, Math.min(18, Math.round(usable / 22)));
      const startT = Math.min(0.28, 22 / dist);
      const endT = Math.max(startT + 0.08, 1 - 20 / dist);
      const spanT = endT - startT;
      // Dashes stride out across the first 82% of progress, then the X lands cleanly.
      const shown = Math.ceil(Math.min(1, clamped / 0.82) * count);

      for (let i = 0; i < shown; i++) {
        const tMid = startT + ((i + 0.5) / count) * spanT;
        const halfSpan = (0.31 / count) * spanT;
        const [ax, ay] = evalQuad(Math.max(startT, tMid - halfSpan));
        const [bx, by] = evalQuad(Math.min(endT, tMid + halfSpan));
        const jx = jitter(i, 3) * 1.2;
        const jy = jitter(i, 11) * 1.2;
        const x1 = ax + jx;
        const y1 = ay + jy;
        const x2 = bx - jx * 0.5;
        const y2 = by + jy * 0.5;
        const w = 4.4 + jitter(i, 23) * 0.6;

        // Soft slate-green ground shadow
        c.strokeStyle = "rgba(20, 48, 44, 0.34)";
        c.lineWidth = w + 2.2;
        c.beginPath();
        c.moveTo(x1 + 1.4, y1 + 2.4);
        c.lineTo(x2 + 1.4, y2 + 2.4);
        c.stroke();

        // Pale cream gouache under-stroke so vermilion stands off grass, pines, and roofs
        c.strokeStyle = "rgba(246, 236, 204, 0.56)";
        c.lineWidth = w + 4.8;
        c.beginPath();
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
        c.stroke();

        // Vermilion pigment body
        c.strokeStyle = "#c8453a";
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
        c.stroke();
      }
    }
  }

  // Destination X: appears immediately for short taps, or as the path arrives for long taps.
  const xShare = hasPath
    ? Math.max(0, Math.min(1, (clamped - 0.65) / 0.35))
    : 1;
  if (xShare > 0.05) {
    const s = 0.65 + 0.35 * xShare;
    const r = 11.5 * s;
    c.save();
    c.translate(tx, ty);
    c.globalAlpha = Math.min(1, xShare * 1.3);

    // Subtle ground shadow under the X
    c.fillStyle = "rgba(20, 48, 44, 0.34)";
    c.beginPath();
    c.ellipse(2, 4.5, 14 * s, 5.5 * s, 0, 0, Math.PI * 2);
    c.fill();

    // Pale cream gouache halo
    c.strokeStyle = "rgba(246, 236, 204, 0.66)";
    c.lineWidth = 11;
    c.beginPath();
    c.moveTo(-r, -r * 0.9);
    c.quadraticCurveTo(0, -0.8, r * 1.05, r * 0.95);
    c.moveTo(r, -r * 0.95);
    c.quadraticCurveTo(-0.8, 0.8, -r, r * 0.9);
    c.stroke();

    // First diagonal vermilion stroke
    c.strokeStyle = "#c8453a";
    c.lineWidth = 5.2;
    c.beginPath();
    c.moveTo(-r, -r * 0.9);
    c.quadraticCurveTo(0, -0.8, r * 1.05, r * 0.95);
    c.stroke();

    // Second crossing vermilion stroke (slightly deeper tone)
    c.strokeStyle = "#b6372d";
    c.lineWidth = 4.9;
    c.beginPath();
    c.moveTo(r, -r * 0.95);
    c.quadraticCurveTo(-0.8, 0.8, -r, r * 0.9);
    c.stroke();

    // Delicate warm pigment highlight along the top stroke
    c.strokeStyle = "rgba(228, 105, 86, 0.82)";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-r * 0.82, -r * 0.74);
    c.quadraticCurveTo(0, -1.1, r * 0.85, r * 0.7);
    c.stroke();

    c.restore();
  }

  return canvas;
}
