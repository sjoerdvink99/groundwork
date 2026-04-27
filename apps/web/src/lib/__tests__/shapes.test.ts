import { describe, expect, it, vi } from "vitest";
import { TOULMIN_COMPONENT_ORDER } from "../constants";
import {
  MARK_EXTENT,
  markExtent,
  markPath,
  markRadius,
  SHAPE_NAMES,
  TOULMIN_SHAPES,
  traceMark,
  type MarkShape,
} from "../shapes";

const SHAPES = Object.values(TOULMIN_SHAPES) as MarkShape[];

describe("TOULMIN_SHAPES", () => {
  it("gives every Toulmin component its own shape", () => {
    expect(SHAPES).toHaveLength(TOULMIN_COMPONENT_ORDER.length);
    expect(new Set(SHAPES).size).toBe(TOULMIN_COMPONENT_ORDER.length);
  });

  it("names every shape it uses", () => {
    for (const shape of SHAPES) expect(SHAPE_NAMES[shape]).toBeTruthy();
  });
});

describe("markPath", () => {
  it("emits a closed path for every shape", () => {
    for (const shape of SHAPES) {
      const d = markPath(shape, 10, 10, 4);
      expect(d.startsWith("M")).toBe(true);
      expect(d.trimEnd().endsWith("Z")).toBe(true);
    }
  });

  it("keeps every mark inside its box at the fitted radius", () => {
    const box = 24;
    for (const shape of SHAPES) {
      expect(markRadius(box) * markExtent(shape)).toBeLessThanOrEqual(box / 2 + 0.01);
    }
  });

  it("fits the tallest mark to the full box", () => {
    expect(markRadius(24) * MARK_EXTENT).toBeCloseTo(12);
    expect(Math.max(...SHAPES.map(markExtent))).toBeCloseTo(MARK_EXTENT);
  });
});

describe("traceMark", () => {
  it("starts a fresh path for every shape", () => {
    for (const shape of SHAPES) {
      const ctx = {
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        arc: vi.fn(),
        closePath: vi.fn(),
      };
      traceMark(ctx as unknown as CanvasRenderingContext2D, shape, 5, 5, 3);
      expect(ctx.beginPath).toHaveBeenCalledOnce();
      expect(ctx.moveTo.mock.calls.length + ctx.arc.mock.calls.length).toBeGreaterThan(0);
    }
  });
});
