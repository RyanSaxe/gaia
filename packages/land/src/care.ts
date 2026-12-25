// How whole the land looks where good or poor code stands.

/** How whole a thing of this quality looks, 0 ruined to 1. */
export const wholeness = (quality: number): number =>
  1 - Math.min(1, Math.max(0, (0.85 - quality) / 0.4)) ** 1.5;
