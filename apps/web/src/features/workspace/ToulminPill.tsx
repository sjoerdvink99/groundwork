import { memo, useEffect, useRef } from "react";
import { type NodeProps, type Node } from "@xyflow/react";
import { Plus, X } from "lucide-react";
import { KindMark } from "@/components/KindMark";
import type { ToulminComponentType } from "@/lib/types";
import type { Assessment, WorkspaceNodeOrigin } from "@/stores/workspace-store";
import { useSelectionStore } from "@/stores/selection-store";
import { useLensStore, type LensStance } from "@/stores/lens-store";
import { ASSESSMENT_STYLES } from "./assessments";
import { ConnectHandles } from "./ConnectHandles";
import { GlyphToken, StanceChip } from "./glyphs";
import { gist, useCounterScale, useZoomTier } from "./zoom-tier";

export function AssessmentBadge({ assessment, size }: { assessment: Assessment; size: number }) {
  const style = ASSESSMENT_STYLES[assessment];
  const Icon = style.icon;
  return (
    <Icon
      size={size}
      className="shrink-0"
      style={{ color: `var(${style.colorVar})` }}
      aria-label={style.label}
    />
  );
}

const LENS_TINTS: Record<LensStance, string> = {
  support: "var(--color-backing)",
  attack: "var(--color-rebuttal)",
  mixed: "var(--color-warrant)",
};

export interface ToulminPillData extends Record<string, unknown> {
  componentId: string;
  argumentId: string;
  componentType: ToulminComponentType;
  text: string;
  origin: WorkspaceNodeOrigin;
  assessment: Assessment | null;
  groupLabels: string[];
  expandable: number;
  rationale?: string;
  bridgeColor?: string | null;
  keyword?: string | null;
  balanceDock?: "support" | "oppose" | null;
  onExpand: (id: string) => void;
  onRemove: (id: string) => void;
}

function BridgeSwatch({ color }: { color: string }) {
  return (
    <span
      className="h-2 w-2 shrink-0 rounded-full ring-1 ring-inset ring-black/10"
      style={{ backgroundColor: color }}
      title="Matches the active substrate color encoding"
      aria-label="Substrate encoding color"
    />
  );
}

function GroupTags({ labels }: { labels: string[] }) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {labels.map((label) => (
        <span
          key={label}
          className="rounded-sm px-1 py-px text-[8px] font-medium"
          style={{
            color: "var(--color-primary)",
            background: "color-mix(in oklch, var(--color-primary) 10%, transparent)",
          }}
          title={`Analyst theme: ${label}`}
        >
          {label}
        </span>
      ))}
    </div>
  );
}

function ExpandStructureButton({
  id,
  expandable,
  onExpand,
}: {
  id: string;
  expandable: number;
  onExpand: (id: string) => void;
}) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onExpand(id);
      }}
      className="nodrag inline-flex items-center gap-0.5 rounded px-1 py-px text-[9px] font-medium text-muted-foreground/70 transition-colors hover:bg-accent hover:text-foreground"
      title={`Show argument structure — place its ${expandable} other component${expandable === 1 ? "" : "s"} on the canvas`}
    >
      <Plus size={8} />
      {expandable} more
    </button>
  );
}

export type ToulminPillNode = Node<ToulminPillData, "toulminPill">;

