import { memo, useEffect, useRef, useState } from "react";
import { type Node, type NodeProps } from "@xyflow/react";
import { Group, Loader2, Sparkles, X } from "lucide-react";
import type { SubstrateSpace } from "@/lib/types";
import { useSelectionStore } from "@/stores/selection-store";
import { ConnectHandles } from "./ConnectHandles";
import { StanceCounts } from "./glyphs";
import { gist, useZoomTier } from "./zoom-tier";

const THEME_COLOR = "var(--color-primary)";

const SPACE_LABELS: Record<SubstrateSpace, string> = {
  claims: "Claim Space",
  evidence: "Evidence Space",
  warrants: "Warrant Space",
  qualifiers: "Qualifier & Rebuttal Space",
};

export interface ThemePillData extends Record<string, unknown> {
  groupId: string;
  label: string;
  space: SubstrateSpace;
  interpretation: string;
  memberCount: number;
  argumentIds: string[];
  lensSupport: number;
  lensOppose: number;
  canSummarize: boolean;
  summarizing: boolean;
  onChangeInterpretation: (groupId: string, text: string) => void;
  onSelectMembers: (groupId: string) => void;
  onSummarize: (groupId: string) => void;
  onRemove: (groupId: string) => void;
}

export type ThemeFlowNode = Node<ThemePillData, "themeNode">;

function ThemePillComponent({ data, selected }: NodeProps<ThemeFlowNode>) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(data.interpretation);
  const ref = useRef<HTMLTextAreaElement>(null);
  const zoomTier = useZoomTier();
  const tier = editing ? "full" : zoomTier === "overview" ? "min" : zoomTier;

  const setAgentHighlights = useSelectionStore((s) => s.setAgentHighlights);
  const clearAgentHighlights = useSelectionStore((s) => s.clearAgentHighlights);

  useEffect(() => {
    if (editing) ref.current?.focus();
  }, [editing]);

  useEffect(() => {
    if (!editing) setDraft(data.interpretation);
  }, [data.interpretation, editing]);

  function commit() {
    setEditing(false);
    if (draft.trim() !== data.interpretation) data.onChangeInterpretation(data.groupId, draft);
  }

  const hasLens = data.lensSupport > 0 || data.lensOppose > 0;

  return (
    <div
      onMouseEnter={() => setAgentHighlights(data.argumentIds)}
      onMouseLeave={clearAgentHighlights}
      className={`gw-pill group relative w-[260px] rounded-xl border-2 bg-card shadow-sm transition-shadow ${
        selected ? "ring-2 ring-primary/70" : "hover:shadow-md"
      }`}
      style={{ borderColor: `color-mix(in oklch, ${THEME_COLOR} 45%, transparent)` }}
    >
      <span
        className="absolute inset-y-0 left-0 w-1 rounded-l-xl"
        style={{ backgroundColor: THEME_COLOR }}
      />
      <ConnectHandles color={THEME_COLOR} />

      {tier === "min" ? (
        <div className="px-3 py-2">
          <div className="flex items-center gap-1.5">
            <Group size={13} style={{ color: THEME_COLOR }} />
            <span
              className="text-[11px] font-semibold uppercase tracking-wide"
              style={{ color: THEME_COLOR }}
            >
              theme
            </span>
            {hasLens && (
              <StanceCounts support={data.lensSupport} oppose={data.lensOppose} size={12} />
            )}
          </div>
          <p className="mt-1 text-[17px] font-medium leading-snug text-foreground">
            {gist(data.label, 6)}
          </p>
          <p className="mt-0.5 text-[13px] tabular-nums text-muted-foreground">
            {data.memberCount} nodes
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1.5 px-3 pb-1 pt-2">
            <Group size={11} style={{ color: THEME_COLOR }} />
            <span
              className="text-[9px] font-semibold uppercase tracking-wide"
              style={{ color: THEME_COLOR }}
            >
              theme
            </span>
            <span className="text-[9px] tabular-nums text-muted-foreground/60">
              {data.memberCount} · {SPACE_LABELS[data.space]}
            </span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                data.onRemove(data.groupId);
              }}
              className="nodrag ml-auto rounded p-0.5 text-muted-foreground/50 opacity-0 transition-all hover:bg-accent hover:text-foreground group-hover:opacity-100"
              title="Remove theme from canvas (the theme itself stays in the spaces)"
            >
              <X size={11} />
            </button>
          </div>

          <button
            onClick={(e) => {
              e.stopPropagation();
              data.onSelectMembers(data.groupId);
            }}
            className="nodrag block w-full px-3 text-left"
            title="Select this theme's members in the spaces"
          >
            <p className="text-[12px] font-semibold leading-snug text-foreground hover:underline">
              {data.label}
            </p>
          </button>

          {hasLens && (
            <div className="mt-1 px-3">
              <StanceCounts support={data.lensSupport} oppose={data.lensOppose} />
            </div>
          )}

          {editing ? (
            <textarea
              ref={ref}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if ((e.key === "Enter" && (e.metaKey || e.ctrlKey)) || e.key === "Escape") {
                  e.preventDefault();
                  if (e.key === "Escape") {
                    setDraft(data.interpretation);
                    setEditing(false);
                  } else {
                    commit();
                  }
                }
              }}
              placeholder="What does this theme mean for your argument?"
              className="nodrag nowheel mx-2 my-2 block h-[62px] w-[calc(100%-16px)] resize-none rounded border bg-background px-2 py-1.5 text-[11px] leading-snug outline-none focus:ring-1 focus:ring-ring"
            />
          ) : (
            <p
              onDoubleClick={() => setEditing(true)}
              className={`mx-3 mb-2 mt-1.5 cursor-text leading-snug ${
                data.interpretation
                  ? "line-clamp-4 text-[11px] text-foreground/90"
                  : "text-[11px] italic text-muted-foreground/50"
              }`}
              title="Double-click to write your interpretation"
            >
              {data.interpretation || "Double-click to interpret this theme…"}
            </p>
          )}

          {data.canSummarize && (
            <div className="flex items-center gap-1 border-t px-2 py-1.5">
              <button
                disabled={data.summarizing}
                onClick={(e) => {
                  e.stopPropagation();
                  data.onSummarize(data.groupId);
                }}
                className="nodrag inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[10px] font-medium transition-colors hover:bg-accent disabled:opacity-40"
                title="Synthesize a higher-level claim from the claims in this theme, ready to promote"
              >
                {data.summarizing ? (
                  <Loader2 size={10} className="animate-spin" />
                ) : (
                  <Sparkles size={10} className="text-primary" />
                )}
                Summarize into a claim
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export const ThemePill = memo(ThemePillComponent);
