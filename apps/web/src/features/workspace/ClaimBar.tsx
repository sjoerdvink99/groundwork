import { useMemo } from "react";
import { RefreshCw, Scale } from "lucide-react";
import {
  matchSignature,
  useWorkspaceStore,
  type Assessment,
  type SemanticGroup,
  type WorkspaceNode,
  type WorkspaceResult,
} from "@/stores/workspace-store";
import { latestClaimStats, retestOperation, runningClaimIds } from "./claim-stats";

const EMPTY_NODES: WorkspaceNode[] = [];
const EMPTY_RESULTS: WorkspaceResult[] = [];
const EMPTY_GROUPS: SemanticGroup[] = [];
const EMPTY_ASSESSMENTS: Record<string, Assessment> = {};

export function ClaimBar({ corpusId }: { corpusId: string }) {
  const storeNodes = useWorkspaceStore((s) => s.workspaces[corpusId]?.nodes ?? EMPTY_NODES);
  const storeResults = useWorkspaceStore((s) => s.workspaces[corpusId]?.results ?? EMPTY_RESULTS);
  const groups = useWorkspaceStore((s) => s.workspaces[corpusId]?.groups ?? EMPTY_GROUPS);
  const assessments = useWorkspaceStore(
    (s) => s.workspaces[corpusId]?.assessments ?? EMPTY_ASSESSMENTS,
  );
  const requestOperation = useWorkspaceStore((s) => s.requestOperation);

  const claims = useMemo(
    () =>
      storeNodes.filter(
        (n) => n.origin === "authored" && n.componentType === "claim" && n.text.trim(),
      ),
    [storeNodes],
  );
  const stats = useMemo(() => latestClaimStats(storeResults), [storeResults]);
  const running = useMemo(() => runningClaimIds(storeResults).size > 0, [storeResults]);

  const stale = useMemo(
    () =>
      claims.filter((claim) => {
        const stat = stats.get(claim.id);
        return (
          stat !== undefined &&
          (stat.testedText.trim() !== claim.text.trim() ||
            stat.matchSignature !==
              matchSignature({ nodes: storeNodes, groups, assessments }, stat.argumentIds))
        );
      }),
    [claims, stats, storeNodes, groups, assessments],
  );

  function testClaim(id: string, text: string) {
    requestOperation({
      corpusId,
      operationType: "evidence",
      label: "Find evidence",
      argumentIds: [],
      authoredClaims: [{ id, text }],
      pillIds: [id],
      materializeChain: true,
    });
  }

  function compareAll() {
    if (claims.length < 2) return;
    requestOperation({
      corpusId,
      operationType: "weigh",
      label: "Weigh claims",
      argumentIds: [],
      authoredClaims: claims.map((claim) => ({ id: claim.id, text: claim.text })),
      pillIds: claims.map((claim) => claim.id),
      materializeChain: true,
    });
  }

  function retestStale() {
    if (
      retestOperation(
        stale.map((c) => c.id),
        stats,
        storeResults,
        claims.length,
      ) === "weigh"
    ) {
      compareAll();
      return;
    }
    for (const claim of stale) testClaim(claim.id, claim.text);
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
