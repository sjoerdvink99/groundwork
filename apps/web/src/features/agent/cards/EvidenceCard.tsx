import { useEffect, useMemo, useRef, useState } from "react";
import type { EvidencePayload, EvidencePiece, EvidenceStance } from "@/lib/types";
import { reweighHypotheses } from "@/features/workspace/hypothesis-api";
import { Card } from "./primitives";
import { ThemeStrip } from "./ThemeStrip";
import { pieceKey } from "@/features/workspace/piece-key";
import { EvidenceRow, SupportSummary, VerdictControl } from "./claim-view";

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
  onCycle: (argumentId: string, next: EvidenceStance) => void;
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
  onPayloadChange,
}: {
  payload: EvidencePayload;
  corpusId: string;
  onPayloadChange?: (payload: EvidencePayload) => void;
}) {
  const hid = payload.hypothesis.id;
  const [pieces, setPieces] = useState<EvidencePiece[]>(() => [
    ...payload.supporting,
    ...payload.opposing,
    ...(payload.neutral ?? []),
  ]);
  const [busy, setBusy] = useState(false);
  const reqSeq = useRef(0);

  useEffect(() => {
    setPieces([...payload.supporting, ...payload.opposing, ...(payload.neutral ?? [])]);
  }, [payload]);

  const grouped = useMemo(() => {
    const support = pieces
      .filter((p) => p.stance === "support")
      .sort((a, b) => b.confidence - a.confidence);
    const attack = pieces
      .filter((p) => p.stance === "attack")
      .sort((a, b) => b.confidence - a.confidence);
    const neutral = pieces.filter((p) => p.stance === "neutral");
    return { support, attack, neutral };
  }, [pieces]);

  async function cycle(key: string, next: EvidenceStance) {
    const prev = pieces;
    const updated = pieces.map((p) =>
      pieceKey(p) === key
        ? { ...p, stance: next, confidence: next === "neutral" ? 0 : p.confidence || 0.6 }
        : p,
    );
    setPieces(updated);
    setBusy(true);
    const seq = ++reqSeq.current;
    try {
      const res = await reweighHypotheses(corpusId, {
        hypotheses: [{ id: hid, text: payload.hypothesis.text }],
        evidence: updated.map((p) => ({
          argument_id: p.argument_id,
          component_id: p.component_id,
          component_type: p.component_type,
          stances: { [hid]: { stance: p.stance } },
        })),
      });
      if (seq !== reqSeq.current) return;
      const result = res.hypotheses.find((h) => h.id === hid);
      if (result) {
        onPayloadChange?.({
          ...payload,
          support_count: result.support_count,
          attack_count: result.attack_count,
          supporting: updated.filter((p) => p.stance === "support"),
          opposing: updated.filter((p) => p.stance === "attack"),
          neutral: updated.filter((p) => p.stance === "neutral"),
        });
      }
    } catch {
      if (seq === reqSeq.current) setPieces(prev);
    } finally {
      if (seq === reqSeq.current) setBusy(false);
    }
  }

  return (
    <Card title="Claim grounding" accent="--color-claim">
      <div className={busy ? "opacity-60 transition-opacity" : "transition-opacity"}>
        <SupportSummary supportCount={grouped.support.length} attackCount={grouped.attack.length} />
      </div>
      <ThemeStrip themes={payload.themes} />
      <VerdictControl corpusId={corpusId} claimKey={`authored:${hid}`} />
      <p className="text-[9px] leading-relaxed text-muted-foreground/70">
        Tallied over {payload.evidence_pool_size} corpus argument
        {payload.evidence_pool_size !== 1 ? "s" : ""}. Click a stance to override; set aside to test
        the claim without it.
      </p>
      <div className="space-y-2.5">
        <Column
          title="Supporting"
          colorVar="--color-backing"
          pieces={grouped.support}
          corpusId={corpusId}
          onCycle={cycle}
        />
        <Column
          title="Opposing"
          colorVar="--color-rebuttal"
          pieces={grouped.attack}
          corpusId={corpusId}
          onCycle={cycle}
        />
        <Column
          title="Set aside (what-if)"
          colorVar="--color-qualifier"
          pieces={grouped.neutral}
          corpusId={corpusId}
          onCycle={cycle}
        />
      </div>
    </Card>
  );
}
