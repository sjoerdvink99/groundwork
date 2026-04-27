import { memo, useEffect, useState } from "react";
import { useUpdateNodeInternals, type Node, type NodeProps } from "@xyflow/react";
import { Crown, Loader2, Scale, Search, X } from "lucide-react";
import { KindMark } from "@/components/KindMark";
import { useWorkspaceNodeHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import type { Assessment } from "@/stores/workspace-store";
import { AssessmentBadge } from "./ToulminPill";
import { AuthoredText } from "./AuthoredText";
import { ConnectHandles } from "./ConnectHandles";
import type { DraftContextItem } from "./draft-api";
import { SupportTally } from "./glyphs";
import { tallyTier } from "@/features/agent/cards/stance";
import type { ClaimStats } from "./claim-stats";
import { AUTHORED_BORDER, IDENTITY_CHIP } from "./pill-style";
import { gist, useCounterScale, useZoomTier } from "./zoom-tier";

const INK = "var(--color-primary)";

const OVERVIEW = 108;
const TALLY_FONT = 15;
const TALLY_MAX_SCALE = 1.8;

export interface ClaimPillData extends Record<string, unknown> {
  label: string;
  text: string;
  weighable: boolean;
  running: boolean;
  assessment: Assessment | null;
  stats: ClaimStats | null;
  leadMargin: number | null;
  draftContext: DraftContextItem[];
  onChangeText: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  onRunEvidence: (id: string) => void;
  onRunWeigh: () => void;
}

function SupportStrip({ stats }: { stats: ClaimStats }) {
  const hasBearing = stats.supportCount > 0 || stats.attackCount > 0;
  return (
    <div
      className="mx-3 mb-2 flex items-center gap-2"
      title="Supporting and opposing evidence from the curated chain"
    >
      <span className="text-[10px] font-medium text-muted-foreground/70">
        {tallyTier(stats.supportCount, stats.attackCount)}
      </span>
      {hasBearing && (
        <span className="ml-auto">
          <SupportTally
            supportCount={stats.supportCount}
            attackCount={stats.attackCount}
            size={13}
          />
        </span>
      )}
    </div>
  );
}

function LeadCrown({ margin, size }: { margin: number; size: number }) {
  return (
    <span
      className="inline-flex shrink-0"
      title={`Leading claim — ${margin} more supporting than the next claim`}
    >
      <Crown size={size} style={{ color: "var(--color-backing)" }} aria-label="Leading claim" />
    </span>
  );
}

export type ClaimFlowNode = Node<ClaimPillData, "authoredClaim">;

function ClaimPillComponent({ id, data, selected }: NodeProps<ClaimFlowNode>) {
  const [editing, setEditing] = useState(!data.text.trim());
  const zoomTier = useZoomTier();
  const tier = editing ? "full" : zoomTier;
  const tallyScale = useCounterScale(15, TALLY_FONT, TALLY_MAX_SCALE);
  const captionScale = useCounterScale(12, 11, 2.2);
  const hoverProps = useWorkspaceNodeHover(id);
  const isHoverLinked = useSelectionStore((s) => s.hoveredWorkspaceNodeId === id);
  const updateNodeInternals = useUpdateNodeInternals();
  const glyphScale = tier === "overview" ? tallyScale : 1;

  useEffect(() => {
    updateNodeInternals(id);
  }, [id, glyphScale, updateNodeInternals]);

  if (tier === "overview") {
    const stats = data.stats;
    const glyphRadius = (OVERVIEW / 2) * glyphScale;
    return (
      <div
        {...hoverProps}
        className={`gw-pop-in group relative ${
          data.assessment === "rejected" ? "opacity-70 saturate-50" : ""
        }`}
        style={{ width: OVERVIEW, height: OVERVIEW }}
        title={data.text}
      >
        <div
          className="absolute inset-0 origin-center transition-transform duration-200"
          style={{ transform: `scale(${glyphScale})` }}
        >
          <div
            className={`absolute inset-0 rounded-full border-2 border-dashed bg-card shadow-sm transition-shadow ${
              selected ? "ring-2 ring-primary/70" : "group-hover:shadow-md"
            }`}
            style={{
              borderColor: AUTHORED_BORDER,
              ...(isHoverLinked && !selected
                ? {
                    boxShadow: `0 0 0 2px ${INK}, 0 0 16px 2px color-mix(in oklch, ${INK} 45%, transparent)`,
                  }
                : {}),
            }}
          />
          <div className="absolute inset-0 flex items-center justify-center">
            <SupportTally
              supportCount={stats?.supportCount ?? 0}
              attackCount={stats?.attackCount ?? 0}
              size={26}
            />
          </div>
          <ConnectHandles color={INK} />
        </div>
        {data.leadMargin !== null && (
          <span
            className="absolute left-1/2 origin-bottom transition-transform duration-200"
            style={{
              top: OVERVIEW / 2 - glyphRadius,
              transform: `translate(-50%, -55%) scale(${captionScale})`,
            }}
          >
            <LeadCrown margin={data.leadMargin} size={16} />
          </span>
        )}
        <div
          className="pointer-events-none absolute left-1/2 origin-top pt-2 text-center transition-transform duration-200"
          style={{
            top: OVERVIEW / 2 + glyphRadius,
            transform: `translateX(-50%) scale(${captionScale})`,
            width: 184,
          }}
        >
          <div className="flex items-center justify-center gap-1.5">
            <span className="text-[11px] font-bold tabular-nums text-foreground/75">
              {data.label}
            </span>
            {stats && (stats.supportCount > 0 || stats.attackCount > 0) && (
              <span className="text-[11px] font-bold tabular-nums">
                <span style={{ color: "var(--color-backing)" }}>+{stats.supportCount}</span>
                <span className="mx-0.5 text-muted-foreground/40">·</span>
                <span style={{ color: "var(--color-rebuttal)" }}>−{stats.attackCount}</span>
              </span>
            )}
            {data.assessment && <AssessmentBadge assessment={data.assessment} size={12} />}
          </div>
          <p className="mt-1 line-clamp-2 text-[12px] font-semibold leading-tight text-foreground">
            {gist(data.text, 6)}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      {...hoverProps}
      className={`gw-pill group relative w-[248px] rounded-xl border-2 border-dashed bg-card shadow-sm transition-shadow ${
        selected ? "ring-2 ring-primary/70" : "hover:shadow-md"
      } ${data.assessment === "rejected" ? "opacity-70 saturate-50" : ""}`}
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
            <KindMark type="claim" size={16} />
            <span className={`${IDENTITY_CHIP} text-[11px]`}>{data.label}</span>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              claim
            </span>
            {data.leadMargin !== null && <LeadCrown margin={data.leadMargin} size={13} />}
            {data.assessment && <AssessmentBadge assessment={data.assessment} size={13} />}
            {data.stats && (
              <span className="ml-auto">
                <SupportTally
                  supportCount={data.stats.supportCount}
                  attackCount={data.stats.attackCount}
                  size={16}
                />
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
            <KindMark type="claim" size={12} />
            <span className={`${IDENTITY_CHIP} text-[9px]`}>{data.label}</span>
            <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
              claim
            </span>
            {data.leadMargin !== null && <LeadCrown margin={data.leadMargin} size={11} />}
            {data.assessment && <AssessmentBadge assessment={data.assessment} size={11} />}
            <button
              onClick={(e) => {
                e.stopPropagation();
                data.onRemove(id);
              }}
              className="nodrag ml-auto rounded p-0.5 text-muted-foreground/50 opacity-0 transition-all hover:bg-accent hover:text-foreground group-hover:opacity-100"
              title="Remove claim"
            >
              <X size={11} />
            </button>
          </div>

          <AuthoredText
            kind="claim"
            label="claim"
            text={data.text}
            placeholder="State a claim to test against the corpus…"
            context={data.draftContext}
            editing={editing}
            readClassName={
              tier === "mid" ? "line-clamp-3 text-[13.5px]" : "line-clamp-4 text-[11px]"
            }
            onEditingChange={setEditing}
            onChangeText={(text) => data.onChangeText(id, text)}
          />

          {!editing && data.stats && <SupportStrip stats={data.stats} />}

          <div className="flex items-center gap-1 border-t px-2 py-1.5">
            <button
              disabled={data.running || !data.text.trim()}
              onClick={(e) => {
                e.stopPropagation();
                data.onRunEvidence(id);
              }}
              className="nodrag inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[10px] font-medium transition-colors hover:bg-accent disabled:opacity-40"
              title="Find supporting and opposing evidence in the corpus"
            >
              {data.running ? <Loader2 size={10} className="animate-spin" /> : <Search size={10} />}
              Find evidence
            </button>
            {data.weighable && (
              <button
                disabled={data.running}
                onClick={(e) => {
                  e.stopPropagation();
                  data.onRunWeigh();
                }}
                className="nodrag inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-40"
                title="Weigh all claims against a shared evidence pool"
              >
                <Scale size={10} />
                Weigh all
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export const ClaimPill = memo(ClaimPillComponent);
