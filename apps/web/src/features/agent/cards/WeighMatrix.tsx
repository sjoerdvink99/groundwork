import { useMemo } from "react";
import { Diamond } from "lucide-react";
import { KindMark } from "@/components/KindMark";
import type { EvidenceStance } from "@/lib/types";
import { useArgumentHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import { RoleBadge } from "./claim-view";
import { NEXT_STANCE } from "./stance";
import {
  buildMatrixRows,
  type MatrixCell,
  type MatrixHypothesis,
  type MatrixRow,
} from "./weigh-matrix";

const STANCE_SYMBOL: Record<EvidenceStance, string> = {
  support: "+",
  attack: "−",
  neutral: "·",
};

const STANCE_VAR: Record<EvidenceStance, string> = {
  support: "--color-backing",
  attack: "--color-rebuttal",
  neutral: "--color-qualifier",
};

function StanceCell({
  cell,
  onCycle,
}: {
  cell: MatrixCell | null;
  onCycle: (next: EvidenceStance) => void;
}) {
  if (!cell) {
    return (
      <span className="flex h-6 items-center justify-center text-[10px] text-muted-foreground/30">
        –
      </span>
    );
  }
  const v = STANCE_VAR[cell.stance];
  const intensity = cell.stance === "neutral" ? 8 : 20;
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onCycle(NEXT_STANCE[cell.stance]);
      }}
      className="nodrag mx-auto flex h-6 w-7 items-center justify-center rounded text-[12px] font-bold transition-transform hover:scale-110"
      style={{
        color: `var(${v})`,
        background: `color-mix(in oklch, var(${v}) ${intensity}%, transparent)`,
      }}
      title={`${cell.stance === "support" ? "supports" : cell.stance === "attack" ? "opposes" : "neutral"} — click to override`}
    >
      {STANCE_SYMBOL[cell.stance]}
    </button>
  );
}

function DiagnosticityMark({ level }: { level: number }) {
  if (level === 0) return null;
  return (
    <Diamond
      size={9}
      className="mx-auto text-muted-foreground"
      fill={level === 2 ? "currentColor" : "none"}
      style={{ opacity: level === 2 ? 0.85 : 0.5 }}
    />
  );
}

function EvidenceMatrixRow({
  row,
  hypotheses,
  gridTemplate,
  onCycle,
}: {
  row: MatrixRow;
  hypotheses: MatrixHypothesis[];
  gridTemplate: string;
  onCycle: (hypothesisId: string, key: string, next: EvidenceStance) => void;
}) {
  const selectArgument = useSelectionStore((s) => s.selectArgument);
  const openDetail = useArgumentDetailStore((s) => s.open);
  const hoverProps = useArgumentHover(row.argumentId);

  return (
    <div
      {...hoverProps}
      className="col-span-full grid items-center rounded transition-colors hover:bg-accent/50"
      style={{ gridTemplateColumns: gridTemplate }}
    >
      <button
        onClick={() => {
          selectArgument(row.argumentId);
          openDetail(row.argumentId);
        }}
        className="nodrag min-w-0 py-1 pr-1.5 text-left"
        title="Highlight in substrate and open details"
      >
        <div className="flex items-start gap-1">
          {row.componentType && <RoleBadge componentType={row.componentType} />}
          <p className="line-clamp-2 text-[9.5px] leading-snug text-foreground/85">
            {row.claimText}
          </p>
        </div>
      </button>
      {row.cells.map((cell, column) => (
        <StanceCell
          key={hypotheses[column].id}
          cell={cell}
          onCycle={(next) => onCycle(hypotheses[column].id, row.key, next)}
        />
      ))}
      <DiagnosticityMark level={row.diagnosticity} />
    </div>
  );
}

export function WeighMatrix({
  hypotheses,
  leaderId,
  onCycle,
}: {
  hypotheses: MatrixHypothesis[];
  leaderId: string | null;
  onCycle: (hypothesisId: string, argumentId: string, next: EvidenceStance) => void;
}) {
  const rows = useMemo(() => buildMatrixRows(hypotheses), [hypotheses]);

  if (rows.length === 0) {
    return <p className="text-[9px] text-muted-foreground/60">No stance-bearing evidence.</p>;
  }

  const gridTemplate = `minmax(0, 1fr) repeat(${hypotheses.length}, 34px) 22px`;

  return (
    <div className="space-y-1">
      <div className="grid items-end gap-y-0.5" style={{ gridTemplateColumns: gridTemplate }}>
        <span className="pb-1 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground/60">
          Evidence
        </span>
        {hypotheses.map((h) => (
          <div key={h.id} className="flex flex-col items-center gap-0.5 pb-1" title={h.text}>
            <span
              className="inline-flex items-center gap-0.5 rounded bg-muted px-1 py-px text-[9px] font-bold tabular-nums text-foreground/75"
              style={
                h.id === leaderId ? { boxShadow: "inset 0 0 0 1px var(--color-border)" } : undefined
              }
            >
              <KindMark type="claim" size={9} />
              {h.label}
            </span>
            <span className="text-[8px] font-semibold tabular-nums text-muted-foreground/70">
              {h.pieces.some((p) => p.stance !== "neutral")
                ? `+${h.supportCount} / −${h.attackCount}`
                : "—"}
            </span>
          </div>
        ))}
        <Diamond size={9} className="mx-auto mb-2 text-muted-foreground" style={{ opacity: 0.7 }} />

        {rows.map((row) => (
          <EvidenceMatrixRow
            key={row.key}
            row={row}
            hypotheses={hypotheses}
            gridTemplate={gridTemplate}
            onCycle={onCycle}
          />
        ))}
      </div>
      <p className="flex items-center gap-1 pt-1 text-[8.5px] leading-relaxed text-muted-foreground/60">
        <Diamond size={8} fill="currentColor" className="text-muted-foreground" />
        diagnostic — separates the claims it supports from those it opposes. Click a cell to
        override its stance.
      </p>
    </div>
  );
}
