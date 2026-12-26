// How far a limb may stray from its full form, and when it leaves. The lists of blocks
// and the vertex shader go by the same numbers, so what a list leaves out is never missed.

/** What a limb may stray, in pixels before the eye, and in meters where it throws a shadow, whose own grain is 5 cm. */
export const STRAY = { pixels: 1.4, shade: 0.01 } as const;

/** A limb leaves when it is thinner than this, in pixels before the eye and in meters where it throws a shadow. What stands free against the sky or the grass, as ropes and bare limbs do, has no leaves to hide that it is gone. It keeps the width of a pixel and grows paler, and leaves when there is nearly nothing of it. Where a whole tree is bare, that is a great many limbs for a faint haze, so from `FAINT` on they leave sooner, though never before they are thinner than one pixel of a fine screen, which has two to each of these. */
const LEAVE = { usual: 0.7, free: 0.15, bare: 0.35, shade: 0.012 } as const;

/** Meters of stray between which bare limbs begin to leave sooner, some 70 to 140 m away. */
export const FAINT = [0.055, 0.11] as const;

/** The packer's last step is twice the width of a piece, so this much of what a piece may stray lets it go. */
export const LEAVES = {
  usual: (2 * LEAVE.usual) / STRAY.pixels,
  free: (2 * LEAVE.free) / STRAY.pixels,
  bare: (2 * LEAVE.bare) / STRAY.pixels,
  shade: (2 * LEAVE.shade) / STRAY.shade,
} as const;

/** A limb of so few sides is drawn as a strip when what it may stray is this part of its radius. It eases into that from a third less. */
export const FLAT = { sides: 8, narrow: 0.2 } as const;

/** Three ways to draw a limb. */
export const HOW = {
  /** Only the half that faces the eye. What is left out was hidden, so this never shows. */
  half: 0,
  /** All the way round: beams, limbs with lids, and the few bands where a limb ends in a disc, whose far half shows when one looks along it. */
  whole: 1,
  /** One quad a band, turned to the eye. It has the true width and is lit as if it were round. A shadow is nothing else, however stout the limb: what the sun sees of it is its outline. */
  strip: 2,
} as const;

/** Texels in a row of a page of words. */
export const WIDTH = 1024;