function ToulminPillComponent({ id, data, selected }: NodeProps<ToulminPillNode>) {
  const color = "var(--color-primary)";
  const tier = useZoomTier();
  const glyphScale = useCounterScale(44, 40, 2.4);
  const labelScale = useCounterScale(11, 11, 1.4);
  const bodyTransition = "font-size 0.2s ease";
  const setHoveredComponent = useSelectionStore((s) => s.setHoveredComponent);
  const isHoverLinked = useSelectionStore(
    (s) => s.hoveredArgumentId !== null && s.hoveredArgumentId === data.argumentId,
  );
  const lensStance = useLensStore(
    (s) =>
      s.lens?.stanceByComponent[data.componentId] ??
      s.lens?.stanceByArgument[data.argumentId] ??
      null,
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      const store = useSelectionStore.getState();
      if (store.hoveredComponentId === data.componentId) store.setHoveredComponent(null);
    },
    [data.componentId],
  );

  function handleMouseEnter() {
    timerRef.current = setTimeout(() => setHoveredComponent(data.componentId), 300);
  }

  function handleMouseLeave() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setHoveredComponent(null);
  }

  const tint = tier !== "full" && lensStance ? LENS_TINTS[lensStance] : null;

  if (data.balanceDock) {
    const stanceColor =
      data.balanceDock === "support" ? "var(--color-backing)" : "var(--color-rebuttal)";
    if (tier === "overview") {
      return (
        <div className="gw-pill relative" style={{ width: 1, height: 1, opacity: 0 }}>
          <ConnectHandles color={color} />
        </div>
      );
    }
    return (
      <div
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        title={data.text}
        className="gw-pill group relative inline-flex max-w-[168px] items-center gap-1.5 rounded-full bg-card/90 px-2 py-1"
      >
        <ConnectHandles color={color} />
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: stanceColor }} />
        <KindMark type={data.componentType} size={12} />
        <span className="truncate text-[10px] font-medium leading-none text-foreground/80">
          {gist(data.text, 5)}
        </span>
        {data.assessment && <AssessmentBadge assessment={data.assessment} size={11} />}
      </div>
    );
  }

  return (
    <div
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`gw-pill group relative rounded-xl border bg-card shadow-sm transition-shadow ${
        tier === "overview" ? "w-[124px] px-2 py-3" : "w-[204px] px-2.5 py-2"
      } ${selected ? "ring-2 ring-primary/70" : "hover:shadow-md"} ${
        data.assessment === "rejected" ? "opacity-70 saturate-50" : ""
      }`}
      style={{
        ...(tint
          ? {
              background: `color-mix(in oklch, ${tint} 7%, var(--color-card))`,
              borderColor: `color-mix(in oklch, ${tint} 40%, var(--color-border))`,
            }
          : {}),
        ...(isHoverLinked && !selected
          ? {
              boxShadow: `0 0 0 2px ${color}, 0 0 14px 2px color-mix(in oklch, ${color} 45%, transparent)`,
              borderColor: `color-mix(in oklch, ${color} 55%, var(--color-border))`,
            }
          : {}),
      }}
    >
      <ConnectHandles color={color} />
      {tier === "overview" ? (
        <div className="relative flex flex-col items-center">
          <GlyphToken
            componentType={data.componentType}
            keyword={data.keyword ?? gist(data.text, 2)}
            scale={glyphScale}
            stance={lensStance}
          />
          {data.assessment && (
            <span className="absolute -left-1 -top-1">
              <AssessmentBadge assessment={data.assessment} size={14} />
            </span>
          )}
          {data.bridgeColor && (
            <span className="absolute -right-1 -top-1">
              <BridgeSwatch color={data.bridgeColor} />
            </span>
          )}
        </div>
      ) : tier === "min" ? (
        <div className="py-0.5">
          <div className="flex items-center gap-1.5">
            <KindMark type={data.componentType} size={16} />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {data.componentType}
            </span>
            {lensStance && <StanceChip stance={lensStance} size={10} />}
            {data.assessment && <AssessmentBadge assessment={data.assessment} size={13} />}
            {data.bridgeColor && (
              <span className="ml-auto">
                <BridgeSwatch color={data.bridgeColor} />
              </span>
            )}
          </div>
          <p
            className="mt-1 line-clamp-2 font-medium leading-snug text-foreground"
            style={{ fontSize: 15 * labelScale, transition: bodyTransition }}
          >
            {gist(data.text, 10)}
          </p>
          {data.groupLabels.length > 0 && (
            <div className="mt-1 flex items-center gap-1.5">
              <span
                className="rounded-sm px-1 py-px text-[8px] font-semibold tabular-nums"
                style={{
                  color: "var(--color-primary)",
                  background: "color-mix(in oklch, var(--color-primary) 10%, transparent)",
                }}
                title={`Analyst theme${data.groupLabels.length === 1 ? "" : "s"}: ${data.groupLabels.join(", ")}`}
              >
                {data.groupLabels.length} theme{data.groupLabels.length === 1 ? "" : "s"}
              </span>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="mb-1 flex items-center gap-1.5">
            <KindMark
              type={data.componentType}
              size={tier === "full" ? 20 : 12}
              letter={tier === "full"}
            />
            <span
              className={`font-semibold uppercase tracking-wide text-muted-foreground ${
                tier === "full" ? "text-[15px]" : "text-[9px]"
              }`}
            >
              {data.componentType}
            </span>
            {data.bridgeColor && <BridgeSwatch color={data.bridgeColor} />}
            {data.origin === "generated" && (
              <span className="rounded-sm bg-muted px-1 py-px text-[8px] font-medium text-muted-foreground">
                generated
              </span>
            )}
            {data.assessment && <AssessmentBadge assessment={data.assessment} size={11} />}
            {lensStance && <StanceChip stance={lensStance} />}
            <button
              onClick={(e) => {
                e.stopPropagation();
                data.onRemove(id);
              }}
              className="ml-auto rounded p-0.5 text-muted-foreground/50 opacity-0 transition-all hover:bg-accent hover:text-foreground group-hover:opacity-100"
              title="Remove from workspace"
            >
              <X size={11} />
            </button>
          </div>
          <p
            className="line-clamp-3 leading-snug text-foreground/90"
            style={{
              fontSize: (tier === "mid" ? 13.5 : 11) * labelScale,
              transition: bodyTransition,
            }}
          >
            {data.text}
          </p>
          {tier === "full" && data.rationale && (
            <p
              className="mt-1 line-clamp-2 text-[9px] italic leading-snug text-muted-foreground/70"
              title={data.rationale}
            >
              {data.rationale}
            </p>
          )}
          {data.expandable > 0 && (
            <div className="mt-1.5">
              <ExpandStructureButton
                id={id}
                expandable={data.expandable}
                onExpand={data.onExpand}
              />
            </div>
          )}
          {data.groupLabels.length > 0 && <GroupTags labels={data.groupLabels} />}
        </>
      )}
    </div>
  );
}

export const ToulminPill = memo(ToulminPillComponent);
