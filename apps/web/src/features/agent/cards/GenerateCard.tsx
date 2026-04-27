import { useState } from "react";
import { Check, Lightbulb } from "lucide-react";
import type { CitationHandle, GenerateCandidate } from "@/lib/types";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { citationResolver, promoteCandidate } from "@/features/workspace/add";
import { nextClaimPosition } from "@/features/workspace/chain";
import { KindMark } from "@/components/KindMark";
import { Card, HandleChip } from "./primitives";

function Candidate({
  candidate,
  corpusId,
  citationMap,
}: {
  candidate: GenerateCandidate;
  corpusId: string;
  citationMap?: Record<string, CitationHandle>;
}) {
  const [added, setAdded] = useState(false);

  return (
    <div className="space-y-1 rounded-lg border-l-2 border-border py-1.5 pl-2.5">
      <div className="flex items-start gap-1.5">
        <span className="mt-0.5 shrink-0">
          <KindMark type="claim" size={11} />
        </span>
        <p className="min-w-0 flex-1 text-[11px] font-medium leading-snug text-foreground/90">
          {candidate.text}
        </p>
        <button
          disabled={added}
          onClick={() => {
            const existing = (
              useWorkspaceStore.getState().workspaces[corpusId]?.nodes ?? []
            ).filter((n) => n.origin === "authored" && n.componentType === "claim");
            promoteCandidate(
              corpusId,
              { kind: "claim", text: candidate.text, links: candidate.links },
              citationResolver(citationMap),
              nextClaimPosition(existing),
            );
            setAdded(true);
          }}
          className="nodrag inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border px-1.5 py-0.5 text-[9px] font-medium text-foreground/70 transition-colors hover:bg-accent disabled:opacity-60"
          title="Add as an authored claim, ready to weigh against the corpus"
        >
          {added ? <Check size={9} /> : <Lightbulb size={9} />}
          {added ? "Added" : "Test as claim"}
        </button>
      </div>
      {candidate.warrant && (
        <p className="text-[9px] italic leading-snug text-muted-foreground/70">
          because {candidate.warrant}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1">
        {candidate.supporting.map((handle) => (
          <HandleChip key={handle} handle={handle} citation={citationMap?.[handle]} />
        ))}
      </div>
    </div>
  );
}

export function GenerateCard({
  candidates,
  corpusId,
  citationMap,
}: {
  candidates: GenerateCandidate[];
  corpusId: string;
  citationMap?: Record<string, CitationHandle>;
}) {
  if (candidates.length === 0) {
    return (
      <Card title="Candidate claims" accent="--color-claim">
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          The selected evidence did not support a confident candidate claim. Try adding more grounds
          to the selection.
        </p>
      </Card>
    );
  }
  return (
    <Card title="Candidate claims" accent="--color-claim" count={candidates.length}>
      <p className="text-[9px] leading-relaxed text-muted-foreground/70">
        Claims the selected evidence supports, strongest first. Promote one to test it against the
        whole corpus.
      </p>
      <div className="space-y-2">
        {candidates.map((c, i) => (
          <Candidate key={i} candidate={c} corpusId={corpusId} citationMap={citationMap} />
        ))}
      </div>
    </Card>
  );
}
