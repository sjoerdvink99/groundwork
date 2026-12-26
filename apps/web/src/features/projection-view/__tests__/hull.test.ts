import { describe, expect, it } from "vitest";
import {
  regionPath,
  convexHull,
  expandHull,
  hullRegion,
  hullTop,
  regionArea,
  regionContains,
} from "../hull";

describe("convexHull", () => {
  it("returns the points unchanged when there are fewer than three", () => {
    const points = [{ x: 1, y: 2 }];
    expect(convexHull(points)).toEqual(points);
  });

  it("drops interior points", () => {
    const hull = convexHull([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
      { x: 5, y: 5 },
    ]);
    expect(hull).toHaveLength(4);
    expect(hull).not.toContainEqual({ x: 5, y: 5 });
  });

  it("collapses collinear points onto the extremes", () => {
    const hull = convexHull([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ]);
    expect(hull).toHaveLength(2);
  });
});

describe("expandHull", () => {
  it("pushes every vertex away from the centroid by the pad", () => {
    const square = [
      { x: -1, y: -1 },
      { x: 1, y: -1 },
      { x: 1, y: 1 },
      { x: -1, y: 1 },
    ];
    const expanded = expandHull(square, Math.SQRT2);
    for (const p of expanded) {
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(Math.SQRT2 * 2, 5);
    }
  });

  it("returns nothing for an empty hull", () => {
    expect(expandHull([], 10)).toEqual([]);
  });
});

describe("the outline of a hull region", () => {
  const outline = (points: { x: number; y: number }[], pad: number) => {
    const region = hullRegion(points, pad);
    return region ? regionPath(region) : "";
  };

  it("draws a circle around a single point", () => {
    const path = outline([{ x: 10, y: 10 }], 5);
    expect(path.startsWith("M 5 10 a 5 5")).toBe(true);
    expect(path.endsWith("Z")).toBe(true);
  });

  it("draws a capsule-ish circle for two points", () => {
    const path = outline(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      4,
    );
    expect(path).toContain("a");
    expect(path.endsWith("Z")).toBe(true);
  });

  it("draws a closed quadratic blob for three or more points", () => {
    const path = outline(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 5, y: 10 },
      ],
      6,
    );
    expect(path.startsWith("M ")).toBe(true);
    expect((path.match(/Q /g) ?? []).length).toBe(3);
    expect(path.endsWith("Z")).toBe(true);
  });

  it("returns an empty path for no points", () => {
    expect(outline([], 5)).toBe("");
  });
});

describe("regionContains", () => {
  const square = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ];

  it("hits anywhere inside the bubble, not just on its label", () => {
    const region = hullRegion(square, 10)!;
    expect(region.kind).toBe("polygon");
    expect(regionContains(region, { x: 50, y: 50 })).toBe(true);
    expect(regionContains(region, { x: 2, y: 98 })).toBe(true);
  });

  it("misses points outside the padded bubble", () => {
    const region = hullRegion(square, 10)!;
    expect(regionContains(region, { x: -40, y: 50 })).toBe(false);
    expect(regionContains(region, { x: 50, y: 200 })).toBe(false);
  });

  it("includes the padding ring around the outermost members", () => {
    const region = hullRegion(square, 20)!;
    expect(regionContains(region, { x: 50, y: -8 })).toBe(true);
  });

  it("treats a single-member theme as a circle of the pad radius", () => {
    const region = hullRegion([{ x: 10, y: 10 }], 12)!;
    expect(region).toEqual({ kind: "circle", cx: 10, cy: 10, r: 12 });
    expect(regionContains(region, { x: 18, y: 10 })).toBe(true);
    expect(regionContains(region, { x: 30, y: 10 })).toBe(false);
  });

  it("treats a two-member theme as a circle spanning both", () => {
    const region = hullRegion(
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
      ],
      10,
    )!;
    expect(region.kind).toBe("circle");
    expect(regionContains(region, { x: 20, y: 0 })).toBe(true);
    expect(regionContains(region, { x: 20, y: 90 })).toBe(false);
  });

  it("returns no region for a theme with no members", () => {
    expect(hullRegion([], 10)).toBeNull();
  });
});

describe("regionArea", () => {
  it("lets a smaller nested theme win the hit test", () => {
    const big = hullRegion(
      [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
        { x: 200, y: 200 },
        { x: 0, y: 200 },
      ],
      0,
    )!;
    const small = hullRegion(
      [
        { x: 90, y: 90 },
        { x: 110, y: 90 },
        { x: 110, y: 110 },
        { x: 90, y: 110 },
      ],
      0,
    )!;
    expect(regionArea(small)).toBeLessThan(regionArea(big));
    expect(regionContains(big, { x: 100, y: 100 })).toBe(true);
    expect(regionContains(small, { x: 100, y: 100 })).toBe(true);
  });

  it("measures a circle region", () => {
    expect(regionArea({ kind: "circle", cx: 0, cy: 0, r: 10 })).toBeCloseTo(Math.PI * 100, 5);
  });
});

describe("hullTop", () => {
  it("finds the topmost point", () => {
    expect(
      hullTop([
        { x: 0, y: 5 },
        { x: 3, y: 1 },
        { x: 9, y: 8 },
      ]),
    ).toEqual({ x: 3, y: 1 });
  });

  it("returns null for no points", () => {
    expect(hullTop([])).toBeNull();
  });
});
