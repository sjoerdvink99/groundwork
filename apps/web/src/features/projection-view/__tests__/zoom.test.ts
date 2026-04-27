import { describe, expect, it } from "vitest";
import { clampTransform, IDENTITY, panBy, zoomAtPoint, type ZoomBounds } from "../zoom";

const bounds: ZoomBounds = { minK: 1, maxK: 8, left: 10, right: 210, top: 10, bottom: 110 };

describe("clampTransform", () => {
  it("clamps k to the allowed range", () => {
    expect(clampTransform({ k: 0.2, x: 0, y: 0 }, bounds).k).toBe(1);
    expect(clampTransform({ k: 99, x: 0, y: 0 }, bounds).k).toBe(8);
  });

  it("forces no pan at k=1", () => {
    const t = clampTransform({ k: 1, x: 50, y: -30 }, bounds);
    expect(t.x).toBe(0);
    expect(t.y).toBe(0);
  });

  it("keeps the plot covering the viewport when zoomed", () => {
    const k = 2;
    const t = clampTransform({ k, x: 9999, y: 9999 }, bounds);
    expect(bounds.left * k + t.x).toBeLessThanOrEqual(bounds.left + 0.001);
    expect(bounds.right * k + t.x).toBeGreaterThanOrEqual(bounds.right - 0.001);
  });
});

describe("zoomAtPoint", () => {
  it("keeps the cursor anchored to the same data point", () => {
    const px = 120;
    const py = 60;
    const t = zoomAtPoint(IDENTITY, 2, px, py, bounds);
    const dataX = (px - IDENTITY.x) / IDENTITY.k;
    expect(dataX * t.k + t.x).toBeCloseTo(px);
  });

  it("respects the max zoom", () => {
    let t = IDENTITY;
    for (let i = 0; i < 20; i++) t = zoomAtPoint(t, 2, 100, 60, bounds);
    expect(t.k).toBe(8);
  });
});

describe("panBy", () => {
  it("does not move the view at k=1", () => {
    const t = panBy(IDENTITY, 40, 40, bounds);
    expect(t.x).toBe(0);
    expect(t.y).toBe(0);
  });

  it("shifts within bounds when zoomed", () => {
    const zoomed = zoomAtPoint(IDENTITY, 4, 110, 60, bounds);
    const panned = panBy(zoomed, -5, -5, bounds);
    expect(panned.x).toBeLessThanOrEqual(bounds.left * (1 - panned.k) + 0.001);
    expect(panned.x).toBeGreaterThanOrEqual(bounds.right * (1 - panned.k) - 0.001);
  });
});
