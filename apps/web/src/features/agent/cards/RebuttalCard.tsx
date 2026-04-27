import { useState } from "react";
import { Check, Plus, Swords } from "lucide-react";
import type { CitationHandle, RebuttalCandidate, RebuttalPayload } from "@/lib/types";
import { useArgumentHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import { KindMark } from "@/components/KindMark";
import { Card, HandleChip } from "./primitives";
import { addGenerated, citationResolver, promoteCandidate } from "@/features/workspace/add";

const LEVEL_LABELS: Record<RebuttalCandidate["attack_level"], string> = {
  claim: "denies the claim",
  grounds: "contests the evidence",
  warrant: "challenges the inference",
};

function Candidate({
  candidate,
  corpusId,
  citationMap,
}: {
  candidate: RebuttalCandidate;
  corpusId: string;
  citationMap?: Record<string, CitationHandle>;
}) {
  const [added, setAdded] = useState(false);

  return (
    <div className="space-y-1 rounded-lg border-l-2 border-border py-1.5 pl-2.5">
      <div className="flex items-start gap-1.5">
        <span className="mt-0.5 shrink-0">
          <KindMark type="rebuttal" size={11} />
        </span>
        <p className="min-w-0 flex-1 text-[11px] font-medium leading-snug text-foreground/90">
          {candidate.text}
        </p>
        <button
          disabled={added}
          onClick={() => {
            promoteCandidate(
              corpusId,
              { kind: "rebuttal", text: candidate.text, links: candidate.links },
              citationResolver(citationMap),
            );
            setAdded(true);
          }}
          className="nodrag inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border px-1.5 py-0.5 text-[9px] font-medium text-foreground/70 transition-colors hover:bg-accent disabled:opacity-60"
          title="Add as an authored rebuttal on the canvas"
        >
          {added ? <Check size={9} /> : <Swords size={9} />}
          {added ? "Added" : "Add rebuttal"}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[8px] uppercase tracking-wide text-muted-foreground/60">
          {LEVEL_LABELS[candidate.attack_level]} of
        </span>
        <HandleChip handle={candidate.target} citation={citationMap?.[candidate.target]} />
        {candidate.grounded_in.length > 0 && (
          <>
            <span className="text-[8px] text-muted-foreground/60">from</span>
            {candidate.grounded_in.map((handle) => (
              <HandleChip key={handle} handle={handle} citation={citationMap?.[handle]} />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function CounterRow({
  counter,
  corpusId,
}: {
  counter: RebuttalPayload["counters"][number];
  corpusId: string;
}) {
  const selectArgument = useSelectionStore((s) => s.selectArgument);
  const openDetail = useArgumentDetailStore((s) => s.open);
  const hoverProps = useArgumentHover(counter.argument_id);

  return (
    <div {...hoverProps} className="group/rb flex items-start gap-2 py-0.5">
      <span className="mt-0.5 shrink-0">
        <HandleChip handle={counter.handle} argumentId={counter.argument_id} />
      </span>
      <button
        onClick={() => {
          selectArgument(counter.argument_id);
          openDetail(counter.argument_id);
        }}
        className="min-w-0 flex-1 text-left text-[10px] leading-relaxed text-muted-foreground transition-colors hover:text-foreground"
      >
        {counter.claim_text.slice(0, 160)}
      </button>
      <button
        onClick={() =>
          addGenerated(corpusId, [
            {
              key: `rebuttal:${counter.argument_id}`,
              argumentId: counter.argument_id,
              componentType: "rebuttal",
              text: counter.claim_text,
            },
          ])
        }
        className="mt-0.5 shrink-0 rounded p-0.5 text-muted-foreground/0 transition-colors hover:bg-accent hover:text-foreground group-hover/rb:text-muted-foreground/60"
        title="Add to workspace"
      >
        <Plus size={11} />
      </button>
    </div>
  );
}

export function RebuttalCard({
  payload,
  corpusId,
  citationMap,
}: {
  payload: RebuttalPayload;
  corpusId: string;
  citationMap?: Record<string, CitationHandle>;
}) {
  const { counters, candidates } = payload;

  if (counters.length === 0 && candidates.length === 0) {
    return (
      <Card title="Rebuttals" accent="--color-rebuttal">
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          No counter-evidence was found and no confident rebuttal could be proposed.
        </p>
      </Card>
    );
  }

  return (
    <Card title="Rebuttals" accent="--color-rebuttal" count={candidates.length || counters.length}>
      {candidates.length > 0 && (
        <>
          <p className="text-[9px] leading-relaxed text-muted-foreground/70">
            Proposed attacks, strongest first. Add one to the canvas to make it part of the argument
            under test.
          </p>
          <div className="space-y-2">
            {candidates.map((c, i) => (
              <Candidate key={i} candidate={c} corpusId={corpusId} citationMap={citationMap} />
            ))}
          </div>
        </>
      )}
      {counters.length > 0 && (
        <div className="space-y-0.5 pt-1">
          <p className="text-[8px] font-medium uppercase tracking-wide text-muted-foreground/60">
            Corpus counter-evidence
          </p>
          {counters.slice(0, 6).map((c) => (
            <CounterRow key={c.argument_id} counter={c} corpusId={corpusId} />
          ))}
        </div>
      )}
    </Card>
  );
}
