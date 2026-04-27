import { memo, useState } from "react";
import { type Node, type NodeProps } from "@xyflow/react";
import { Loader2, Radar, X } from "lucide-react";
import { KindMark } from "@/components/KindMark";
import { useWorkspaceNodeHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import { AuthoredText } from "./AuthoredText";
import { ConnectHandles } from "./ConnectHandles";
import type { DraftContextItem } from "./draft-api";
import { AUTHORED_BORDER, IDENTITY_CHIP } from "./pill-style";
import { gist, useZoomTier } from "./zoom-tier";

const INK = "var(--color-primary)";

export interface NoteImpactStats {
  strengthens: number;
  weakens: number;
}

export interface NotePillData extends Record<string, unknown> {
  label: string;
  text: string;
  running: boolean;
  impact: NoteImpactStats | null;
  draftContext: DraftContextItem[];
  onChangeText: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  onRunImpact: (id: string) => void;
}

function ImpactChip({ impact, size = 9 }: { impact: NoteImpactStats; size?: number }) {
  return (
    <span
      className="inline-flex items-center gap-1 tabular-nums"
      style={{ fontSize: size }}
      title={`Strengthens ${impact.strengthens} corpus claim(s) · weakens ${impact.weakens}`}
    >
      <span className="font-semibold" style={{ color: "var(--color-backing)" }}>
        ↑{impact.strengthens}
      </span>
      <span className="font-semibold" style={{ color: "var(--color-rebuttal)" }}>
        ↓{impact.weakens}
      </span>
    </span>
  );
}

export type NoteFlowNode = Node<NotePillData, "evidenceNote">;

function NotePillComponent({ id, data, selected }: NodeProps<NoteFlowNode>) {
  const [editing, setEditing] = useState(!data.text.trim());
  const zoomTier = useZoomTier();
  const tier = editing ? "full" : zoomTier === "overview" ? "min" : zoomTier;
  const hoverProps = useWorkspaceNodeHover(id);
  const isHoverLinked = useSelectionStore((s) => s.hoveredWorkspaceNodeId === id);

  return (
    <div
      {...hoverProps}
      className={`gw-pill group relative w-[248px] rounded-xl border-2 border-dashed bg-card shadow-sm transition-shadow ${
        selected ? "ring-2 ring-primary/70" : "hover:shadow-md"
      }`}
      style={{
        borderColor: AUTHORED_BORDER,
        ...(isHoverLinked && !selected
          ? {
              boxShadow: `0 0 0 2px ${INK}, 0 0 14px 2px color-mix(in oklch, ${INK} 45%, transparent)`,
            }
          : {}),
      }}
    >
      <ConnectHandles color={INK} />

      {tier === "min" ? (
        <div className="px-3 py-2">
          <div className="flex items-center gap-1.5">
            <KindMark type="grounds" size={16} />
            <span className={`${IDENTITY_CHIP} text-[11px]`}>{data.label}</span>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              evidence
            </span>
            {data.impact && (
              <span className="ml-auto">
                <ImpactChip impact={data.impact} size={12} />
              </span>
            )}
          </div>
          <p className="mt-1 text-[17px] font-medium leading-snug text-foreground">
            {gist(data.text, 8)}
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1.5 px-3 pb-1 pt-2">
            <KindMark type="grounds" size={12} />
            <span className={`${IDENTITY_CHIP} text-[9px]`}>{data.label}</span>
            <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
              evidence note
            </span>
            {data.impact && <ImpactChip impact={data.impact} />}
            <button
              onClick={(e) => {
                e.stopPropagation();
                data.onRemove(id);
              }}
              className="nodrag ml-auto rounded p-0.5 text-muted-foreground/50 opacity-0 transition-all hover:bg-accent hover:text-foreground group-hover:opacity-100"
              title="Remove evidence note"
            >
              <X size={11} />
            </button>
          </div>

          <AuthoredText
            kind="grounds"
            label="evidence note"
            text={data.text}
            placeholder="Record new evidence — a finding, report, or observation…"
            context={data.draftContext}
            editing={editing}
            readClassName={
              tier === "mid" ? "line-clamp-3 text-[13.5px]" : "line-clamp-4 text-[11px]"
            }
            onEditingChange={setEditing}
            onChangeText={(text) => data.onChangeText(id, text)}
          />

          <div className="flex items-center gap-1 border-t px-2 py-1.5">
            <button
              disabled={data.running || !data.text.trim()}
              onClick={(e) => {
                e.stopPropagation();
                data.onRunImpact(id);
              }}
              className="nodrag inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[10px] font-medium transition-colors hover:bg-accent disabled:opacity-40"
              title="Find which corpus claims this evidence strengthens or weakens"
            >
              {data.running ? <Loader2 size={10} className="animate-spin" /> : <Radar size={10} />}
              Trace impact
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export const NotePill = memo(NotePillComponent);
