import { describe, expect, it } from "vitest";
import { stickVector } from "./touch-controls.ts";

describe("touch joystick vector mapping", () => {
  it("ignores tiny thumb tremors inside the deadzone", () => {
    const idle = stickVector(2, -2, 36);
    expect(idle.ahead).toBe(0);
    expect(idle.aside).toBe(0);
    expect(idle.run).toBe(false);
  });

  it("maps upward drag to forward walk and full push to run", () => {
    const walk = stickVector(0, -20, 36);
    expect(walk.ahead).toBeGreaterThan(0.4);
    expect(walk.ahead).toBeLessThan(0.7);
    expect(walk.aside).toBe(0);
    expect(walk.run).toBe(false);

    const sprint = stickVector(0, -60, 36);
    expect(sprint.ahead).toBeCloseTo(1, 5);
    expect(sprint.aside).toBe(0);
    expect(sprint.run).toBe(true);
    expect(sprint.offsetY).toBeCloseTo(-36, 5);
  });

  it("clamps diagonal drags to the stick rim and preserves heading", () => {
    const diag = stickVector(50, 50, 36);
    expect(Math.hypot(diag.offsetX, diag.offsetY)).toBeCloseTo(36, 4);
    expect(diag.ahead).toBeCloseTo(-Math.SQRT1_2, 4);
    expect(diag.aside).toBeCloseTo(Math.SQRT1_2, 4);
    expect(diag.run).toBe(true);
  });
});
