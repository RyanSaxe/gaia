// Working buildings: Watermill, Greenhouse, Lighthouse, Observatory, and
// Workshop & Forge.

export type { BuildingAsked } from "./common.ts";
export { type GreenhouseAsked, greenhouse } from "./greenhouse.ts";
export { type LighthouseAsked, lighthouse } from "./lighthouse.ts";
export { CROWN_STYLES, type CrownStyle } from "./observatory-crowns.ts";
export {
  OBSERVATORY_ATTACHMENTS,
  OBSERVATORY_BODY_PLANS,
  OBSERVATORY_WINDOW_RHYTHMS,
  type ObservatoryAsked,
  type ObservatoryAttachment,
  type ObservatoryAxes,
  type ObservatoryBodyPlan,
  type ObservatoryWindowRhythm,
  observatory,
  resolveObservatoryAxes,
} from "./observatory.ts";
export { type WatermillAsked, watermill } from "./watermill.ts";
export { type WorkshopAsked, workshop } from "./workshop.ts";
