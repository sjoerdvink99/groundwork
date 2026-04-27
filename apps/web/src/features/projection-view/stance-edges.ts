import type { EvidencePiece, OperationResultPayload } from "@/lib/types";
import type { WorkspaceResult } from "@/stores/workspace-store";

export type StanceSide = "support" | "attack";

export interface StanceRelation {
  authoredNodeId: string;
  componentId: string;
  stance: StanceSide;
  towardAuthored: boolean;
}

function bearing(payload: OperationResultPayload): StanceRelation[] {
  const relations: StanceRelation[] = [];
  const push = (authoredNodeId: string, piece: EvidencePiece, towardAuthored: boolean) => {
    if (piece.stance === "neutral" || !piece.component_id) return;
    relations.push({
      authoredNodeId,
      componentId: piece.component_id,
      stance: piece.stance,
      towardAuthored,
    });
  };

  if (payload.type === "evidence") {
    for (const p of [...payload.supporting, ...payload.opposing])
      push(payload.hypothesis.id, p, true);
  } else if (payload.type === "weigh") {
    for (const h of payload.hypotheses)
      for (const p of [...h.supporting, ...h.opposing]) push(h.id, p, true);
  } else if (payload.type === "impact") {
    for (const p of [...payload.strengthens, ...payload.weakens]) push(payload.note.id, p, false);
  }
  return relations;
}

export function stanceRelations(results: WorkspaceResult[]): StanceRelation[] {
  const latest = new Map<string, { relation: StanceRelation; index: number }>();
  results.forEach((result, index) => {
    if (!result.payload || result.status === "running") return;
    for (const relation of bearing(result.payload)) {
      const key = `${relation.authoredNodeId}:${relation.componentId}`;
      const existing = latest.get(key);
      if (!existing || index >= existing.index) latest.set(key, { relation, index });
    }
  });
  return [...latest.values()].map((entry) => entry.relation);
}

export function groundedPhantomIds(relations: StanceRelation[]): Set<string> {
  return new Set(relations.map((r) => r.authoredNodeId));
}

export function relationsForPhantom(
  relations: StanceRelation[],
  phantomId: string | null,
): StanceRelation[] {
  if (!phantomId) return [];
  return relations.filter((r) => r.authoredNodeId === phantomId);
}
