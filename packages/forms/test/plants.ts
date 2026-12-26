import { BAGS, type Form, type Paint } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";

/** A plant at every weight takes part of a second alone, and many seconds while the machine is busy with other builds. */
export const SLOW = 120_000;
export const WEIGHTS = [0, 1, 2, 3, 4] as const;

/** All numbers a form is painted with. */
export const numbersOf = ({ paints }: Form): unknown =>
  paints.map(({ bags, wood, washes, placed }) => [
    BAGS.map((name) => bags[name].numbers),
    [wood.positions, wood.sweeps],
    washes,
    placed,
  ]);

/** Where the parts of a plant stand. */
export const rootsOf = ({ paints }: Form): readonly Vec3[] =>
  paints.flatMap(({ placed }) => placed.map(({ p }) => p));

/** How many marks of one bag it shows. */
export const shownIn = ({ paints }: Form, bag: keyof Paint["bags"]): number =>
  paints.reduce(
    (sum, { bags, placed }) =>
      placed.reduce(
        (all, use) => all + (use.bag === bag ? use.marks : 0),
        sum + bags[bag].count,
      ),
    0,
  );
