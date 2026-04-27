import type { ToulminComponentType } from "@/lib/types";

export const MARK_INK = "#64748B";

export type MarkShape = "circle" | "square" | "triangle" | "diamond" | "bar" | "wedge";

export const TOULMIN_SHAPES: Record<ToulminComponentType, MarkShape> = {
  claim: "circle",
  grounds: "square",
  warrant: "triangle",
  backing: "diamond",
  qualifier: "bar",
  rebuttal: "wedge",
};

export const TOULMIN_LETTERS: Record<ToulminComponentType, string> = {
  claim: "C",
  grounds: "G",
  warrant: "W",
  backing: "B",
  qualifier: "Q",
  rebuttal: "R",
};

export const SHAPE_NAMES: Record<MarkShape, string> = {
  circle: "circle",
  square: "square",
  triangle: "triangle",
  diamond: "diamond",
  bar: "bar",
  wedge: "inverted triangle",
};

const SQUARE_HALF = 0.886;
const DIAMOND_HALF = 1.2533;
const TRIANGLE_R = 1.5551;
const BAR_HALF_W = 1.35;
const BAR_HALF_H = 0.65;
const TRIANGLE_COS = 0.866;
const TRIANGLE_SIN = 0.5;

const EXTENTS: Record<MarkShape, number> = {
  circle: 1,
  square: SQUARE_HALF * Math.SQRT2,
  diamond: DIAMOND_HALF,
  triangle: TRIANGLE_R,
  wedge: TRIANGLE_R,
  bar: BAR_HALF_W,
};

export const MARK_EXTENT = TRIANGLE_R;

export function markExtent(shape: MarkShape): number {
  return EXTENTS[shape];
}

export function markRadius(box: number): number {
  return box / 2 / MARK_EXTENT;
}

function polygonPoints(shape: MarkShape, r: number): [number, number][] | null {
  switch (shape) {
    case "square": {
      const h = SQUARE_HALF * r;
      return [
        [-h, -h],
        [h, -h],
        [h, h],
        [-h, h],
      ];
    }
    case "diamond": {
      const h = DIAMOND_HALF * r;
      return [
        [0, -h],
        [h, 0],
        [0, h],
        [-h, 0],
      ];
    }
    case "triangle": {
      const R = TRIANGLE_R * r;
      return [
        [0, -R],
        [TRIANGLE_COS * R, TRIANGLE_SIN * R],
        [-TRIANGLE_COS * R, TRIANGLE_SIN * R],
      ];
    }
    case "wedge": {
      const R = TRIANGLE_R * r;
      return [
        [0, R],
        [-TRIANGLE_COS * R, -TRIANGLE_SIN * R],
        [TRIANGLE_COS * R, -TRIANGLE_SIN * R],
      ];
    }
    default:
      return null;
  }
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

export function markPath(shape: MarkShape, cx: number, cy: number, r: number): string {
  if (shape === "circle") {
    return `M ${round(cx - r)} ${round(cy)} a ${round(r)} ${round(r)} 0 1 0 ${round(r * 2)} 0 a ${round(r)} ${round(r)} 0 1 0 ${round(-r * 2)} 0 Z`;
  }
  if (shape === "bar") {
    const w = BAR_HALF_W * r;
    const h = BAR_HALF_H * r;
    const left = round(cx - w + h);
    const right = round(cx + w - h);
    return `M ${left} ${round(cy - h)} H ${right} A ${round(h)} ${round(h)} 0 0 1 ${right} ${round(cy + h)} H ${left} A ${round(h)} ${round(h)} 0 0 1 ${left} ${round(cy - h)} Z`;
  }
  const points = polygonPoints(shape, r)!;
  return `${points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"} ${round(cx + x)} ${round(cy + y)}`)
    .join(" ")} Z`;
}

export function traceMark(
  ctx: CanvasRenderingContext2D,
  shape: MarkShape,
  cx: number,
  cy: number,
  r: number,
): void {
  ctx.beginPath();
  if (shape === "circle") {
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    return;
  }
  if (shape === "bar") {
    const w = BAR_HALF_W * r;
    const h = BAR_HALF_H * r;
    ctx.moveTo(cx - w + h, cy - h);
    ctx.lineTo(cx + w - h, cy - h);
    ctx.arc(cx + w - h, cy, h, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(cx - w + h, cy + h);
    ctx.arc(cx - w + h, cy, h, Math.PI / 2, -Math.PI / 2);
    ctx.closePath();
    return;
  }
  const points = polygonPoints(shape, r)!;
  points.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(cx + x, cy + y);
    else ctx.lineTo(cx + x, cy + y);
  });
  ctx.closePath();
}

export function shapeOf(type: ToulminComponentType): MarkShape {
  return TOULMIN_SHAPES[type];
}
