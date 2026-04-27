import type { WorkspaceResult } from "@/stores/workspace-store";

export interface ClaimStats {
  resultId: string;
  supportCount: number;
  attackCount: number;
  matchSignature: string;
  argumentIds: string[];
}

const CLAIM_OPERATIONS = new Set(["evidence", "weigh", "impact"]);

export function latestClaimStats(results: WorkspaceResult[]): Map<string, ClaimStats> {
  const stats = new Map<string, ClaimStats>();
  for (const result of results) {
    const payload = result.payload;
    if (!payload) continue;
    if (payload.type === "evidence") {
      stats.set(payload.hypothesis.id, {
        resultId: result.id,
        supportCount: payload.supporting.length,
        attackCount: payload.opposing.length,
        matchSignature: result.matchSignature ?? "",
        argumentIds: result.argumentIds,
      });
    } else if (payload.type === "weigh") {
      for (const claim of payload.hypotheses) {
        stats.set(claim.id, {
          resultId: result.id,
          supportCount: claim.supporting.length,
          attackCount: claim.opposing.length,
          matchSignature: result.matchSignature ?? "",
          argumentIds: result.argumentIds,
        });
      }
    }
  }
  return stats;
}

export function runningClaimIds(results: WorkspaceResult[]): Set<string> {
  const ids = new Set<string>();
  for (const result of results) {
    if (result.status === "running" && CLAIM_OPERATIONS.has(result.operation)) {
      for (const pillId of result.sourcePillIds ?? []) ids.add(pillId);
    }
  }
  return ids;
}

export interface LeadingClaim {
  id: string;
  margin: number;
}

export function leadingClaim(
  claimIds: string[],
  stats: Map<string, ClaimStats>,
): LeadingClaim | null {
  const tally = (s: ClaimStats) => s.supportCount - s.attackCount;
  const scored = claimIds
    .filter((id) => stats.has(id))
    .map((id) => ({ id, margin: tally(stats.get(id)!) }))
    .sort((a, b) => b.margin - a.margin);
  if (scored.length < 2) return null;
  const gap = scored[0].margin - scored[1].margin;
  if (scored[0].margin <= 0 || gap <= 0) return null;
  return { id: scored[0].id, margin: gap };
}

export function retestOperation(
  staleClaimIds: string[],
  stats: Map<string, ClaimStats>,
  results: WorkspaceResult[],
  claimCount: number,
): "weigh" | "evidence" {
  if (claimCount < 2) return "evidence";
  const operationByResult = new Map(results.map((r) => [r.id, r.operation]));
  const weighed = staleClaimIds.some((id) => {
    const stat = stats.get(id);
    return stat !== undefined && operationByResult.get(stat.resultId) === "weigh";
  });
  return weighed ? "weigh" : "evidence";
}
