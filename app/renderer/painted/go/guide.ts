// Leads somebody to what they click on: to a spot of the land, or before a thing, from
// where it is well in view.

import type { Camera } from "@gaia/draw";
import type { LandRecord } from "../../../builder/records.ts";
import type { Person } from "../person/person.ts";
import type { Flat } from "../walk/ground.ts";
import type { Underfoot } from "../walk/underfoot.ts";
import { Chart } from "./chart.ts";
import type { Surroundings } from "./front.ts";
import { type Target, meant } from "./pick.ts";
import { type PictureSpot, pointAt, rayThrough, toGround } from "./ray.ts";
import { doorsOf } from "./targets.ts";
import { Trip } from "./trip.ts";

/** Meters up to which a click finds bare land. */
const REACH = 700;

export class Guide {
  readonly #person: Person;
  readonly #ground: Underfoot;
  readonly #land: Surroundings;
  /** The trip that began with the last touch. */
  #led: Trip | undefined;
  /** Where the last trip leads, whoever began it. */
  #goal: { readonly trip: Trip; readonly to: Flat | Target } | undefined;

  constructor(
    person: Person,
    ground: Underfoot,
    {
      land,
      targets,
    }: {
      readonly land: LandRecord;
      readonly targets: readonly Target[];
    },
  ) {
    this.#person = person;
    this.#ground = ground;
    const isEmpty = ground.isEmpty.bind(ground);
    this.#land = {
      chart: new Chart(ground, isEmpty),
      targets,
      doors: doorsOf(land),
      floor: ground.floor,
    };
  }

  /** The first thing at a spot of the picture. A board with a name counts as what it names. */
  meets(camera: Camera, spot: PictureSpot): Target | undefined {
    const { targets, floor } = this.#land;
    const met = meant(rayThrough(camera, spot), targets, floor);
    return met?.names ?? met;
  }

  /** The place on the ground or on the water at a spot of the picture. The sky has none. */
  #placeAt(camera: Camera, spot: PictureSpot): Flat | undefined {
    const ground = this.#ground;
    const ray = rayThrough(camera, spot);
    const surface = (x: number, z: number): number => {
      const floor = ground.floor(x, z);
      return Math.max(floor, ground.water(x, z, floor) ?? floor);
    };
    const far = toGround(ray, surface, REACH);
    if (far >= REACH) return undefined;
    const [x, , z] = pointAt(ray, far);
    return { x, z };
  }

  /** Has the person go to what lies at a spot of the picture, and says which thing that is. */
  touch(camera: Camera, spot: PictureSpot): Target | undefined {
    const target = this.meets(camera, spot);
    const to = target ?? this.#placeAt(camera, spot);
    this.#led = to && this.goTo(to);
    return target;
  }

  goTo(to: Flat | Target): Trip {
    const person = this.#person;
    const { trip: was } = person;
    const trip = new Trip(person, to, {
      land: this.#land,
      clock: (): number => performance.now(),
      ...(was && { was }),
    });
    person.trip = trip;
    this.#goal = { trip, to };
    return trip;
  }

  /** Goes on to where another guide was leading somebody, by the land as it is now. What is gone leads nowhere any more. */
  takeOver(other: Guide): void {
    const goal = other.#goal;
    const person = this.#person;
    if (goal === undefined || goal.trip !== person.trip) return;
    const { to } = goal;
    person.trip = undefined;
    const id = "id" in to ? to.id : undefined;
    const now =
      id === undefined
        ? { x: to.x, z: to.z }
        : this.#land.targets.find((own) => own.id === id);
    if (now) this.goTo(now);
  }

  /** One wants to be sooner where the last touch led to, if it led anywhere. */
  hurry(): void {
    this.#led?.hurry();
  }
}
