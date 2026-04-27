import { useMemo } from "react";
import { TOULMIN_COLORS } from "@/lib/colors";
import { useArgumentHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import { useBridgeColors } from "@/features/projection-view/bridge";
import type { ReaderPassage } from "@/lib/types";
import { documentCoverage, type CoverageSegment, type DocumentCoverage } from "./coverage";

interface SegmentProps {
  segment: CoverageSegment;
  color: string;
  active: boolean;
  dimmed: boolean;
  onJump: (argumentId: string) => void;
}

function SpineSegment({ segment, color, active, dimmed, onJump }: SegmentProps) {
  const hoverProps = useArgumentHover(segment.argumentId);
  return (
    <button
      {...hoverProps}
      onClick={() => onJump(segment.argumentId)}
      aria-label="Jump to passage"
      title={`Passage at ${Math.round(segment.offset * 100)}% through the document — click to jump`}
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

const SCALE_HINT =
  "Positions run from the start of the document to the end of the last extracted passage — the document itself may continue past it.";

interface Props {
  corpusId: string;
  passages: ReaderPassage[];
  onJump: (argumentId: string) => void;
}

export function DocumentSpine({ corpusId, passages, onJump }: Props) {
  const hoveredArgumentId = useSelectionStore((s) => s.hoveredArgumentId);
  const selectedArgumentIds = useSelectionStore((s) => s.selectedArgumentIds);
  const bridgeColors = useBridgeColors(corpusId);

  const coverage = useMemo(() => documentCoverage(passages), [passages]);
  const claimByArgument = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of passages) {
      const claim = p.spans.find((s) => s.component_type === "claim");
      if (claim) map.set(p.argument_id, claim.component_id);
    }
    return map;
  }, [passages]);

  const focused = useMemo(
    () => coverage.segments.find((s) => s.argumentId === hoveredArgumentId) ?? null,
    [coverage.segments, hoveredArgumentId],
  );

  if (coverage.segments.length === 0) return null;

  const anyHighlight = hoveredArgumentId !== null || selectedArgumentIds.size > 0;

  return (
    <div className="border-b bg-card/60 px-4 pb-2 pt-2.5">
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
        {coverage.segments.map((segment) => {
          const claimId = claimByArgument.get(segment.argumentId);
          const active =
            segment.argumentId === hoveredArgumentId || selectedArgumentIds.has(segment.argumentId);
          return (
            <SpineSegment
              key={segment.argumentId}
              segment={segment}
              color={(claimId && bridgeColors.get(claimId)) || TOULMIN_COLORS.claim}
              active={active}
              dimmed={anyHighlight && !active}
              onJump={onJump}
            />
          );
        })}
      </div>
      <p className="mt-1.5 truncate text-[9px] text-muted-foreground/70" title={SCALE_HINT}>
        {focused
          ? `passage at ${Math.round(focused.offset * 100)}% through the document`
          : summary(coverage)}
      </p>
    </div>
  );
}
