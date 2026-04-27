export interface HullPoint {
  x: number;
  y: number;
}

function cross(o: HullPoint, a: HullPoint, b: HullPoint): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

export function convexHull(points: HullPoint[]): HullPoint[] {
  if (points.length <= 2) return [...points];
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const lower: HullPoint[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: HullPoint[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

export function expandHull(hull: HullPoint[], pad: number): HullPoint[] {
  if (hull.length === 0) return [];
  const cx = hull.reduce((s, p) => s + p.x, 0) / hull.length;
  const cy = hull.reduce((s, p) => s + p.y, 0) / hull.length;
  return hull.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * pad, y: p.y + (dy / len) * pad };
  });
}

export type HullRegion =
  | { kind: "circle"; cx: number; cy: number; r: number }
  | { kind: "polygon"; vertices: HullPoint[] };

function circlePath(cx: number, cy: number, r: number): string {
  return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0 Z`;
}

export function hullRegion(points: HullPoint[], pad: number): HullRegion | null {
  if (points.length === 0) return null;
  if (points.length === 1) {
    return { kind: "circle", cx: points[0].x, cy: points[0].y, r: pad };
  }
  const hull = expandHull(convexHull(points), pad);
  if (hull.length < 3) {
    const [a, b] = hull.length === 2 ? hull : [points[0], points[1]];
    return {
      kind: "circle",
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
      r: Math.hypot(b.x - a.x, b.y - a.y) / 2 + pad * 0.4,
    };
  }
  return { kind: "polygon", vertices: hull };
}

export function regionPath(region: HullRegion): string {
  if (region.kind === "circle") return circlePath(region.cx, region.cy, region.r);
  const hull = region.vertices;
  const mids = hull.map((p, i) => {
    const next = hull[(i + 1) % hull.length];
    return { x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 };
  });
  let d = `M ${mids[mids.length - 1].x.toFixed(1)} ${mids[mids.length - 1].y.toFixed(1)}`;
  for (let i = 0; i < hull.length; i++) {
    const v = hull[i];
    const m = mids[i];
    d += ` Q ${v.x.toFixed(1)} ${v.y.toFixed(1)} ${m.x.toFixed(1)} ${m.y.toFixed(1)}`;
  }
  return `${d} Z`;
}

export function regionContains(region: HullRegion, point: HullPoint): boolean {
  if (region.kind === "circle") {
    return Math.hypot(point.x - region.cx, point.y - region.cy) <= region.r;
  }
  const v = region.vertices;
  let inside = false;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    const intersects =
      v[i].y > point.y !== v[j].y > point.y &&
      point.x < ((v[j].x - v[i].x) * (point.y - v[i].y)) / (v[j].y - v[i].y) + v[i].x;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function regionArea(region: HullRegion): number {
  if (region.kind === "circle") return Math.PI * region.r * region.r;
  const v = region.vertices;
  let sum = 0;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    sum += (v[j].x + v[i].x) * (v[j].y - v[i].y);
  }
  return Math.abs(sum / 2);
}

export function hullPath(points: HullPoint[], pad: number): string {
  const region = hullRegion(points, pad);
  return region ? regionPath(region) : "";
}

export function hullTop(points: HullPoint[]): HullPoint | null {
  if (points.length === 0) return null;
  return points.reduce((top, p) => (p.y < top.y ? p : top), points[0]);
}
