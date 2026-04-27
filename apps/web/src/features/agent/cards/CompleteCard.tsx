import { useState } from "react";
import { Check, ListPlus } from "lucide-react";
import type { CompleteCandidate, CompletePayload } from "@/lib/types";
import { promoteCandidate } from "@/features/workspace/add";
import { KindMark } from "@/components/KindMark";
import { Card, ComponentTag, HandleChip } from "./primitives";

const GAP_LABELS: Record<CompleteCandidate["gap_type"], string> = {
  missing_warrant: "missing warrant",
  missing_backing: "missing backing",
  unaddressed_rebuttal: "unaddressed rebuttal",
};

function Candidate({ candidate, corpusId }: { candidate: CompleteCandidate; corpusId: string }) {
  const [added, setAdded] = useState(false);

  return (
    <div className="space-y-1 rounded-lg border-l-2 border-border py-1.5 pl-2.5">
      <div className="flex items-start gap-1.5">
        <span className="mt-0.5 shrink-0">
          <KindMark type={candidate.component_type} size={11} />
        </span>
        <p className="min-w-0 flex-1 text-[11px] font-medium leading-snug text-foreground/90">
          {candidate.text}
        </p>
        <button
          disabled={added}
          onClick={() => {
            promoteCandidate(
              corpusId,
              {
                kind: candidate.component_type,
                text: candidate.text,
                rationale: candidate.rationale,
                links: candidate.links,
              },
              () => ({ argumentId: candidate.argument_id }),
            );
            setAdded(true);
          }}
          className="nodrag inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border px-1.5 py-0.5 text-[9px] font-medium text-foreground/70 transition-colors hover:bg-accent disabled:opacity-60"
          title={`Add as an authored ${candidate.component_type} on the canvas`}
        >
          {added ? <Check size={9} /> : <ListPlus size={9} />}
          {added ? "Added" : `Add ${candidate.component_type}`}
        </button>
      </div>
      {candidate.rationale && (
        <p className="text-[9px] italic leading-snug text-muted-foreground/70">
          {candidate.rationale}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <ComponentTag type={candidate.component_type} />
        <span className="text-[8px] text-muted-foreground/60">
          fills {GAP_LABELS[candidate.gap_type]} in
        </span>
        <HandleChip handle={candidate.for_handle} argumentId={candidate.argument_id} />
      </div>
    </div>
  );
}

export function CompleteCard({
  payload,
  corpusId,
}: {
  payload: CompletePayload;
  corpusId: string;
}) {
  const { candidates, gaps } = payload;

  if (gaps.length === 0) {
    return (
      <Card title="Complete argument" accent="--color-warrant">
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          No structural gaps detected — the selected arguments already carry a warrant, backing, and
          no unaddressed rebuttals.
        </p>
      </Card>
    );
  }

  const drafted = new Set(candidates.map((c) => `${c.argument_id}:${c.gap_type}`));
  const undrafted = gaps.filter((g) => !drafted.has(`${g.argument_id}:${g.gap_type}`));

  return (
    <Card title="Complete argument" accent="--color-warrant" count={candidates.length}>
      {candidates.length > 0 && (
        <>
          <p className="text-[9px] leading-relaxed text-muted-foreground/70">
            Drafted components for the detected gaps. Add one to the canvas, then edit it — the
            draft is a candidate, not a conclusion.
          </p>
          <div className="space-y-2">
            {candidates.map((c, i) => (
              <Candidate key={i} candidate={c} corpusId={corpusId} />
            ))}
          </div>
        </>
      )}
      {undrafted.length > 0 && (
        <div className="space-y-0.5 pt-1">
          <p className="text-[8px] font-medium uppercase tracking-wide text-muted-foreground/60">
            Gaps without a defensible draft
          </p>
          {undrafted.map((g, i) => (
            <p key={i} className="text-[10px] leading-relaxed text-muted-foreground">
              {g.description}
            </p>
          ))}
        </div>
      )}
    </Card>
  );
}
