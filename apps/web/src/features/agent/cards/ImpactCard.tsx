import type { EvidencePiece, EvidenceStance, ImpactPayload } from "@/lib/types";
import { Card } from "./primitives";
import { ThemeStrip } from "./ThemeStrip";
import { pieceKey } from "@/features/workspace/piece-key";
import { EvidenceRow } from "./claim-view";

const IMPACT_LABELS: Partial<Record<EvidenceStance, string>> = {
  support: "strengthens",
  attack: "weakens",
};

function Column({
  title,
  colorVar,
  pieces,
  corpusId,
}: {
  title: string;
  colorVar: string;
  pieces: EvidencePiece[];
  corpusId: string;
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
        <EvidenceRow key={pieceKey(p)} piece={p} corpusId={corpusId} stanceLabels={IMPACT_LABELS} />
      ))}
    </div>
  );
}

export function ImpactCard({ payload, corpusId }: { payload: ImpactPayload; corpusId: string }) {
  const affected = payload.strengthens.length + payload.weakens.length;
  return (
    <Card title="Evidence impact" accent="--color-grounds">
      <p className="text-[9px] leading-relaxed text-muted-foreground/70">
        {affected > 0
          ? `This evidence bears on ${affected} of ${payload.evidence_pool_size} nearby corpus claims.`
          : `None of the ${payload.evidence_pool_size} nearby corpus claims are affected by this evidence.`}
      </p>
      <ThemeStrip
        themes={payload.themes}
        supportKey="strengthens"
        opposeKey="weakens"
        supportLabel="strengthened"
        opposeLabel="weakened"
      />
      <div className="space-y-2.5">
        <Column
          title="Strengthens"
          colorVar="--color-backing"
          pieces={payload.strengthens}
          corpusId={corpusId}
        />
        <Column
          title="Weakens"
          colorVar="--color-rebuttal"
          pieces={payload.weakens}
          corpusId={corpusId}
        />
      </div>
    </Card>
  );
}
