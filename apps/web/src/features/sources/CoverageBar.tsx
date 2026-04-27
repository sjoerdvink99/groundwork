import { useMemo } from "react";
import { useSelectionStore } from "@/stores/selection-store";
import type { ArgumentSpan } from "@/lib/types";
import { documentCoverage } from "./coverage";

export function CoverageBar({ spans }: { spans: ArgumentSpan[] }) {
  const hoveredArgumentId = useSelectionStore((s) => s.hoveredArgumentId);
  const coverage = useMemo(() => documentCoverage(spans), [spans]);

  if (coverage.segments.length === 0) return null;

  return (
    <div
      title={`${coverage.segments.length} passages · ${Math.round(
        coverage.coveredFraction * 100,
      )}% carries an argument`}
      className="relative mt-1 h-[3px] w-full overflow-hidden rounded-full bg-muted"
    >
      {coverage.segments.map((segment) => (
        <span
          key={segment.argumentId}
          className={`absolute inset-y-0 rounded-[1px] ${
            segment.argumentId === hoveredArgumentId ? "bg-primary" : "bg-foreground/25"
          }`}
          style={{ left: `${segment.offset * 100}%`, width: `${segment.size * 100}%` }}
        />
      ))}
    </div>
  );
}
