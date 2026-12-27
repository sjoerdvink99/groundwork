import { useMemo } from "react";
import { TOULMIN_COLORS } from "@/lib/colors";
import { useSelectionStore } from "@/stores/selection-store";
import type { DocumentReader, ReaderComponent } from "@/lib/types";
import { documentCoverage, type CoverageSegment, type DocumentCoverage } from "../coverage";

interface SegmentProps {
  segment: CoverageSegment;
  color: string;
  active: boolean;
  dimmed: boolean;
  onJump: (argumentId: string) => void;
}

function SpineSegment({ segment, color, active, dimmed, onJump }: SegmentProps) {
  return (
    <button
      onClick={() => onJump(segment.argumentId)}
      aria-label="Jump to passage"
      title={`Passage at ${Math.round(segment.offset * 100)}% through the document. Click to jump.`}
      className="absolute inset-y-0 rounded-[1px] transition-opacity"
      style={{
        left: `${segment.offset * 100}%`,
        width: `${segment.size * 100}%`,
        backgroundColor: color,
        opacity: active ? 1 : dimmed ? 0.2 : 0.55,
      }}
    />
  );
}

const NOTABLE_GAP = 0.15;

function summary(coverage: DocumentCoverage): string {
  const base = `${coverage.segments.length} passages · ${Math.round(
    coverage.coveredFraction * 100,
  )}% carries an argument`;
  const gap = coverage.largestGap;
  if (!gap || gap.size < NOTABLE_GAP) return base;
  return `${base} · longest stretch without one: ${Math.round(gap.size * 100)}%`;
}

interface Props {
  reader: DocumentReader;
  colorOf: (component: ReaderComponent) => string;
  onJump: (argumentId: string) => void;
}

export function DocumentSpine({ reader, colorOf, onJump }: Props) {
  const selectedArgumentIds = useSelectionStore((s) => s.selectedArgumentIds);
  const coverage = useMemo(
    () => documentCoverage(reader.passages, reader.extent),
    [reader.passages, reader.extent],
  );
  const claims = useMemo(
    () =>
      new Map(
        reader.components
          .filter((c) => c.component_type === "claim")
          .map((claim) => [claim.argument_id, claim]),
      ),
    [reader.components],
  );

  if (coverage.segments.length === 0) return null;

  const anySelected = selectedArgumentIds.size > 0;

  return (
    <div>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
        {coverage.segments.map((segment) => {
          const claim = claims.get(segment.argumentId);
          const active = selectedArgumentIds.has(segment.argumentId);
          return (
            <SpineSegment
              key={segment.argumentId}
              segment={segment}
              color={claim ? colorOf(claim) : TOULMIN_COLORS.claim}
              active={active}
              dimmed={anySelected && !active}
              onJump={onJump}
            />
          );
        })}
      </div>
      <p className="mt-1.5 truncate text-[10px] text-muted-foreground">{summary(coverage)}</p>
    </div>
  );
}
