import { createPortal } from "react-dom";
import { markPath, markRadius, TOULMIN_SHAPES } from "@/lib/shapes";
import type { ToulminComponentType } from "@/lib/types";

interface Props {
  x: number;
  y: number;
  componentType: ToulminComponentType;
  label: string;
  flipX: boolean;
  flipY: boolean;
}

export function CrossHoverMarker({ x, y, componentType, label, flipX, flipY }: Props) {
  return createPortal(
    <div
      className="pointer-events-none"
      style={{
        position: "fixed",
        left: x,
        top: y,
        zIndex: 9999,
      }}
    >
      <span className="absolute -translate-x-1/2 -translate-y-1/2">
        <span
          className="block h-9 w-9 animate-ping rounded-full"
          style={{
            background: "var(--color-primary)",
            opacity: 0.28,
            animationDuration: "1.1s",
          }}
        />
      </span>
      <svg
        width={26}
        height={26}
        viewBox="0 0 26 26"
        className="absolute -translate-x-1/2 -translate-y-1/2"
        aria-hidden
      >
        <path
          d={markPath(TOULMIN_SHAPES[componentType], 13, 13, markRadius(24))}
          fill="none"
          stroke="var(--color-card)"
          strokeWidth={5}
          strokeLinejoin="round"
        />
        <path
          d={markPath(TOULMIN_SHAPES[componentType], 13, 13, markRadius(24))}
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth={2.25}
          strokeLinejoin="round"
        />
      </svg>
      <span
        className="absolute max-w-[190px] truncate rounded-md border bg-card px-1.5 py-0.5 text-[9px] font-semibold shadow-sm"
        style={{
          color: "var(--color-foreground)",
          borderColor: "color-mix(in oklch, var(--color-primary) 45%, transparent)",
          left: flipX ? undefined : 14,
          right: flipX ? 14 : undefined,
          top: flipY ? undefined : 12,
          bottom: flipY ? 12 : undefined,
        }}
      >
        {label}
      </span>
    </div>,
    document.body,
  );
}
