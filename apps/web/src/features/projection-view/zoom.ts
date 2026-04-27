export interface Transform {
  k: number;
  x: number;
  y: number;
}

export interface ZoomBounds {
  minK: number;
  maxK: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const IDENTITY: Transform = { k: 1, x: 0, y: 0 };

function clamp(v: number, lo: number, hi: number): number {
  return lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v));
}

export function clampTransform(t: Transform, b: ZoomBounds): Transform {
  const k = clamp(t.k, b.minK, b.maxK);
  const x = clamp(t.x, b.right * (1 - k), b.left * (1 - k));
  const y = clamp(t.y, b.bottom * (1 - k), b.top * (1 - k));
  return { k, x, y };
}

export function zoomAtPoint(
  t: Transform,
  factor: number,
  px: number,
  py: number,
  b: ZoomBounds,
): Transform {
  const k = clamp(t.k * factor, b.minK, b.maxK);
  const x = px - ((px - t.x) / t.k) * k;
  const y = py - ((py - t.y) / t.k) * k;
  return clampTransform({ k, x, y }, b);
}

export function panBy(t: Transform, dx: number, dy: number, b: ZoomBounds): Transform {
  return clampTransform({ k: t.k, x: t.x + dx, y: t.y + dy }, b);
}
