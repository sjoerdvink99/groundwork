import { useMemo } from "react";
import { RefreshCw, Scale } from "lucide-react";
import { useWorkspace } from "@/stores/use-workspace";
import { matchSignature, useWorkspaceStore } from "@/stores/workspace-store";
import { latestClaimStats, retestOperation, runningClaimIds } from "./claim-stats";
import { evidenceRequest, statedClaims, weighRequest } from "./requests";

export function ClaimBar({ corpusId }: { corpusId: string }) {
  const workspace = useWorkspace(corpusId);
  const { nodes, results } = workspace;
  const requestOperation = useWorkspaceStore((s) => s.requestOperation);

  const claims = useMemo(() => statedClaims(nodes), [nodes]);
  const stats = useMemo(() => latestClaimStats(results), [results]);
  const running = useMemo(() => runningClaimIds(results).size > 0, [results]);

  const stale = useMemo(
    () =>
      claims.filter((claim) => {
        const stat = stats.get(claim.id);
        return (
          stat !== undefined &&
          (stat.testedText.trim() !== claim.text.trim() ||
            stat.matchSignature !== matchSignature(workspace, stat.argumentIds))
        );
      }),
    [claims, stats, workspace],
  );

  const compareAll = () => requestOperation(corpusId, weighRequest(claims));

  function retestStale() {
    const staleIds = stale.map((c) => c.id);
    if (retestOperation(staleIds, stats, results, claims.length) === "weigh") compareAll();
    else for (const claim of stale) requestOperation(corpusId, evidenceRequest(claim));
  }

  if (stale.length === 0 && claims.length < 2) return null;

  return (
    <div className="pointer-events-auto flex items-center gap-1.5">
      {stale.length > 0 && (
        <button
          onClick={retestStale}
          disabled={running}
          className="disabled:opacity-60 inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium shadow-sm transition-colors"
          style={{
            borderColor: "color-mix(in oklch, var(--color-warrant) 45%, transparent)",
            color: "var(--color-warrant)",
            background: "color-mix(in oklch, var(--color-warrant) 10%, var(--color-card))",
          }}
          title={`The wording or your themes changed since ${stale.length} claim${stale.length === 1 ? " was" : "s were"} tested`}
        >
          <RefreshCw size={10} />
          Retest
        </button>
      )}
      {claims.length >= 2 && (
        <button
          onClick={compareAll}
          disabled={running}
          className="disabled:opacity-60 inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[10px] font-medium shadow-sm transition-colors hover:bg-accent"
          title={`Weigh all ${claims.length} claims against a shared evidence pool`}
        >
          <Scale size={11} className="text-muted-foreground" />
          Compare
          <span className="tabular-nums opacity-70">{claims.length}</span>
        </button>
      )}
    </div>
  );
}
