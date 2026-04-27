import {
  MARK_INK,
  markPath,
  markRadius,
  SHAPE_NAMES,
  TOULMIN_LETTERS,
  TOULMIN_SHAPES,
  type MarkShape,
} from "@/lib/shapes";
import type { ToulminComponentType } from "@/lib/types";

export type KindMarkVariant = "solid" | "outline" | "ghost";

const LETTER_BASE_SHIFT = 0.1;

function apexShift(shape: MarkShape): number {
  if (shape === "triangle") return LETTER_BASE_SHIFT;
  if (shape === "wedge") return -LETTER_BASE_SHIFT;
  return 0;
}

interface Props {
  type: ToulminComponentType;
  size?: number;
  variant?: KindMarkVariant;
  color?: string;
  strokeWidth?: number;
  className?: string;
  title?: string;
  letter?: boolean;
}

export function KindMark({
  type,
  size = 12,
  variant = "solid",
  color,
  strokeWidth = 1.25,
  className,
  title,
  letter = false,
}: Props) {
  const shape = TOULMIN_SHAPES[type];
  const ink = color ?? MARK_INK;
  const inset = variant === "solid" ? 0 : strokeWidth / 2;
  const d = markPath(shape, size / 2, size / 2, markRadius(size - inset * 2));
  const label = title ?? `${type} — ${SHAPE_NAMES[shape]}`;
  const shapeRadius = (size - inset * 2) / 2;
  const letterY = size / 2 + apexShift(shape) * shapeRadius;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className={`shrink-0 ${className ?? ""}`}
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      <path
        d={d}
        fill={
          variant === "solid"
            ? ink
            : variant === "outline"
              ? `color-mix(in oklch, ${ink} 18%, transparent)`
              : "none"
        }
        stroke={variant === "solid" ? "none" : variant === "outline" ? ink : "currentColor"}
        strokeWidth={variant === "solid" ? 0 : strokeWidth}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {letter && (
        <text
          x={size / 2}
          y={letterY}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={size * 0.5}
          fontWeight={700}
          fill={variant === "solid" ? "#fff" : ink}
          style={{ pointerEvents: "none" }}
        >
          {TOULMIN_LETTERS[type]}
        </text>
      )}
    </svg>
  );
}
