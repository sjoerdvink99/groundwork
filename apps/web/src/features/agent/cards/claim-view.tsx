import { Plus } from "lucide-react";
import type { EvidencePiece, EvidenceStance, ToulminComponentType } from "@/lib/types";
import { KindMark } from "@/components/KindMark";
import { useArgumentHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import { useWorkspaceStore, type Assessment } from "@/stores/workspace-store";
import { ASSESSMENT_STYLES } from "@/features/workspace/assessments";
import { addComponents, addGenerated } from "@/features/workspace/add";
import { pieceKey } from "@/features/workspace/piece-key";
import { ThemeChip } from "./ThemeStrip";
import { NEXT_STANCE, tallyTier } from "./stance";

const VERDICTS: Assessment[] = ["confirmed", "questioned", "rejected"];

const ROLE_HINT: Record<ToulminComponentType, string> = {
  claim: "A conclusion asserted in the corpus",
  grounds: "Evidence offered for a conclusion",
  warrant: "The reasoning connecting evidence to a conclusion",
  backing: "Support for the reasoning itself",
  qualifier: "A scope or strength limit on a conclusion",
  rebuttal: "A stated exception or counter-consideration",
};

export function RoleBadge({ componentType }: { componentType: ToulminComponentType }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded bg-muted px-1 py-px text-[8px] font-semibold uppercase tracking-wide text-foreground/70"
      title={ROLE_HINT[componentType]}
    >
      <KindMark type={componentType} size={9} />
      {componentType}
    </span>
  );
}

export function VerdictControl({ corpusId, claimKey }: { corpusId: string; claimKey: string }) {
  const assessment = useWorkspaceStore(
    (s) => s.workspaces[corpusId]?.assessments?.[claimKey] ?? null,
  );
  const setAssessment = useWorkspaceStore((s) => s.setAssessment);
  return (
    <div className="flex items-center gap-1">
      <span className="mr-0.5 text-[9px] uppercase tracking-wide text-muted-foreground/60">
        Verdict
      </span>
      {VERDICTS.map((a) => {
        const style = ASSESSMENT_STYLES[a];
        const Icon = style.icon;
        const active = assessment === a;
        return (
          <button
            key={a}
            onClick={() => setAssessment(corpusId, claimKey, active ? null : a)}
            className="nodrag inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[9px] font-medium transition-colors"
            style={
              active
                ? {
                    borderColor: `var(${style.colorVar})`,
                    color: `var(${style.colorVar})`,
                    background: `color-mix(in oklch, var(${style.colorVar}) 10%, transparent)`,
                  }
                : { borderColor: "var(--color-border)", color: "var(--color-muted-foreground)" }
            }
            title={`Record this claim as ${style.label.toLowerCase()}`}
          >
            <Icon size={9} />
            {style.label}
          </button>
        );
      })}
    </div>
  );
}

const STANCE_VAR: Record<EvidenceStance, string> = {
  support: "--color-backing",
  attack: "--color-rebuttal",
  neutral: "--color-qualifier",
};

const STANCE_LABEL: Record<EvidenceStance, string> = {
  support: "supports",
  attack: "attacks",
  neutral: "neutral",
};

function stanceVar(stance: EvidenceStance): string {
  return STANCE_VAR[stance];
}

export function SupportSummary({
  supportCount,
  attackCount,
}: {
  supportCount: number;
  attackCount: number;
}) {
  const hasBearing = supportCount > 0 || attackCount > 0;
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/80">
        {tallyTier(supportCount, attackCount)}
      </span>
      {hasBearing ? (
        <span className="text-sm font-semibold tabular-nums">
          <span style={{ color: "var(--color-backing)" }}>+{supportCount}</span>
          <span className="mx-1 text-muted-foreground/40">/</span>
          <span style={{ color: "var(--color-rebuttal)" }}>−{attackCount}</span>
        </span>
      ) : (
        <span className="text-sm font-semibold tabular-nums text-muted-foreground/50">—</span>
      )}
    </div>
  );
}

export function EvidenceRow({
  piece,
  corpusId,
  onCycle,
  stanceLabels,
}: {
  piece: EvidencePiece;
  corpusId: string;
  onCycle?: (key: string, next: EvidenceStance) => void;
  stanceLabels?: Partial<Record<EvidenceStance, string>>;
}) {
  const v = stanceVar(piece.stance);
  const selectArgument = useSelectionStore((s) => s.selectArgument);
  const hoverProps = useArgumentHover(piece.argument_id);
  const openDetail = useArgumentDetailStore((s) => s.open);
  const stanceLabel = stanceLabels?.[piece.stance] ?? STANCE_LABEL[piece.stance];
  return (
    <div
      {...hoverProps}
      className="rounded-lg border px-2 py-1.5"
      style={{ borderColor: "var(--color-border)" }}
    >
      <div className="mb-1 flex items-center gap-1.5">
        {piece.handle && (
          <span className="font-mono text-[9px] font-medium text-muted-foreground/70">
            {piece.handle}
          </span>
        )}
        {piece.component_type && <RoleBadge componentType={piece.component_type} />}
        <button
          disabled={!onCycle}
          onClick={() => onCycle?.(pieceKey(piece), NEXT_STANCE[piece.stance])}
          className="nodrag inline-flex items-center rounded px-1 py-px text-[9px] font-semibold capitalize transition-transform enabled:hover:scale-105 disabled:cursor-default"
          style={{
            color: `var(${v})`,
            background: `color-mix(in oklch, var(${v}) 14%, transparent)`,
          }}
          title={onCycle ? "Click to override stance" : stanceLabel}
        >
          {stanceLabel}
        </button>
        {piece.theme && <ThemeChip label={piece.theme} />}
      </div>
      <div className="group/ev flex items-start gap-1.5">
        <button
          onClick={() => {
            selectArgument(piece.argument_id);
            openDetail(piece.argument_id);
          }}
          className="nodrag min-w-0 flex-1 text-left"
          title="Highlight in substrate and open details"
        >
          <p className="line-clamp-2 text-[10px] leading-snug text-foreground/85 transition-colors hover:text-foreground">
            {piece.text}
          </p>
        </button>
        <button
          onClick={() =>
            piece.component_id
              ? addComponents(corpusId, [
                  {
                    componentId: piece.component_id,
                    argumentId: piece.argument_id,
                    componentType: piece.component_type ?? "claim",
                    text: piece.text,
                  },
                ])
              : addGenerated(corpusId, [
                  {
                    key: `evidence:${piece.argument_id}`,
                    argumentId: piece.argument_id,
                    componentType: piece.component_type ?? "claim",
                    text: piece.text,
                  },
                ])
          }
          className="nodrag mt-0.5 shrink-0 rounded p-0.5 text-muted-foreground/0 transition-colors hover:bg-accent hover:text-foreground group-hover/ev:text-muted-foreground/60"
          title="Add to workspace"
        >
          <Plus size={11} />
        </button>
      </div>
      {piece.rationale && (
        <p className="mt-1 line-clamp-2 text-[9px] italic leading-snug text-muted-foreground/70">
          {piece.rationale}
        </p>
      )}
    </div>
  );
}
