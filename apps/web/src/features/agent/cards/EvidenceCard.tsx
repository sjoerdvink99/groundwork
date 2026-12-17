import { useMemo } from "react";
import { allPieces, pieceKey, tallyOf } from "@/lib/evidence";
import type { EvidencePayload, EvidencePiece, EvidenceStance } from "@/lib/types";
import { Card } from "./primitives";
import type { SetStance } from "./stance";
import { ThemeStrip } from "./ThemeStrip";
import { EvidenceRow, SupportSummary, VerdictControl } from "./claim-view";

function byConfidence(pieces: EvidencePiece[]): EvidencePiece[] {
  return [...pieces].sort((a, b) => b.confidence - a.confidence);
}

function Column({
  title,
  colorVar,
  pieces,
  corpusId,
  onCycle,
}: {
  title: string;
  colorVar: string;
  pieces: EvidencePiece[];
  corpusId: string;
  onCycle: (evidenceKey: string, next: EvidenceStance) => void;
}) {
  if (pieces.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: `var(${colorVar})` }} />
        <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground/70">
          {title}
        </span>
        <span className="text-[9px] tabular-nums text-muted-foreground/50">{pieces.length}</span>
      </div>
      {pieces.map((p) => (
        <EvidenceRow key={pieceKey(p)} piece={p} corpusId={corpusId} onCycle={onCycle} />
      ))}
    </div>
  );
}

export function EvidenceCard({
  payload,
  corpusId,
  onSetStance,
}: {
  payload: EvidencePayload;
  corpusId: string;
  onSetStance: SetStance;
}) {
  const hid = payload.hypothesis.id;
  const supporting = useMemo(() => byConfidence(payload.supporting), [payload.supporting]);
  const opposing = useMemo(() => byConfidence(payload.opposing), [payload.opposing]);

  const themes = useMemo(
    () =>
      payload.themes?.map((theme) => {
        const members = allPieces(payload).filter((p) => p.theme === theme.label);
        const { support, attack } = tallyOf(members);
        return { ...theme, supporting: support, opposing: attack };
      }),
    [payload],
  );

  const cycle = (key: string, next: EvidenceStance) => onSetStance(hid, key, next);

  return (
    <Card title="Claim grounding">
      <SupportSummary supportCount={supporting.length} attackCount={opposing.length} />
      <ThemeStrip themes={themes} />
      <VerdictControl corpusId={corpusId} claimKey={`authored:${hid}`} />
      <p className="text-[9px] leading-relaxed text-muted-foreground/70">
        Tallied over {payload.evidence_pool_size} evidence component
        {payload.evidence_pool_size !== 1 ? "s" : ""}. Click a stance to override; set aside to test
        the claim without it.
      </p>
      <div className="space-y-2.5">
        <Column
          title="Supporting"
          colorVar="--color-backing"
          pieces={supporting}
          corpusId={corpusId}
          onCycle={cycle}
        />
        <Column
          title="Opposing"
          colorVar="--color-rebuttal"
          pieces={opposing}
          corpusId={corpusId}
          onCycle={cycle}
        />
        <Column
          title="Set aside (what-if)"
          colorVar="--color-qualifier"
          pieces={payload.neutral ?? []}
          corpusId={corpusId}
          onCycle={cycle}
        />
      </div>
    </Card>
  );
}
