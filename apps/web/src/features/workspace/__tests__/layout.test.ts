import { describe, expect, it } from "vitest";
import { layoutArgument, layoutArgumentContext } from "../layout";

describe("layoutArgumentContext", () => {
  it("stacks siblings in Toulmin order in a column left of the anchor", () => {
    const positions = layoutArgumentContext({ x: 400, y: 300 }, [
      { componentId: "r", componentType: "rebuttal" },
      { componentId: "g", componentType: "grounds" },
      { componentId: "w", componentType: "warrant" },
    ]);
    const xs = [...positions.values()].map((p) => p.x);
    expect(new Set(xs)).toEqual(new Set([148]));
    expect(positions.get("g")!.y).toBeLessThan(positions.get("w")!.y);
    expect(positions.get("w")!.y).toBeLessThan(positions.get("r")!.y);
  });

  it("centers the column vertically on the anchor", () => {
    const positions = layoutArgumentContext({ x: 0, y: 100 }, [
      { componentId: "g", componentType: "grounds" },
      { componentId: "w", componentType: "warrant" },
      { componentId: "b", componentType: "backing" },
    ]);
    const ys = [...positions.values()].map((p) => p.y);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBe(100);
  });

  it("handles a single sibling by placing it beside the anchor", () => {
    const positions = layoutArgumentContext({ x: 10, y: 20 }, [
      { componentId: "g", componentType: "grounds" },
    ]);
    expect(positions.get("g")).toEqual({ x: -242, y: 20 });
  });
});

describe("layoutArgument", () => {
  it("splits components into the two-column Toulmin layout", () => {
    const positions = layoutArgument([
      { componentId: "c", componentType: "claim" },
      { componentId: "g", componentType: "grounds" },
    ]);
    expect(positions.get("g")!.x).toBeLessThan(positions.get("c")!.x);
  });
});
