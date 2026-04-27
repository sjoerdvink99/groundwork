import { describe, expect, it } from "vitest";
import { placeResultNode } from "../result-layout";

describe("placeResultNode", () => {
  it("keeps the desired spot when the column is empty", () => {
    expect(placeResultNode({ x: 800, y: 460 }, [])).toEqual({ x: 800, y: 460 });
  });

  it("pushes a colliding result below the one already there", () => {
    const placed = placeResultNode({ x: 800, y: 500 }, [{ x: 800, y: 460 }]);
    expect(placed.x).toBe(800);
    expect(placed.y).toBeGreaterThanOrEqual(860);
  });

  it("cascades past a stack of results in the same column", () => {
    const placed = placeResultNode({ x: 800, y: 460 }, [
      { x: 800, y: 460 },
      { x: 800, y: 860 },
    ]);
    expect(placed.y).toBeGreaterThanOrEqual(1260);
  });

  it("ignores results in a distant column", () => {
    expect(placeResultNode({ x: 800, y: 460 }, [{ x: 2000, y: 460 }])).toEqual({ x: 800, y: 460 });
  });

  it("leaves a result alone when it already clears the existing one", () => {
    expect(placeResultNode({ x: 800, y: 1200 }, [{ x: 800, y: 460 }])).toEqual({
      x: 800,
      y: 1200,
    });
  });
});
