import { describe, expect, it } from "vitest";
import { WaitTempo, type Work } from "./tempo.ts";

const BEAT = 1 / 60;
/** Goes on for some seconds, and says how much of the work is left then. */
function go(tempo: WaitTempo, seconds: number, work: Work): number {
  let { waits } = work;
  for (let t = 0; t < seconds; t += BEAT) {
    tempo.step(BEAT, { ...work, waits });
    waits = Math.max(0, waits - tempo.rate * BEAT);
  }
  return waits;
}

describe("the pace at which a map is painted", () => {
  it("has the land there soon, however long the build takes", () => {
    const tempo = new WaitTempo();
    go(tempo, 60, { waits: 0, isLand: true, share: 0.001 });
    const left = go(tempo, 25, { waits: 80, isLand: true, share: 0.001 });
    expect(left).toBeLessThan(10);
  });
  it("opens the initial coastline and hills within the first few seconds", () => {
    const left = go(new WaitTempo(), 3.5, {
      waits: 12,
      isLand: true,
      share: 0,
    });
    expect(left).toBeLessThan(1);
  });
  it("catches up soon with a build that is nearly through", () => {
    const work = { waits: 60, isLand: false, share: 0.98 };
    expect(go(new WaitTempo(), 25, work)).toBeLessThan(5);
  });
  it("lets the work last in a build that goes on for long", () => {
    const tempo = new WaitTempo();
    go(tempo, 300, { waits: 0, isLand: false, share: 0.05 });
    const work = { waits: 60, isLand: false, share: 0.05 };
    expect(go(tempo, 30, work)).toBeGreaterThan(30);
    expect(go(tempo, 200, work)).toBeLessThan(10);
  });
  it("changes softly, never from one moment to the next", () => {
    const tempo = new WaitTempo();
    let last = tempo.rate;
    for (let t = 0; t < 20; t += BEAT) {
      tempo.step(BEAT, { waits: 300, isLand: false, share: 0.5 });
      expect(Math.abs(tempo.rate - last)).toBeLessThan(0.3);
      last = tempo.rate;
    }
  });
});
