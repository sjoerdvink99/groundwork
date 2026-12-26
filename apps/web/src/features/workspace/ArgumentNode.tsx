import { memo, useEffect, useRef } from "react";
import { useUpdateNodeInternals, type Node, type NodeProps } from "@xyflow/react";
import { Expand } from "lucide-react";
import { MARK_INK } from "@/lib/shapes";
import { useSelectionStore } from "@/stores/selection-store";
import { useLensStore, type LensStance } from "@/stores/lens-store";
import { ConnectHandles } from "./ConnectHandles";
import { FloatingMenuButton } from "./NodeActions";
import { StanceChip } from "./glyphs";
import { donutSegments, type CompositionEntry } from "./collapse";
import { gist, useCounterScale, useZoomTier } from "./zoom-tier";

const INK = "var(--color-primary)";

const SIZE = 108;
const CENTER = SIZE / 2;
const RING_RADIUS = 46;
const RING_WIDTH = 8;
const RING_GAP = 5;
const CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const GLYPH_MAX_SCALE = 1.9;

interface ArgumentNodeData extends Record<string, unknown> {
  argumentId: string;
  claimText: string;
  composition: CompositionEntry[];
  foldedCount: number;
  sharedCount: number;
  onExpand: (argumentId: string) => void;
}

export type ArgumentFlowNode = Node<ArgumentNodeData, "argumentNode">;

function compositionLabel(composition: CompositionEntry[]): string {
  return composition.map((entry) => `${entry.count} ${entry.componentType}`).join(" · ");
}

function CompositionDonut({ composition }: { composition: CompositionEntry[] }) {
  const segments = donutSegments(composition, CIRCUMFERENCE, RING_GAP);
  return (
    <svg width={SIZE} height={SIZE} className="absolute inset-0" aria-hidden>
      <circle
        cx={CENTER}
        cy={CENTER}
        r={RING_RADIUS}
        fill="none"
        stroke="var(--color-muted)"
        strokeWidth={RING_WIDTH}
      />
      {segments.map((segment) => (
        <circle
          key={segment.componentType}
          cx={CENTER}
          cy={CENTER}
          r={RING_RADIUS}
          fill="none"
          stroke={MARK_INK}
          strokeWidth={RING_WIDTH}
          strokeLinecap="butt"
          strokeDasharray={`${segment.length} ${CIRCUMFERENCE - segment.length}`}
          strokeDashoffset={-segment.offset}
          transform={`rotate(-90 ${CENTER} ${CENTER})`}
        />
      ))}
    </svg>
  );
}

function ArgumentNodeComponent({ id, data, selected }: NodeProps<ArgumentFlowNode>) {
  const tier = useZoomTier();
  const glyphScale = useCounterScale(24, 20, GLYPH_MAX_SCALE);
  const captionScale = useCounterScale(12, 11, 2.2);
  const setHoveredArgument = useSelectionStore((s) => s.setHoveredArgument);
  const isHoverLinked = useSelectionStore(
    (s) => s.hoveredArgumentId !== null && s.hoveredArgumentId === data.argumentId,
  );
  const lensStance: LensStance | null = useLensStore(
    (s) => s.lens?.stanceByArgument[data.argumentId] ?? null,
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const updateNodeInternals = useUpdateNodeInternals();
  const scale = tier === "overview" ? glyphScale : 1;

  useEffect(() => {
    updateNodeInternals(id);
  }, [id, scale, updateNodeInternals]);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      const store = useSelectionStore.getState();
      if (store.hoveredArgumentId === data.argumentId) store.setHoveredArgument(null);
    },
    [data.argumentId],
  );

  function handleMouseEnter() {
    timerRef.current = setTimeout(() => setHoveredArgument(data.argumentId), 300);
  }

  function handleMouseLeave() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setHoveredArgument(null);
  }

  const summary = compositionLabel(data.composition);
  const glyphRadius = (SIZE / 2) * scale;
  const cornerOffset = glyphRadius * Math.SQRT1_2;

  return (
    <div
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="gw-pop-in group relative"
      style={{ width: SIZE, height: SIZE }}
      title={`Collapsed argument · ${summary}${data.sharedCount > 0 ? ` · ${data.sharedCount} shared with other arguments` : ""} · double-click to expand`}
    >
      <div
        className="absolute inset-0 origin-center transition-transform duration-200"
        style={{ transform: `scale(${scale})` }}
      >
        <span
          aria-hidden
          className="absolute rounded-full border border-border bg-card"
          style={{ inset: 7, transform: "translate(5px, 5px)" }}
        />
        <span
          aria-hidden
          className="absolute rounded-full border border-border bg-card"
          style={{ inset: 7, transform: "translate(2.5px, 2.5px)" }}
        />

        <div
          className={`absolute inset-0 rounded-full bg-card transition-shadow ${
            selected ? "ring-2 ring-primary/70" : "group-hover:shadow-lg"
          }`}
          style={{
            boxShadow:
              isHoverLinked && !selected
                ? `0 0 0 2px ${INK}, 0 0 16px 2px color-mix(in oklch, ${INK} 45%, transparent)`
                : undefined,
          }}
        />
        <CompositionDonut composition={data.composition} />

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[20px] font-bold leading-none tabular-nums text-foreground">
            {data.foldedCount}
          </span>
          <span className="mt-0.5 text-[8px] font-semibold uppercase tracking-wide text-muted-foreground">
            argument
          </span>
        </div>
        <ConnectHandles color={INK} />
      </div>

      <button
        onClick={(e) => {
          e.stopPropagation();
          data.onExpand(data.argumentId);
        }}
        className="nodrag absolute rounded-full border border-border bg-card p-1 text-muted-foreground opacity-0 shadow-sm transition-all hover:text-foreground group-hover:opacity-100"
        style={{
          left: SIZE / 2 + cornerOffset,
          top: SIZE / 2 - cornerOffset,
          transform: "translate(-50%, -50%)",
        }}
        title="Expand argument"
      >
        <Expand size={10} />
      </button>
      <FloatingMenuButton />

      <div
        className="origin-top pointer-events-none absolute left-1/2 w-[176px] pt-1.5 text-center transition-transform duration-200"
        style={{
          top: SIZE / 2 + glyphRadius,
          transform:
            tier === "overview" ? `translateX(-50%) scale(${captionScale})` : "translateX(-50%)",
        }}
        aria-label={`Collapsed argument: ${summary}`}
      >
        <p
          className={`font-medium leading-snug text-foreground ${
            tier === "min" || tier === "overview"
              ? "line-clamp-3 text-[13px]"
              : "line-clamp-2 text-[10px]"
          }`}
        >
          {gist(data.claimText, tier === "min" || tier === "overview" ? 12 : 10)}
        </p>
        {(lensStance || data.sharedCount > 0) && (
          <div className="mt-1 flex items-center justify-center gap-1.5">
            {lensStance && <StanceChip stance={lensStance} />}
            {data.sharedCount > 0 && (
              <span className="text-[8px] font-medium text-muted-foreground/70">
                {data.sharedCount} shared
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export const ArgumentNode = memo(ArgumentNodeComponent);
